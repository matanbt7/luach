package org.luach.tv.spike

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.TimeZone
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** One logcat tag for everything: `adb logcat -s LuachSpike`. */
const val TAG = "LuachSpike"

/**
 * Process entry point. Runs for every reason the process starts (launcher, boot broadcast,
 * package-replaced broadcast), so the local HTTP server is up even when Android refuses to
 * show the activity from the background. That lets a phone still read /api/info and see why.
 */
class SpikeApp : Application() {

    override fun onCreate() {
        super.onCreate()
        EventLog.init(this)

        // Read the previous "last alive" snapshot BEFORE the probe overwrites it.
        val clock = ClockProbe.compareWithPrevious(this)

        LanAddress.init(this)
        val server = DeviceServer.start(this)

        EventLog.record(
            "process-start",
            clock.put("port", server?.listeningPort ?: -1)
                .put("lanIps", JSONArray(LanAddress.ipv4()))
                .put("canDrawOverlays", Settings.canDrawOverlays(this)),
        )
        if (server == null) {
            EventLog.record(
                "server-failed",
                JSONObject().put("ports", "${DeviceServer.FIRST_PORT}-${DeviceServer.LAST_PORT}"),
            )
        }

        ClockProbe.start(this)
    }
}

/** Append-only JSON-lines file with fsync (power cuts are part of the test) and size capping. */
class JsonlFile(private val file: File, private val maxBytes: Long, private val keepLines: Int) {
    private val lock = Any()

    fun append(obj: JSONObject) {
        val bytes = (obj.toString() + "\n").toByteArray(Charsets.UTF_8)
        synchronized(lock) {
            try {
                FileOutputStream(file, true).use { out ->
                    out.write(bytes)
                    out.fd.sync()
                }
                if (file.length() > maxBytes) trim()
            } catch (e: IOException) {
                Log.w(TAG, "cannot append to ${file.name}", e)
            }
            Unit
        }
    }

    fun raw(): String = synchronized(lock) {
        if (file.exists()) file.readText(Charsets.UTF_8) else ""
    }

    /** Last [n] parsable lines, oldest first. */
    fun tail(n: Int): JSONArray {
        val lines = synchronized(lock) {
            if (file.exists()) file.readLines(Charsets.UTF_8) else emptyList()
        }
        val out = JSONArray()
        for (line in lines.takeLast(n)) {
            if (line.isBlank()) continue
            try {
                out.put(JSONObject(line))
            } catch (_: JSONException) {
                // a torn line after a power cut: skip it
            }
        }
        return out
    }

    private fun trim() {
        val keep = file.readLines(Charsets.UTF_8).takeLast(keepLines)
        val tmp = File(file.parentFile, file.name + ".tmp")
        tmp.writeText(keep.joinToString("\n", postfix = "\n"), Charsets.UTF_8)
        if (!tmp.renameTo(file)) Log.w(TAG, "trim rename failed for ${file.name}")
    }
}

/**
 * Lifecycle events with timestamps in filesDir/events.jsonl.
 * Reasons used: process-start, boot, package-replaced, launcher, home, activity-from-<reason>,
 * render-process-gone, watchdog-reload, board-load-error, webview-provider, selftest-result,
 * time-changed, timezone-changed, home-alias, server-failed.
 */
object EventLog {
    private var events: JsonlFile? = null
    private var pings: JsonlFile? = null

    fun init(ctx: Context) {
        events = JsonlFile(File(ctx.filesDir, "events.jsonl"), 512 * 1024L, 2000)
        pings = JsonlFile(File(ctx.filesDir, "pings.jsonl"), 256 * 1024L, 1000)
    }

    fun record(reason: String, detail: JSONObject? = null) {
        val now = System.currentTimeMillis()
        val o = JSONObject()
            .put("reason", reason)
            .put("wall", now)
            .put("local", localIso(now))
            .put("elapsed", SystemClock.elapsedRealtime())
            .put("uptime", SystemClock.uptimeMillis())
            .put("pid", Process.myPid())
            .put("app", "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        if (detail != null) o.put("detail", detail)
        Log.i(TAG, "event $o")
        events?.append(o)
    }

    /** Clock-drift pings from phones go to their own file so they don't flood events.jsonl. */
    fun recordPing(o: JSONObject) {
        Log.i(TAG, "ping $o")
        pings?.append(o)
    }

    fun tail(n: Int): JSONArray = events?.tail(n) ?: JSONArray()
    fun raw(): String = events?.raw() ?: ""

    fun localIso(wallMs: Long): String =
        ZonedDateTime.ofInstant(Instant.ofEpochMilli(wallMs), ZoneId.systemDefault())
            .toOffsetDateTime().toString()
}

/**
 * Measures "clock after power loss without internet":
 * - every 30 s we persist (wall clock, elapsedRealtime, boot count) as "last alive";
 * - at process start we compare the current wall clock with that snapshot. After a power cut
 *   on a box without a battery-backed RTC, the wall clock comes back in the past
 *   (often 1970 or the firmware build date) -> clockWentBackwards / yearLooksWrong.
 * - TIME_SET broadcasts (NTP sync when internet returns, or manual change) are logged with
 *   the size of the jump.
 */
object ClockProbe {
    private const val PREFS = "clock_probe"
    private const val PERIOD_S = 30L

    @Volatile private var refWall = 0L
    @Volatile private var refElapsed = 0L

    fun compareWithPrevious(ctx: Context): JSONObject {
        val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val now = System.currentTimeMillis()
        val elapsed = SystemClock.elapsedRealtime()
        val bootCount = bootCount(ctx)
        val prevWall = p.getLong("wall", 0L)
        val prevElapsed = p.getLong("elapsed", 0L)
        val prevBoot = p.getInt("bootCount", -1)
        val year = ZonedDateTime.ofInstant(Instant.ofEpochMilli(now), ZoneId.systemDefault()).year

        val o = JSONObject()
            .put("nowWall", now)
            .put("nowLocal", EventLog.localIso(now))
            .put("bootCount", bootCount)
            .put("autoTime", autoTime(ctx))
            .put("timeZone", TimeZone.getDefault().id)
            .put("yearLooksWrong", year < 2025)
        if (prevWall > 0) {
            val rebooted = (bootCount >= 0 && prevBoot >= 0 && bootCount != prevBoot) || elapsed < prevElapsed
            o.put("prevAliveWall", prevWall)
                .put("prevAliveLocal", EventLog.localIso(prevWall))
                .put("prevBootCount", prevBoot)
                .put("rebootedSincePrev", rebooted)
                .put("wallDeltaMs", now - prevWall)
                .put("clockWentBackwards", now < prevWall)
        }
        refWall = now
        refElapsed = elapsed
        return o
    }

    fun start(ctx: Context) {
        val app = ctx.applicationContext
        val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val exec = Executors.newSingleThreadScheduledExecutor { r ->
            Thread(r, "clock-probe").apply { isDaemon = true }
        }
        exec.scheduleAtFixedRate({
            val now = System.currentTimeMillis()
            val elapsed = SystemClock.elapsedRealtime()
            refWall = now
            refElapsed = elapsed
            // commit() (not apply) on this background thread: we want it on disk before a power cut.
            prefs.edit()
                .putLong("wall", now)
                .putLong("elapsed", elapsed)
                .putInt("bootCount", bootCount(app))
                .commit()
        }, 0L, PERIOD_S, TimeUnit.SECONDS)

        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, intent: Intent) {
                when (intent.action) {
                    Intent.ACTION_TIME_CHANGED -> {
                        val now = System.currentTimeMillis()
                        val expected = refWall + (SystemClock.elapsedRealtime() - refElapsed)
                        EventLog.record(
                            "time-changed",
                            JSONObject()
                                .put("jumpMs", now - expected)
                                .put("autoTime", autoTime(c))
                                .put("nowLocal", EventLog.localIso(now)),
                        )
                        refWall = now
                        refElapsed = SystemClock.elapsedRealtime()
                    }
                    Intent.ACTION_TIMEZONE_CHANGED -> EventLog.record(
                        "timezone-changed",
                        JSONObject().put("timeZone", TimeZone.getDefault().id),
                    )
                }
            }
        }
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_TIME_CHANGED)
            addAction(Intent.ACTION_TIMEZONE_CHANGED)
        }
        // Protected system broadcasts are delivered even to NOT_EXPORTED receivers.
        ContextCompat.registerReceiver(app, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    fun bootCount(ctx: Context): Int =
        Settings.Global.getInt(ctx.contentResolver, Settings.Global.BOOT_COUNT, -1)

    fun autoTime(ctx: Context): Int =
        Settings.Global.getInt(ctx.contentResolver, Settings.Global.AUTO_TIME, -1)
}

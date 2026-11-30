package org.luach.tv.spike

import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import fi.iki.elonen.NanoHTTPD
import fi.iki.elonen.NanoHTTPD.IHTTPSession
import fi.iki.elonen.NanoHTTPD.Method
import fi.iki.elonen.NanoHTTPD.Response
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.DataInputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.util.TimeZone

/**
 * Local HTTP server (NanoHTTPD) on 0.0.0.0:8770, falling back to 8771..8779.
 *
 *  - The TV's WebView loads http://127.0.0.1:<port>/board.html
 *  - Phones on the same LAN load http://<lan-ip>:<port>/  (or /phone.html via the QR)
 *
 * Static files come from assets/www. JSON API:
 *   GET  /api/info              device + webview + clock + LAN + last 50 events
 *   GET  /api/events.jsonl      full lifecycle log
 *   POST /api/ping              {clientNow} -> {deviceNow, driftMs}   (phone clock-drift probe)
 *   POST /api/selftest-result   board stores the WebView self-test result
 *   GET  /api/selftest-result   last stored result (404 if none)
 *   POST /api/heartbeat         board liveness (loopback only)
 *   GET  /api/sse               Server-Sent Events, {now} every 5 s
 *
 * Spike only: no auth, no TLS. Anyone on the LAN can read /api/info.
 */
class DeviceServer private constructor(
    private val app: Context,
    port: Int,
) : NanoHTTPD("0.0.0.0", port) {

    companion object {
        const val FIRST_PORT = 8770
        const val LAST_PORT = 8779
        private const val MAX_BODY_BYTES = 256 * 1024
        private const val SSE_INTERVAL_MS = 5_000L

        @Volatile private var instance: DeviceServer? = null

        /** Port actually bound, or -1 if the server is not running. */
        val port: Int
            get() = instance?.takeIf { it.isAlive }?.listeningPort ?: -1

        @Synchronized
        fun start(ctx: Context): DeviceServer? {
            instance?.let { if (it.isAlive) return it }
            val app = ctx.applicationContext
            for (p in FIRST_PORT..LAST_PORT) {
                val s = DeviceServer(app, p)
                try {
                    // NanoHTTPD.start() blocks until the socket is bound and rethrows bind errors.
                    s.start(NanoHTTPD.SOCKET_READ_TIMEOUT, true)
                    instance = s
                    app.getSharedPreferences("server", Context.MODE_PRIVATE)
                        .edit().putInt("port", p).apply()
                    Log.i(TAG, "DeviceServer listening on 0.0.0.0:$p")
                    return s
                } catch (e: IOException) {
                    Log.w(TAG, "port $p unavailable: $e")
                }
            }
            Log.e(TAG, "DeviceServer could not bind any port $FIRST_PORT..$LAST_PORT")
            return null
        }
    }

    private val selftestFile = File(app.filesDir, "selftest.json")

    // gzip would buffer the SSE stream forever (NanoHTTPD gzips text/* by default). LAN only: skip it.
    override fun useGzipWhenAccepted(r: Response): Boolean = false

    override fun serve(session: IHTTPSession): Response = try {
        route(session)
    } catch (e: BadRequest) {
        json(Response.Status.BAD_REQUEST, JSONObject().put("error", e.message))
    } catch (e: Exception) {
        Log.e(TAG, "error serving ${session.method} ${session.uri}", e)
        json(Response.Status.INTERNAL_ERROR, JSONObject().put("error", e.toString()))
    }

    private fun route(s: IHTTPSession): Response {
        val uri = s.uri ?: "/"
        val m = s.method
        return when {
            uri == "/api/info" && m == Method.GET -> json(Response.Status.OK, buildInfo(app))
            uri == "/api/events.jsonl" && m == Method.GET ->
                text(Response.Status.OK, EventLog.raw(), "application/x-ndjson; charset=utf-8")
            uri == "/api/ping" && m == Method.POST -> ping(s)
            uri == "/api/selftest-result" && m == Method.POST -> saveSelftest(s)
            uri == "/api/selftest-result" && m == Method.GET -> loadSelftest()
            uri == "/api/heartbeat" && m == Method.POST -> heartbeat(s)
            uri == "/api/sse" && m == Method.GET -> sse()
            uri.startsWith("/api/") -> {
                drainBody(s)
                json(Response.Status.NOT_FOUND, JSONObject().put("error", "no such endpoint: $m $uri"))
            }
            m == Method.GET || m == Method.HEAD -> static(uri)
            else -> {
                drainBody(s)
                text(Response.Status.METHOD_NOT_ALLOWED, "method not allowed", "text/plain; charset=utf-8")
            }
        }
    }

    /** Unread request bodies would corrupt the next request on a keep-alive connection. */
    private fun drainBody(s: IHTTPSession) {
        try {
            readBody(s)
        } catch (_: BadRequest) {
            // too large / broken: nothing sensible to do for a spike
        }
    }

    // ---------------------------------------------------------------- API handlers

    private fun ping(s: IHTTPSession): Response {
        val deviceNow = System.currentTimeMillis() // take the timestamp before parsing anything
        val body = readJsonBody(s)
        val clientNow = body.optLong("clientNow", -1L)
        val drift: Any = if (clientNow > 0) deviceNow - clientNow else JSONObject.NULL
        EventLog.recordPing(
            JSONObject()
                .put("from", s.remoteIpAddress)
                .put("clientNow", clientNow)
                .put("deviceNow", deviceNow)
                .put("driftMs", drift)
                .put("prevRttMs", body.opt("prevRttMs") ?: JSONObject.NULL),
        )
        return json(
            Response.Status.OK,
            JSONObject()
                .put("deviceNow", deviceNow)
                .put("driftMs", drift)
                .put("elapsedRealtime", SystemClock.elapsedRealtime())
                .put("timeZone", TimeZone.getDefault().id),
        )
    }

    private fun saveSelftest(s: IHTTPSession): Response {
        val body = readJsonBody(s)
        body.put("receivedAt", System.currentTimeMillis())
        body.put("from", s.remoteIpAddress)
        val tmp = File(selftestFile.parentFile, "selftest.json.tmp")
        tmp.writeText(body.toString(), Charsets.UTF_8)
        if (!tmp.renameTo(selftestFile)) throw IOException("rename selftest.json failed")

        val result = body.optJSONObject("result")
        EventLog.record(
            "selftest-result",
            JSONObject()
                .put("status", body.optString("status", "?"))
                .put("passed", result?.opt("passed") ?: JSONObject.NULL)
                .put("failed", result?.opt("failed") ?: JSONObject.NULL),
        )
        return json(Response.Status.OK, JSONObject().put("ok", true))
    }

    private fun loadSelftest(): Response {
        if (!selftestFile.exists()) {
            return json(Response.Status.NOT_FOUND, JSONObject().put("error", "no selftest result yet"))
        }
        return text(Response.Status.OK, selftestFile.readText(Charsets.UTF_8), "application/json; charset=utf-8")
    }

    private fun heartbeat(s: IHTTPSession): Response {
        val ip = s.remoteIpAddress ?: ""
        val body = readJsonBody(s) // always drain the body so keep-alive stays in sync
        // Only the TV's own WebView may keep the watchdog happy; a phone must not mask a dead board.
        if (ip != "127.0.0.1" && ip != "::1" && ip != "0:0:0:0:0:0:0:1") {
            return json(Response.Status.FORBIDDEN, JSONObject().put("error", "heartbeat is loopback-only"))
        }
        Heartbeat.beat(body.optString("page", "?"))
        return json(Response.Status.OK, JSONObject().put("ok", true).put("deviceNow", System.currentTimeMillis()))
    }

    private fun sse(): Response {
        val r = NanoHTTPD.newChunkedResponse(Response.Status.OK, "text/event-stream", SseStream())
        r.addHeader("Cache-Control", "no-cache")
        return r
    }

    /**
     * Blocking stream: emits one SSE message immediately, then one every [SSE_INTERVAL_MS].
     * NanoHTTPD copies it to the socket chunk by chunk; when the client disconnects the write
     * fails, NanoHTTPD closes this stream and the worker thread ends.
     */
    private class SseStream : InputStream() {
        private var buf = ByteArray(0)
        private var pos = 0
        private var first = true
        @Volatile private var closed = false

        private fun fill(): Boolean {
            if (pos < buf.size) return true
            if (closed) return false
            if (!first) {
                try {
                    Thread.sleep(SSE_INTERVAL_MS)
                } catch (_: InterruptedException) {
                    return false
                }
                if (closed) return false
            }
            val msg = JSONObject()
                .put("now", System.currentTimeMillis())
                .put("elapsedRealtime", SystemClock.elapsedRealtime())
            // "retry:" tells EventSource how fast to reconnect after a drop.
            val prefix = if (first) "retry: 3000\n" else ""
            first = false
            buf = "${prefix}event: tick\ndata: $msg\n\n".toByteArray(Charsets.UTF_8)
            pos = 0
            return true
        }

        override fun read(): Int = if (fill()) buf[pos++].toInt() and 0xFF else -1

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (len == 0) return 0
            if (!fill()) return -1
            val n = minOf(len, buf.size - pos)
            System.arraycopy(buf, pos, b, off, n)
            pos += n
            return n
        }

        override fun available(): Int = buf.size - pos

        override fun close() {
            closed = true
        }
    }

    // ---------------------------------------------------------------- static files

    private fun static(uri: String): Response {
        var path = uri.substringBefore('?').trimStart('/')
        if (path.isEmpty() || path.endsWith("/")) path += "index.html"
        if (path.contains('\\') || path.split('/').any { it == ".." || it == "." || it.isEmpty() }) {
            return text(Response.Status.FORBIDDEN, "forbidden", "text/plain; charset=utf-8")
        }
        val bytes = try {
            app.assets.open("www/$path").use { it.readBytes() }
        } catch (e: IOException) {
            return text(Response.Status.NOT_FOUND, "not found: /$path", "text/plain; charset=utf-8")
        }
        val r = NanoHTTPD.newFixedLengthResponse(
            Response.Status.OK, mimeFor(path), ByteArrayInputStream(bytes), bytes.size.toLong(),
        )
        // Always revalidate, so an app update is visible immediately (part of the update test).
        r.addHeader("Cache-Control", "no-cache")
        return r
    }

    private fun mimeFor(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
        "html", "htm" -> "text/html; charset=utf-8"
        "js", "mjs" -> "application/javascript; charset=utf-8"
        "css" -> "text/css; charset=utf-8"
        "json", "map" -> "application/json; charset=utf-8"
        "txt" -> "text/plain; charset=utf-8"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "gif" -> "image/gif"
        "webp" -> "image/webp"
        "ico" -> "image/x-icon"
        "woff" -> "font/woff"
        "woff2" -> "font/woff2"
        "ttf" -> "font/ttf"
        "wasm" -> "application/wasm"
        else -> "application/octet-stream"
    }

    // ---------------------------------------------------------------- helpers

    private class BadRequest(msg: String) : Exception(msg)

    /**
     * Reads exactly Content-Length bytes. Deliberately NOT session.parseBody(): we never want
     * NanoHTTPD's multipart/temp-file machinery, and JSON bodies are tiny.
     */
    private fun readBody(s: IHTTPSession): String {
        val len = s.headers["content-length"]?.trim()?.toLongOrNull() ?: 0L
        if (len < 0 || len > MAX_BODY_BYTES) throw BadRequest("body too large or invalid length: $len")
        if (len == 0L) return ""
        val buf = ByteArray(len.toInt())
        try {
            DataInputStream(s.inputStream).readFully(buf)
        } catch (e: IOException) {
            throw BadRequest("could not read body: $e")
        }
        return String(buf, Charsets.UTF_8)
    }

    private fun readJsonBody(s: IHTTPSession): JSONObject {
        val text = readBody(s)
        if (text.isBlank()) return JSONObject()
        return try {
            JSONObject(text)
        } catch (e: JSONException) {
            throw BadRequest("invalid JSON: ${e.message}")
        }
    }

    private fun json(status: Response.IStatus, body: Any): Response =
        text(status, body.toString(), "application/json; charset=utf-8")

    private fun text(status: Response.IStatus, body: String, mime: String): Response {
        val r = NanoHTTPD.newFixedLengthResponse(status, mime, body)
        r.addHeader("Cache-Control", "no-store")
        return r
    }
}

/** Everything the board / phone / DiagActivity show. Safe to call off the main thread. */
fun buildInfo(ctx: Context): JSONObject {
    val pm = ctx.packageManager
    val cr = ctx.contentResolver
    val port = DeviceServer.port
    val ips = LanAddress.ipv4()
    val pkg = try {
        pm.getPackageInfo(ctx.packageName, 0)
    } catch (e: PackageManager.NameNotFoundException) {
        null
    }
    val mem = ActivityManager.MemoryInfo().also {
        ctx.getSystemService(ActivityManager::class.java)?.getMemoryInfo(it)
    }

    return JSONObject()
        .put("deviceId", Settings.Secure.getString(cr, Settings.Secure.ANDROID_ID) ?: JSONObject.NULL)
        .put("appVersion", "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        .put("installedAt", pkg?.firstInstallTime ?: JSONObject.NULL)
        .put("updatedAt", pkg?.lastUpdateTime ?: JSONObject.NULL)
        .put(
            "android",
            JSONObject()
                .put("sdk", Build.VERSION.SDK_INT)
                .put("release", Build.VERSION.RELEASE)
                .put("securityPatch", Build.VERSION.SECURITY_PATCH)
                .put("fingerprint", Build.FINGERPRINT),
        )
        .put("manufacturer", Build.MANUFACTURER)
        .put("model", Build.MODEL)
        .put("brand", Build.BRAND)
        .put("device", Build.DEVICE)
        .put("isFireTv", pm.hasSystemFeature("amazon.hardware.fire_tv"))
        .put("isLeanback", pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK))
        .put("webview", WebViewInfo.current())
        .put("now", System.currentTimeMillis())
        .put("elapsedRealtime", SystemClock.elapsedRealtime())
        .put("uptime", SystemClock.uptimeMillis())
        .put("timeZone", TimeZone.getDefault().id)
        .put("autoTime", ClockProbe.autoTime(ctx))
        .put("bootCount", ClockProbe.bootCount(ctx))
        .put("lanIps", JSONArray(ips))
        .put("lanUrls", JSONArray(ips.map { "http://$it:$port/" }))
        .put("port", port)
        .put("canDrawOverlays", Settings.canDrawOverlays(ctx))
        .put("homeAliasEnabled", HomeAlias.isEnabled(ctx))
        .put("heartbeat", Heartbeat.toJson())
        .put("memory", JSONObject().put("totalMb", mem.totalMem / 1_048_576).put("availMb", mem.availMem / 1_048_576))
        .put("events", EventLog.tail(50))
}

package org.luach.tv

import android.os.SystemClock
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicLong

/**
 * Liveness of the page inside the TV's WebView. board.html POSTs /internal/heartbeat (via DeviceServer onHeartbeat)
 * every 30 s (loopback only, phones cannot fake it). MainActivity's watchdog reloads the
 * WebView when nothing arrived for 2 minutes (hung JS, blank renderer, stuck page...).
 */
object Heartbeat {
    @Volatile var lastBeatElapsed: Long = 0L
        private set
    @Volatile var lastPage: String? = null
        private set
    private val count = AtomicLong()

    fun beat(page: String?) {
        lastBeatElapsed = SystemClock.elapsedRealtime()
        lastPage = page
        count.incrementAndGet()
    }

    fun toJson(): JSONObject = JSONObject()
        .put("count", count.get())
        .put("lastPage", lastPage ?: JSONObject.NULL)
        .put(
            "agoMs",
            if (lastBeatElapsed == 0L) JSONObject.NULL else SystemClock.elapsedRealtime() - lastBeatElapsed,
        )
}

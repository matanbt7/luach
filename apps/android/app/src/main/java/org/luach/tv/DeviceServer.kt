package org.luach.tv

import android.content.Context
import android.util.Log
import org.luach.server.Contract
import org.luach.server.ServerOptions
import org.luach.server.StaticSource
import java.io.File
import java.io.IOException
import org.luach.server.DeviceServer as Server

/**
 * The device API on the TV: the shared Kotlin server (apps/android/server, the same code that passes
 * packages/conformance on the PC) bound to 0.0.0.0:8770 (falls back to 8771..8779).
 *  - The WebView loads http://127.0.0.1:<port>/board.html (the board fetches its loopback-only secret).
 *  - Phones on the same network load http://<lan-ip>:<port>/admin.html (QR on the TV).
 * Static files and the contract schemas come from the APK (assets/www, assets/contract);
 * settings, content and pairing live in filesDir/luach.
 */
object DeviceServer {
    const val FIRST_PORT = 8770
    const val LAST_PORT = 8779

    @Volatile private var instance: Server? = null

    /** Port actually bound, or -1 if the server is not running. */
    val port: Int get() = instance?.takeIf { it.isAlive }?.listeningPort ?: -1

    @Synchronized
    fun start(ctx: Context): Server? {
        instance?.let { if (it.isAlive) return it }
        val app = ctx.applicationContext
        val assets = app.assets
        val contract = Contract { name -> assets.open("contract/$name").bufferedReader(Charsets.UTF_8).use { it.readText() } }
        val static = StaticSource { segs ->
            try { assets.open("www/" + segs.joinToString("/")).use { it.readBytes() } } catch (_: IOException) { null }
        }
        val dataDir = File(app.filesDir, "luach").also { it.mkdirs() }
        for (p in FIRST_PORT..LAST_PORT) {
            try {
                val s = Server(
                    ServerOptions(
                        dataDir = dataDir, contract = contract, static = static, platform = "android",
                        log = { Log.i(TAG, it) },
                        onHeartbeat = { page -> Heartbeat.beat(page) },
                    ),
                    "0.0.0.0", p,
                ).startServer()
                instance = s
                app.getSharedPreferences("server", Context.MODE_PRIVATE).edit().putInt("port", p).apply()
                Log.i(TAG, "device server listening on 0.0.0.0:$p")
                return s
            } catch (e: IOException) {
                Log.w(TAG, "port $p unavailable: $e")
            }
        }
        Log.e(TAG, "device server could not bind any port $FIRST_PORT..$LAST_PORT")
        return null
    }
}

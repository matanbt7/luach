package org.luach.tv

import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.util.TimeZone

/** Device diagnostics for DiagActivity (moved from the spike's server). */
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

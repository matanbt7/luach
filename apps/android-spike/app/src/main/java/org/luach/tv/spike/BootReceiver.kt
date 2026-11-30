package org.luach.tv.spike

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Settings
import org.json.JSONObject

/**
 * Boot / app-update autostart.
 *
 * By the time onReceive runs, SpikeApp.onCreate has already started the HTTP server, so the
 * device is reachable from phones even if the activity launch below is blocked.
 *
 * Android 10+ silently ignores background activity starts unless the app holds
 * SYSTEM_ALERT_WINDOW ("display over other apps"). startActivity() does NOT throw in that
 * case, so success is measured by MainActivity logging "activity-from-boot" afterwards:
 * a "boot" event without a following "activity-from-boot" == autostart blocked.
 */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val reason = when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            "android.intent.action.QUICKBOOT_POWERON",
            "com.htc.intent.action.QUICKBOOT_POWERON" -> "boot"
            Intent.ACTION_MY_PACKAGE_REPLACED -> "package-replaced"
            else -> return
        }

        val canOverlay = Settings.canDrawOverlays(context)
        // Try regardless of the overlay permission: measuring what each OS does without it is the point.
        val launch = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra(MainActivity.EXTRA_LAUNCH_REASON, reason)
        val startResult = try {
            context.startActivity(launch)
            "startActivity-returned (may still be blocked silently)"
        } catch (e: Exception) {
            "startActivity-threw: $e"
        }

        EventLog.record(
            reason,
            JSONObject()
                .put("action", intent.action)
                .put("canDrawOverlays", canOverlay)
                .put("startResult", startResult)
                .put("bootCount", ClockProbe.bootCount(context))
                .put("autoTime", ClockProbe.autoTime(context)),
        )
    }
}

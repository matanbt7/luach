package org.luach.tv.spike

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.util.TypedValue
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.Button
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject

/**
 * Native diagnostics screen: works even when the WebView is missing or broken.
 * Reached from MainActivity on load failure, repeated renderer crashes, MENU/INFO key,
 * or Back pressed 5x within 3 s. D-pad navigable buttons.
 */
class DiagActivity : Activity() {

    companion object {
        const val EXTRA_MESSAGE = "org.luach.tv.spike.DIAG_MESSAGE"
    }

    private lateinit var summary: TextView
    private lateinit var details: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(48), dp(32), dp(48), dp(32))
            setBackgroundColor(Color.BLACK)
        }

        col.addView(label("Luach TV Spike - diagnostics", 28f, Color.WHITE, bold = true))
        intent.getStringExtra(EXTRA_MESSAGE)?.let {
            col.addView(label(it, 20f, Color.rgb(255, 110, 110), bold = true))
        }

        val buttons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        buttons.addView(button("Open board") { finish() })
        buttons.addView(button("Refresh") { refresh() })
        buttons.addView(button("Toggle HOME app") { toggleHome() })
        buttons.addView(button("Overlay permission") { openOverlaySettings() })
        buttons.addView(button("Crash renderer (test)") {
            MainActivity.crashTestRequested = true
            finish()
        })
        col.addView(HorizontalScrollView(this).apply { addView(buttons) })

        summary = label("", 20f, Color.rgb(160, 230, 160), bold = false)
        details = label("loading...", 14f, Color.LTGRAY, bold = false).apply { typeface = Typeface.MONOSPACE }
        col.addView(summary)
        col.addView(details)

        setContentView(ScrollView(this).apply { addView(col, MATCH_PARENT, WRAP_CONTENT) })
        buttons.getChildAt(0).requestFocus()
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun refresh() {
        // buildInfo touches files and binder calls: keep it off the UI thread.
        Thread {
            val info = try {
                buildInfo(applicationContext)
            } catch (e: Exception) {
                JSONObject().put("error", e.toString())
            }
            val port = info.optInt("port", -1)
            val ips = info.optJSONArray("lanIps")
            val firstIp = if (ips != null && ips.length() > 0) ips.optString(0) else null
            val wv = info.optJSONObject("webview")
            val text = buildString {
                appendLine("Phone URL : " + if (firstIp != null && port > 0) "http://$firstIp:$port/phone.html" else "(no LAN address)")
                appendLine("Port      : $port")
                appendLine("WebView   : ${wv?.optString("package")} ${wv?.optString("version")}")
                appendLine("Overlay   : canDrawOverlays=${Settings.canDrawOverlays(this@DiagActivity)}")
                appendLine("HOME alias: ${HomeAlias.isEnabled(this@DiagActivity)}")
                append("Device    : ${info.optString("manufacturer")} ${info.optString("model")} / Android ${info.optJSONObject("android")?.optString("release")}")
            }
            val json = try {
                info.toString(2)
            } catch (e: Exception) {
                info.toString()
            }
            runOnUiThread {
                summary.text = text
                details.text = json
            }
        }.start()
    }

    private fun toggleHome() {
        val enable = !HomeAlias.isEnabled(this)
        HomeAlias.setEnabled(this, enable)
        EventLog.record("home-alias", JSONObject().put("enabled", enable))
        val msg = if (enable) {
            "HOME alias enabled. Press Home and choose Luach TV Spike (Always)."
        } else {
            "HOME alias disabled."
        }
        Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
        refresh()
    }

    private fun openOverlaySettings() {
        val i = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))
        try {
            startActivity(i)
        } catch (e: ActivityNotFoundException) {
            // Typical on Android TV / Fire TV: no settings screen for this permission.
            Toast.makeText(
                this,
                "No overlay settings screen on this device. Use:\nadb shell appops set $packageName SYSTEM_ALERT_WINDOW allow",
                Toast.LENGTH_LONG,
            ).show()
        }
    }

    private fun label(text: String, sizeSp: Float, color: Int, bold: Boolean) = TextView(this).apply {
        this.text = text
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
        if (bold) setTypeface(typeface, Typeface.BOLD)
        setPadding(0, dp(8), 0, dp(8))
        setTextIsSelectable(false)
    }

    private fun button(text: String, onClick: () -> Unit) = Button(this).apply {
        this.text = text
        isAllCaps = false
        isFocusable = true
        setOnClickListener { onClick() }
        layoutParams = LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginEnd = dp(16) }
    }

    private fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()
}

/** The disabled-by-default HOME activity-alias declared in the manifest. */
object HomeAlias {
    private fun component(ctx: Context) = ComponentName(ctx.packageName, "org.luach.tv.spike.HomeAlias")

    fun isEnabled(ctx: Context): Boolean =
        ctx.packageManager.getComponentEnabledSetting(component(ctx)) ==
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED

    fun setEnabled(ctx: Context, enabled: Boolean) {
        ctx.packageManager.setComponentEnabledSetting(
            component(ctx),
            if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP,
        )
    }
}

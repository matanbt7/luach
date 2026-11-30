package org.luach.tv.spike

import android.webkit.WebView
import org.json.JSONObject

/** Which WebView provider (package + version) the system will use for this app. */
object WebViewInfo {
    fun current(): JSONObject {
        // Static, safe off the main thread; null if no provider is installed/enabled.
        val pi = try {
            WebView.getCurrentWebViewPackage()
        } catch (t: Throwable) {
            null
        }
        return JSONObject()
            .put("package", pi?.packageName ?: JSONObject.NULL)
            .put("version", pi?.versionName ?: JSONObject.NULL)
            .put("versionCode", pi?.longVersionCode ?: JSONObject.NULL)
    }
}

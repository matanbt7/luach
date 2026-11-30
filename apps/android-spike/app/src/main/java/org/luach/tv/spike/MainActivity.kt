package org.luach.tv.spike

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.KeyEvent
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject

/**
 * Fullscreen board: one WebView showing http://127.0.0.1:<port>/board.html.
 *
 * Recovery paths measured by the spike:
 *  - renderer crash/kill  -> onRenderProcessGone -> destroy + recreate WebView (logged)
 *  - page stops heartbeating for 2 min -> reload (3rd strike: recreate WebView) (logged)
 *  - main-frame load error -> retry every 3 s, after 5 failures open DiagActivity
 *
 * Remote keys: Back is forwarded to JS as `tv-back` and never exits the app.
 * Escape hatch to the native DiagActivity: MENU / INFO key, or Back 5x within 3 s.
 */
class MainActivity : Activity() {

    companion object {
        const val EXTRA_LAUNCH_REASON = "org.luach.tv.spike.LAUNCH_REASON"
        private const val WATCHDOG_TIMEOUT_MS = 120_000L
        private const val WATCHDOG_CHECK_MS = 15_000L
        private const val LOAD_RETRY_MS = 3_000L
        private const val MAX_LOAD_ERRORS = 5

        /** Set by DiagActivity's "crash renderer" button; consumed in onStart. */
        @Volatile var crashTestRequested = false
    }

    private lateinit var root: FrameLayout
    private var webView: WebView? = null
    private val ui = Handler(Looper.getMainLooper())

    /** Watchdog grace baseline (elapsedRealtime): last board load or return to foreground. */
    private var watchBaseline = 0L
    private var watchdogStrikes = 0
    private var loadErrors = 0
    private var currentLoadFailed = false
    /** When true, onStart does not auto-create the WebView (DiagActivity is on top after a failure). */
    private var holdWebView = false
    private val renderCrashes = ArrayDeque<Long>()
    private val backPresses = ArrayDeque<Long>()

    private val watchdog = object : Runnable {
        override fun run() {
            checkHeartbeat()
            ui.postDelayed(this, WATCHDOG_CHECK_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        setContentView(root)
        hideSystemBars()

        if (savedInstanceState == null) recordLaunch(intent)
        logWebViewProvider()

        if (DeviceServer.port < 0) DeviceServer.start(this) // second chance, e.g. port freed meanwhile
        // WebView itself is created in onStart (also covers coming back from DiagActivity).
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        recordLaunch(intent)
    }

    override fun onStart() {
        super.onStart()
        if (DeviceServer.port < 0) {
            openDiag("Local HTTP server could not bind any port ${DeviceServer.FIRST_PORT}-${DeviceServer.LAST_PORT}")
            return
        }
        if (webView == null && !holdWebView) createWebView()
        if (crashTestRequested) {
            crashTestRequested = false
            // Documented way to simulate a renderer crash; onRenderProcessGone should follow.
            webView?.loadUrl("chrome://crash")
        }
        watchBaseline = SystemClock.elapsedRealtime()
        ui.removeCallbacks(watchdog)
        ui.postDelayed(watchdog, WATCHDOG_CHECK_MS)
    }

    override fun onRestart() {
        super.onRestart()
        holdWebView = false // user came back from DiagActivity: try again
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        webView?.onResume()
    }

    override fun onPause() {
        webView?.onPause()
        super.onPause()
    }

    override fun onStop() {
        ui.removeCallbacks(watchdog)
        super.onStop()
    }

    override fun onDestroy() {
        ui.removeCallbacksAndMessages(null)
        destroyWebView()
        super.onDestroy()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    // ---------------------------------------------------------------- WebView lifecycle

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView() {
        destroyWebView()
        // Spike: allow chrome://inspect from a PC over adb.
        WebView.setWebContentsDebuggingEnabled(true)

        val wv = try {
            WebView(this)
        } catch (t: Throwable) {
            // e.g. MissingWebViewPackageException on boxes with a broken/disabled provider
            EventLog.record("webview-create-failed", JSONObject().put("error", t.toString()))
            openDiag("WebView could not be created: $t")
            return
        }

        with(wv.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
            allowFileAccess = false
            allowContentAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
            textZoom = 100 // ignore system font scale so the TV layout is predictable
        }
        wv.setBackgroundColor(Color.BLACK)
        wv.isFocusable = true
        wv.isFocusableInTouchMode = true
        wv.webViewClient = BoardClient()
        wv.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                Log.d(TAG, "console ${m.messageLevel()} ${m.sourceId()}:${m.lineNumber()} ${m.message()}")
                return true
            }
        }

        root.addView(
            wv,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
        )
        webView = wv
        wv.requestFocus()
        loadBoard("create")
    }

    private fun destroyWebView() {
        val wv = webView ?: return
        webView = null
        root.removeView(wv)
        wv.stopLoading()
        wv.destroy()
    }

    private fun boardUrl() = "http://127.0.0.1:${DeviceServer.port}/board.html"

    private fun loadBoard(why: String) {
        val wv = webView ?: return
        watchBaseline = SystemClock.elapsedRealtime()
        Log.i(TAG, "loading ${boardUrl()} ($why)")
        wv.loadUrl(boardUrl())
    }

    private inner class BoardClient : WebViewClient() {

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val host = request.url.host
            // Stay on the local server; block anything else a page might navigate to.
            return !(host == "127.0.0.1" || host == "localhost")
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
            currentLoadFailed = false
        }

        override fun onPageFinished(view: WebView, url: String?) {
            if (!currentLoadFailed) loadErrors = 0
            Log.i(TAG, "page finished: $url failed=$currentLoadFailed")
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            currentLoadFailed = true
            loadErrors++
            EventLog.record(
                "board-load-error",
                JSONObject()
                    .put("url", request.url.toString())
                    .put("code", error.errorCode)
                    .put("description", error.description?.toString() ?: "")
                    .put("attempt", loadErrors),
            )
            if (loadErrors >= MAX_LOAD_ERRORS) {
                loadErrors = 0
                openDiag("Board failed to load $MAX_LOAD_ERRORS times: ${error.description}")
            } else {
                ui.postDelayed({ loadBoard("retry after error") }, LOAD_RETRY_MS)
            }
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            handleRenderGone(view, detail)
            return true // we handled it; returning false would kill the app process
        }
    }

    private fun handleRenderGone(view: WebView, detail: RenderProcessGoneDetail) {
        val now = SystemClock.elapsedRealtime()
        renderCrashes.addLast(now)
        while (renderCrashes.isNotEmpty() && now - renderCrashes.first() > 60_000L) renderCrashes.removeFirst()

        EventLog.record(
            "render-process-gone",
            JSONObject()
                .put("didCrash", detail.didCrash()) // false = killed by the OS (low memory)
                .put("rendererPriorityAtExit", detail.rendererPriorityAtExit())
                .put("crashesLast60s", renderCrashes.size),
        )

        // The dead WebView must never be touched again except to remove + destroy it.
        if (view === webView) webView = null
        root.removeView(view)
        view.destroy()

        if (renderCrashes.size >= 3) {
            openDiag("WebView renderer died ${renderCrashes.size} times within 60 s")
        } else {
            ui.post { if (webView == null) createWebView() }
        }
    }

    // ---------------------------------------------------------------- heartbeat watchdog

    private fun checkHeartbeat() {
        if (webView == null) return
        val now = SystemClock.elapsedRealtime()
        val lastBeat = Heartbeat.lastBeatElapsed
        if (lastBeat > watchBaseline) watchdogStrikes = 0
        val lastSign = maxOf(lastBeat, watchBaseline)
        if (now - lastSign < WATCHDOG_TIMEOUT_MS) return

        watchdogStrikes++
        EventLog.record(
            "watchdog-reload",
            JSONObject()
                .put("silentMs", now - lastSign)
                .put("strike", watchdogStrikes)
                .put("lastPage", Heartbeat.lastPage ?: JSONObject.NULL),
        )
        if (watchdogStrikes >= 3) {
            watchdogStrikes = 0
            createWebView() // reloading did not help: start from a fresh WebView
        } else {
            loadBoard("watchdog")
        }
    }

    // ---------------------------------------------------------------- keys

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        when (event.keyCode) {
            KeyEvent.KEYCODE_BACK -> {
                if (event.action == KeyEvent.ACTION_UP && !event.isCanceled) onTvBack()
                return true // consume DOWN and UP: the board never exits on Back
            }
            KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_INFO -> {
                if (event.action == KeyEvent.ACTION_UP) openDiag(null)
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun onTvBack() {
        webView?.evaluateJavascript("window.dispatchEvent(new CustomEvent('tv-back'))", null)

        val now = SystemClock.elapsedRealtime()
        backPresses.addLast(now)
        while (backPresses.isNotEmpty() && now - backPresses.first() > 3_000L) backPresses.removeFirst()
        if (backPresses.size >= 5) {
            backPresses.clear()
            openDiag(null)
        }
    }

    // ---------------------------------------------------------------- helpers

    private fun openDiag(message: String?) {
        if (message != null) holdWebView = true
        startActivity(Intent(this, DiagActivity::class.java).putExtra(DiagActivity.EXTRA_MESSAGE, message))
    }

    private fun recordLaunch(i: Intent?) {
        val via = i?.getStringExtra(EXTRA_LAUNCH_REASON)
        val reason = when {
            via != null -> "activity-from-$via"
            i?.hasCategory(Intent.CATEGORY_HOME) == true -> "home"
            i?.action == Intent.ACTION_MAIN -> "launcher"
            else -> "activity-other"
        }
        EventLog.record(
            reason,
            JSONObject()
                .put("action", i?.action ?: JSONObject.NULL)
                .put("categories", i?.categories?.joinToString(",") ?: JSONObject.NULL)
                .put("canDrawOverlays", Settings.canDrawOverlays(this)),
        )
        // Consume the boot/update marker so a later onNewIntent is not mislabelled.
        i?.removeExtra(EXTRA_LAUNCH_REASON)
    }

    /** Log the WebView provider on every launch; add an event only when it changes. */
    private fun logWebViewProvider() {
        val info = WebViewInfo.current()
        Log.i(TAG, "WebView provider: $info")
        val prefs = getSharedPreferences("webview", MODE_PRIVATE)
        val key = info.toString()
        if (prefs.getString("last", null) != key) {
            EventLog.record("webview-provider", info)
            prefs.edit().putString("last", key).apply()
        }
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }
}

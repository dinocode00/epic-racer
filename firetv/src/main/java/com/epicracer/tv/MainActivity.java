package com.epicracer.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.hardware.input.InputManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.List;

/**
 * Epic Racer on a Fire TV: one full-screen web view. It opens on a small menu (assets/menu.html)
 * with two ways to play:
 *
 *  - Play: the copy of the game GitHub Pages hosts (BuildConfig.HOSTED_URL), rebuilt on every
 *    push, so it's always the newest version. No computer; Xbox controllers and the remote.
 *  - Play with phones: the game served by Epic Racer running on a computer on the same Wi-Fi
 *    (http://computer:4000). Phones join that computer as usual, and the computer pulls updates.
 *
 * Controllers are read here and handed to the page (Pads, window.EpicTV.pads()); the remote
 * stays a keyboard. Back on the remote returns to the menu; Back on the menu closes the app.
 *
 * A Fire TV is short of memory for a 3D game, so this also keeps a loading screen up until the
 * game's first frame (EpicTV.ready()), comes back to the menu if the page is stopped instead of
 * closing, and says on the next start why Android closed the app if it did.
 */
public class MainActivity extends Activity {
    private static final String MENU = "file:///android_asset/menu.html";

    private FrameLayout root;
    private WebView web;
    private View loading;
    private ProgressBar loadingBar;
    private TextView loadingText;
    private final Pads pads = new Pads();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private volatile boolean onMenu = true;
    /** Shown on the menu once, e.g. why the game couldn't be reached. */
    private volatile String note = "";
    private String target = "";
    /** The first script error while the game was loading, to show if it never starts. */
    private String firstError = null;
    private boolean pageFinished = false;
    private final Runnable loadingTimeout = this::loadingTimedOut;
    /** "Update the app" was pressed but Android first needed permission: carry on when back. */
    private boolean updateAfterPermission = false;
    private volatile boolean updating = false;
    /** What the game says it's busy with (EpicTV.step), and since when, for the loading screen. */
    private volatile String step = "";
    private long stepSince = 0;
    private long loadingSince = 0;
    private final Runnable tick = this::tickLoading;
    /** Last time the app's screen thread answered (the watchdog thread watches it). */
    private volatile long uiAlive = 0;
    private volatile boolean watching = true;

    private final InputManager.InputDeviceListener devices = new InputManager.InputDeviceListener() {
        @Override public void onInputDeviceAdded(int id) { pads.scanDevices(); }
        @Override public void onInputDeviceRemoved(int id) { pads.removed(id); }
        @Override public void onInputDeviceChanged(int id) { }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        prefs = getSharedPreferences("epic", Context.MODE_PRIVATE);
        rememberCrashes();
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        loading = buildLoadingScreen();
        setContentView(root);
        newWebView();
        hideSystemUi();

        ((InputManager) getSystemService(Context.INPUT_SERVICE)).registerInputDeviceListener(devices, ui);
        pads.scanDevices();
        showMenu(whyClosedLastTime());
        startWatchdog();
    }

    @Override
    protected void onDestroy() {
        ((InputManager) getSystemService(Context.INPUT_SERVICE)).unregisterInputDeviceListener(devices);
        watching = false;
        ui.removeCallbacksAndMessages(null);
        if (web != null) web.destroy();
        super.onDestroy();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        hideSystemUi();
        if (updateAfterPermission && Updater.mayInstall(this)) {
            updateAfterPermission = false;
            startUpdate();
        }
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    /** A fresh web view (at start, and again if Android stopped the last one's page). */
    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void newWebView() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
        }
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // the game keeps its race settings in localStorage
        s.setMediaPlaybackRequiresUserGesture(false); // sound without tapping first
        // Lets the game know it's in this app: it then uses light graphics (render/lite.ts) and
        // offers "Game updates" for the computer.
        s.setUserAgentString(s.getUserAgentString() + " EpicRacerTV/" + BuildConfig.VERSION_NAME);
        web.addJavascriptInterface(new Bridge(), "EpicTV");
        web.setWebChromeClient(new Chrome());
        web.setWebViewClient(new Client());
        root.addView(web, 0, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.requestFocus();
    }

    // ---------- loading screen ----------

    private View buildLoadingScreen() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.rgb(12, 15, 26));
        TextView title = new TextView(this);
        title.setText("EPIC RACER");
        title.setTextColor(Color.rgb(255, 140, 60));
        title.setTypeface(Typeface.DEFAULT_BOLD, Typeface.BOLD_ITALIC);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 44);
        title.setGravity(Gravity.CENTER);
        box.addView(title);
        loadingBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        loadingBar.setMax(100);
        LinearLayout.LayoutParams bar = new LinearLayout.LayoutParams(dp(420), dp(10));
        bar.topMargin = dp(24);
        box.addView(loadingBar, bar);
        loadingText = new TextView(this);
        loadingText.setTextColor(Color.rgb(170, 178, 205));
        loadingText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        loadingText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams txt = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        txt.topMargin = dp(16);
        box.addView(loadingText, txt);
        TextView hint = new TextView(this);
        hint.setText("Back cancels");
        hint.setTextColor(Color.rgb(107, 115, 145));
        hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        LinearLayout.LayoutParams h = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        h.topMargin = dp(28);
        box.addView(hint, h);
        box.setVisibility(View.GONE);
        root.addView(box, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        return box;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void showLoading(String what) {
        step = "Loading " + what;
        stepSince = loadingSince = System.currentTimeMillis();
        loadingBar.setIndeterminate(false);
        loadingBar.setProgress(0);
        loading.setVisibility(View.VISIBLE);
        loading.bringToFront();
        ui.removeCallbacks(tick);
        tickLoading();
    }

    /**
     * Once a second: the step and how long it's taken. If the seconds stop moving, the whole app
     * is frozen (the TV's graphics are busy); if they keep moving, it's only slow.
     */
    private void tickLoading() {
        if (!isLoading()) return;
        long now = System.currentTimeMillis();
        loadingText.setText(step + "…   " + (now - stepSince) / 1000 + " s"
                + (now - loadingSince > 60_000 ? "\n(" + (now - loadingSince) / 1000 + " s in all)" : ""));
        ui.postDelayed(tick, 1000);
    }

    /** The game's own start-up steps (EpicTV.step). Saved at once, in case the app is closed. */
    private void gameStep(String text) {
        step = text;
        stepSince = System.currentTimeMillis();
        prefs.edit().putString("step", text).commit();
    }

    /**
     * Notes when the app's screen thread stops answering (frozen by the TV's graphics), and for
     * how long, so that if Android closes the app the next start can say so.
     */
    private void startWatchdog() {
        uiAlive = System.currentTimeMillis();
        Thread t = new Thread(() -> {
            long savedAt = 0;
            while (watching) {
                ui.post(() -> uiAlive = System.currentTimeMillis());
                try {
                    Thread.sleep(500);
                } catch (InterruptedException e) {
                    return;
                }
                long frozen = System.currentTimeMillis() - uiAlive;
                if (frozen > 2000 && System.currentTimeMillis() - savedAt > 1000) {
                    savedAt = System.currentTimeMillis();
                    prefs.edit().putLong("frozen", frozen / 1000).commit();
                }
            }
        }, "watchdog");
        t.setDaemon(true);
        t.start();
    }

    private boolean isLoading() {
        return loading.getVisibility() == View.VISIBLE;
    }

    private void hideLoading() {
        ui.removeCallbacks(loadingTimeout);
        ui.removeCallbacks(tick);
        loading.setVisibility(View.GONE);
        web.requestFocus();
    }

    /** The page finished long ago and the game never said it was up. */
    private void loadingTimedOut() {
        if (onMenu || !isLoading()) return;
        if (firstError != null) {
            showMenu("The game hit a problem on this TV: " + firstError);
        } else {
            hideLoading(); // show whatever is there (an older game that doesn't say it's ready)
        }
    }

    // ---------- where the game comes from ----------

    private boolean fullGraphics() {
        return "full".equals(prefs.getString("graphics", "light"));
    }

    private void showMenu(String message) {
        onMenu = true;
        note = message == null ? "" : message;
        target = "";
        stage("menu");
        ui.removeCallbacks(loadingTimeout);
        loading.setVisibility(View.GONE);
        web.loadUrl(MENU);
        web.clearHistory();
        web.requestFocus();
    }

    private void startGame(String url, String what) {
        onMenu = false;
        target = what;
        firstError = null;
        pageFinished = false;
        prefs.edit().remove("step").remove("frozen").apply();
        stage("loading");
        showLoading(what);
        web.loadUrl(url);
    }

    private void playOnline() {
        prefs.edit().putString("last", "online").apply();
        // A fresh address each time, so a newly published version is never hidden by the cache.
        Uri.Builder u = Uri.parse(BuildConfig.HOSTED_URL).buildUpon()
                .appendQueryParameter("v", String.valueOf(System.currentTimeMillis()));
        if (fullGraphics()) u.appendQueryParameter("lite", "0");
        startGame(u.build().toString(), "the online game");
    }

    /** "192.168.1.20", "192.168.1.20:4000" or "http://my-pc:4000/" all work. */
    static String normalize(String address) {
        String a = address == null ? "" : address.trim();
        a = a.replaceFirst("(?i)^https?://", "");
        int slash = a.indexOf('/');
        if (slash >= 0) a = a.substring(0, slash);
        if (a.isEmpty() || !a.matches("[A-Za-z0-9.\\-]+(:\\d{1,5})?")) return null;
        if (!a.contains(":")) a = a + ":" + Finder.PORT;
        return a;
    }

    private void playComputer(String hostPort) {
        prefs.edit().putString("last", "computer").putString("computer", hostPort).apply();
        startGame("http://" + hostPort + "/" + (fullGraphics() ? "?lite=0" : ""),
                "Epic Racer from the computer at " + hostPort.replace(":" + Finder.PORT, ""));
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return false; // stay in the app (the game only ever reloads itself)
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (onMenu || pageFinished || !isLoading()) return;
            pageFinished = true;
            loadingBar.setIndeterminate(true);
            if (step.startsWith("Loading ")) {
                step = "Getting the 3D ready";
                stepSince = System.currentTimeMillis();
            }
            ui.removeCallbacks(loadingTimeout);
            ui.postDelayed(loadingTimeout, 90_000);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
            if (Build.VERSION.SDK_INT >= 23 && req.isForMainFrame()) failed();
        }

        @SuppressWarnings("deprecation")
        @Override
        public void onReceivedError(WebView view, int code, String description, String url) {
            if (Build.VERSION.SDK_INT < 23) failed();
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse res) {
            if (req.isForMainFrame() && !onMenu) failed();
        }

        /**
         * Android stopped the page (out of memory) or it crashed. Without this, Android closes
         * the whole app. Instead: a fresh web view and back to the menu with what happened.
         */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            boolean crashed = detail.didCrash();
            String where = onMenu ? "" : (isLoading() ? " while the game was loading" : " during the game");
            ui.post(() -> {
                newWebView();
                showMenu((crashed ? "The game crashed" : "The TV ran out of memory for the game") + where
                        + "." + (fullGraphics() ? " Try Graphics: Light." : ""));
            });
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int progress) {
            if (!onMenu && isLoading() && !pageFinished) loadingBar.setProgress(progress);
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            if (!onMenu && firstError == null && m.messageLevel() == ConsoleMessage.MessageLevel.ERROR
                    && !m.message().startsWith("Failed to load resource")) { // /api/... on the online copy
                firstError = m.message().length() > 160 ? m.message().substring(0, 160) + "…" : m.message();
            }
            return false;
        }
    }

    private void failed() {
        if (onMenu) return;
        String what = target;
        ui.post(() -> showMenu("Couldn't reach " + what + "."
                + (what.startsWith("the online") ? " Check the TV's internet connection."
                : " Is Epic Racer running on it, on the same Wi-Fi as the TV?")));
    }

    // ---------- why the app closed last time ----------

    /** Where we are, kept across a crash: menu, loading or playing. */
    private void stage(String s) {
        prefs.edit().putString("stage", s).apply();
    }

    /** Java crashes: noted before Android closes the app, and shown on the next start. */
    private void rememberCrashes() {
        Thread.UncaughtExceptionHandler next = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            StringWriter w = new StringWriter();
            e.printStackTrace(new PrintWriter(w));
            String trace = w.toString();
            prefs.edit().putString("crash", trace.length() > 300 ? trace.substring(0, 300) : trace).commit();
            if (next != null) next.uncaughtException(t, e);
        });
    }

    private String whyClosedLastTime() {
        String stage = prefs.getString("stage", "menu");
        String when = "loading".equals(stage) ? " while the game was loading"
                : "playing".equals(stage) ? " during the game" : "";
        String crash = prefs.getString("crash", null);
        String lastStep = prefs.getString("step", null);
        long frozen = prefs.getLong("frozen", 0);
        if ("loading".equals(stage) && lastStep != null) {
            when += " (at: " + lastStep + (frozen > 0 ? "; the app had been frozen for " + frozen + " s" : "") + ")";
        } else if (frozen > 0 && !"menu".equals(stage)) {
            when += " (the app had been frozen for " + frozen + " s)";
        }
        prefs.edit().remove("crash").remove("step").remove("frozen").putString("stage", "menu").apply();
        if (crash != null) return "Last time the app crashed" + when + ": " + crash.split("\n")[0];
        if (Build.VERSION.SDK_INT >= 30) {
            String reason = exitReason();
            if (reason != null) return "Last time Android closed the app" + when + ": " + reason;
        }
        if ("loading".equals(stage)) return "Last time the app closed" + when + ".";
        return "";
    }

    /** Android 11+: why the app's last run ended, if it ended badly while on screen. */
    private String exitReason() {
        if (Build.VERSION.SDK_INT < 30) return null;
        try {
            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            List<ApplicationExitInfo> exits = am.getHistoricalProcessExitReasons(getPackageName(), 0, 1);
            if (exits.isEmpty()) return null;
            ApplicationExitInfo x = exits.get(0);
            long seen = prefs.getLong("seenExit", 0);
            prefs.edit().putLong("seenExit", x.getTimestamp()).apply();
            if (x.getTimestamp() <= seen) return null;
            String why;
            switch (x.getReason()) {
                case ApplicationExitInfo.REASON_ANR: why = "it stopped responding"; break;
                case ApplicationExitInfo.REASON_CRASH: why = "it crashed"; break;
                case ApplicationExitInfo.REASON_CRASH_NATIVE: why = "it crashed (in the graphics or web code)"; break;
                case ApplicationExitInfo.REASON_LOW_MEMORY: why = "the TV ran out of memory"; break;
                case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE: why = "it used too much of the TV"; break;
                case ApplicationExitInfo.REASON_SIGNALED: why = "it was stopped (signal " + x.getStatus() + ")"; break;
                case ApplicationExitInfo.REASON_DEPENDENCY_DIED: why = "a part it needs stopped"; break;
                default: return null; // closed normally, by you, or in the background
            }
            // Only if it was on screen: Android ends apps in the background all the time.
            if (x.getImportance() > ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
                    && x.getReason() != ApplicationExitInfo.REASON_ANR
                    && x.getReason() != ApplicationExitInfo.REASON_CRASH
                    && x.getReason() != ApplicationExitInfo.REASON_CRASH_NATIVE) return null;
            String d = x.getDescription();
            if (d != null && !d.isEmpty()) why += " (" + (d.length() > 120 ? d.substring(0, 120) + "…" : d) + ")";
            return why + ".";
        } catch (Exception e) {
            return null;
        }
    }

    // ---------- updating the app itself (Updater) ----------

    private void toMenu(String js) {
        ui.post(() -> { if (onMenu) web.evaluateJavascript(js, null); });
    }

    private void startUpdate() {
        if (updating) return;
        if (!Updater.mayInstall(this)) {
            updateAfterPermission = true;
            boolean opened = Updater.openInstallPermission(this);
            toMenu("window.tvUpdateNote && tvUpdateNote(" + q(opened
                    ? "Turn on Epic Racer (Allow from this source), then press Back to come here again."
                    : "First allow it: Settings → My Fire TV → Developer options → Install unknown apps → Epic Racer: ON.") + ")");
            return;
        }
        updating = true;
        new Thread(() -> {
            String err = Updater.download(this, (pct) -> toMenu("window.tvUpdateProgress && tvUpdateProgress(" + pct + ")"));
            if (err == null) err = Updater.install(this);
            updating = false;
            toMenu(err == null ? "window.tvUpdateNote && tvUpdateNote(" + q("Press Install to finish the update.") + ")"
                    : "window.tvUpdateFailed && tvUpdateFailed(" + q(err) + ")");
        }, "update-app").start();
    }

    // ---------- remote and controllers ----------

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int code = e.getKeyCode();
        if (pads.onKey(e)) {
            // B on a controller cancels the loading screen, like Back on the remote.
            if (code == KeyEvent.KEYCODE_BUTTON_B && e.getAction() == KeyEvent.ACTION_UP && !onMenu && isLoading())
                showMenu("");
            return true; // otherwise controller buttons go to the game as a gamepad
        }
        if (code == KeyEvent.KEYCODE_BACK) {
            if (e.getAction() == KeyEvent.ACTION_UP) back();
            return true;
        }
        // The remote's middle button acts as Enter (join / ready / OK).
        if (code == KeyEvent.KEYCODE_DPAD_CENTER) return super.dispatchKeyEvent(remap(e, KeyEvent.KEYCODE_ENTER));
        // ≡ and play/pause: Escape (pause the race, close a panel).
        if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
            return super.dispatchKeyEvent(remap(e, KeyEvent.KEYCODE_ESCAPE));
        return super.dispatchKeyEvent(e);
    }

    private static KeyEvent remap(KeyEvent e, int code) {
        return new KeyEvent(e.getDownTime(), e.getEventTime(), e.getAction(), code, e.getRepeatCount(),
                e.getMetaState(), e.getDeviceId(), e.getScanCode(), e.getFlags(), e.getSource());
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (pads.onMotion(e)) return true;
        return super.dispatchGenericMotionEvent(e);
    }

    /** Remote Back: in the game, back to the menu; on the menu, let it close a panel, else quit. */
    private void back() {
        if (!onMenu) {
            showMenu("");
            return;
        }
        web.evaluateJavascript("window.tvBack ? tvBack() : false", (handled) -> {
            if (!"true".equals(handled)) finish();
        });
    }

    // ---------- what the pages can call (window.EpicTV) ----------

    private static String q(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : (s == null ? "" : s).toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 0x20) b.append(' ');
            else if (c == '<') b.append("\\u003c");
            else b.append(c);
        }
        return b.append('"').toString();
    }

    final class Bridge {
        /** Controllers, for the game and the menu (see Pads.json). */
        @JavascriptInterface
        public String pads() {
            return pads.json();
        }

        /** What the game's start-up is busy with ("Building The Drefahl Farm", ...). */
        @JavascriptInterface
        public void step(String text) {
            if (onMenu || text == null) return;
            String t = text.length() > 60 ? text.substring(0, 60) : text;
            gameStep(t);
        }

        /** The game's first frame is on screen. */
        @JavascriptInterface
        public void ready() {
            ui.post(() -> {
                if (onMenu) return;
                stage("playing");
                prefs.edit().remove("step").apply();
                hideLoading();
            });
        }

        // The rest only work from the app's own menu page.

        @JavascriptInterface
        public String state() {
            if (!onMenu) return "{}";
            String n = note;
            note = "";
            return "{\"last\":" + q(prefs.getString("last", "")) + ",\"computer\":" + q(prefs.getString("computer", ""))
                    + ",\"note\":" + q(n) + ",\"version\":" + q(BuildConfig.VERSION_NAME)
                    + ",\"graphics\":" + q(fullGraphics() ? "full" : "light")
                    + ",\"online\":" + q(BuildConfig.HOSTED_URL) + "}";
        }

        /** "light" (the default: smaller textures, no glow or grass) or "full". */
        @JavascriptInterface
        public void setGraphics(String g) {
            if (onMenu) prefs.edit().putString("graphics", "full".equals(g) ? "full" : "light").apply();
        }

        @JavascriptInterface
        public void playOnline() {
            if (onMenu) ui.post(MainActivity.this::playOnline);
        }

        /** Returns false if the address doesn't look like one. */
        @JavascriptInterface
        public boolean playComputer(String address) {
            if (!onMenu) return false;
            String a = normalize(address);
            if (a == null) return false;
            ui.post(() -> MainActivity.this.playComputer(a));
            return true;
        }

        /** Looks for computers running Epic Racer; answers with window.tvFound([{address, room}]). */
        @JavascriptInterface
        public void findComputers() {
            if (!onMenu) return;
            new Thread(() -> {
                List<Finder.Found> found = Finder.scan();
                StringBuilder s = new StringBuilder("[");
                for (int i = 0; i < found.size(); i++) {
                    if (i > 0) s.append(',');
                    s.append("{\"address\":").append(q(found.get(i).address))
                            .append(",\"room\":").append(q(found.get(i).room)).append('}');
                }
                String js = "window.tvFound && tvFound(" + s.append(']') + ")";
                ui.post(() -> { if (onMenu) web.evaluateJavascript(js, null); });
            }, "find-computers").start();
        }

        /** Is there a newer app? Answers with window.tvUpdate(newestVersionCode) if so. */
        @JavascriptInterface
        public void checkForUpdate() {
            if (!onMenu) return;
            new Thread(() -> {
                int latest = Updater.latest();
                if (latest > BuildConfig.VERSION_CODE) toMenu("window.tvUpdate && tvUpdate(" + latest + ")");
            }, "check-update").start();
        }

        /** Downloads and installs the newer app (Android asks to confirm with "Install"). */
        @JavascriptInterface
        public void updateApp() {
            if (onMenu) ui.post(MainActivity.this::startUpdate);
        }

        @JavascriptInterface
        public void quit() {
            if (onMenu) ui.post(MainActivity.this::finish);
        }
    }
}

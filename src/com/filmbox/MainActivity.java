package com.filmbox;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

import org.json.JSONObject;

public class MainActivity extends Activity {

    private WebView web;
    private LocalServer server;
    private FrameLayout root;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private int port = 0;
    private String bootError = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 网络层调优，必须在任何连接建立之前设置
        try {
            // 默认只有 5 条 keep-alive 连接；播放时要同时拉 6 个分片，会互相踢掉
            System.setProperty("http.maxConnections", "16");
            System.setProperty("http.keepAlive", "true");
            // 域名解析缓存从默认 30 秒提到 5 分钟，省掉重复 DNS
            java.security.Security.setProperty("networkaddress.cache.ttl", "300");
            java.security.Security.setProperty("networkaddress.cache.negative.ttl", "10");
        } catch (Throwable ignored) {
        }

        try {
            applySystemBars(true); // 默认浅色主题
        } catch (Throwable ignored) {
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(0xFFF5F5F8);
        setContentView(root);

        // 国产 ROM（澎湃/鸿蒙等）可能把 WebView 供应商停用，new WebView 会直接抛异常
        try {
            web = new WebView(this);
        } catch (Throwable t) {
            showFatal("系统 WebView 不可用",
                    "这台手机上的 Android System WebView 被停用或损坏了，光影靠它来显示界面。\n\n"
                            + "修复办法：设置 → 应用管理 → 搜索「Android System WebView」→ 启用；"
                            + "或在应用商店把它更新到最新版，然后重新打开光影。\n\n"
                            + "错误信息：" + t);
            return;
        }

        try {
            WebView.setWebContentsDebuggingEnabled(true);
        } catch (Throwable ignored) {
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        try {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        } catch (Throwable ignored) {
        }
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(false);
        s.setTextZoom(100);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                root.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
                web.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                hideFullscreen();
            }
        });
        web.setBackgroundColor(0xFF0B0B0D);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new HostBridge(), "Host");

        root.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        String url;
        try {
            server = new LocalServer(getAssets());
            port = server.start();
            url = "http://127.0.0.1:" + port + "/index.html";
        } catch (Throwable e) {
            bootError = String.valueOf(e);
            web.loadDataWithBaseURL(null, errorHtml(e), "text/html", "utf-8", null);
            return;
        }
        web.loadUrl(url);
    }

    private String errorHtml(Throwable e) {
        return "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{background:#0b0b0d;color:#e6e6ea;font:15px/1.7 -apple-system,sans-serif;"
                + "padding:32px}h1{font-size:18px;color:#e8b44a}p{color:#9a9aa6}</style></head><body>"
                + "<h1>本地服务没有启动</h1><p>请杀掉应用后重新打开。如果一直这样，把下面这行发给我。</p>"
                + "<p>" + e + "</p></body></html>";
    }

    /** WebView 都起不来时的兜底界面 */
    private void showFatal(String title, String detail) {
        TextView tv = new TextView(this);
        tv.setText(title + "\n\n" + detail);
        tv.setTextColor(0xFFE6E6EA);
        tv.setTextSize(15);
        tv.setLineSpacing(0, 1.35f);
        tv.setGravity(Gravity.CENTER_VERTICAL);
        tv.setPadding(64, 120, 64, 64);
        root.addView(tv, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
    }

    /** 暴露给页面的自检信息 */
    private class HostBridge {
        @JavascriptInterface
        public String info() {
            JSONObject o = new JSONObject();
            try {
                o.put("sdk", Build.VERSION.SDK_INT);
                o.put("release", Build.VERSION.RELEASE);
                o.put("brand", Build.BRAND);
                o.put("model", Build.MODEL);
                o.put("port", port);
                o.put("bootError", bootError == null ? "" : bootError);
                o.put("ua", WebSettings.getDefaultUserAgent(MainActivity.this));
                try {
                    if (Build.VERSION.SDK_INT >= 26) {
                        android.content.pm.PackageInfo p = WebView.getCurrentWebViewPackage();
                        o.put("webview", p == null ? "" : p.packageName + " " + p.versionName);
                    }
                } catch (Throwable ignored) {
                }
            } catch (Throwable ignored) {
            }
            return o.toString();
        }

        /** 页面切深色/浅色时同步调一下状态栏与导航栏的图标颜色 */
        @JavascriptInterface
        public void setTheme(final String mode) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        boolean light = "light".equals(mode);
                        applySystemBars(light);
                        if (root != null) root.setBackgroundColor(light ? 0xFFF5F5F8 : 0xFF0B0B0D);
                        if (web != null) web.setBackgroundColor(light ? 0xFFF5F5F8 : 0xFF0B0B0D);
                    } catch (Throwable ignored) {
                    }
                }
            });
        }

        /** 读原生备份（localStorage 因为换端口/清 WebView 数据丢了的时候用来回灌） */
        @JavascriptInterface
        public String loadState() {
            try {
                return getPreferences(MODE_PRIVATE).getString("app_state", "");
            } catch (Throwable t) {
                return "";
            }
        }

        /** 存一份原生备份，页面每次保存状态都会调 */
        @JavascriptInterface
        public void saveState(String json) {
            if (json == null || json.length() == 0) return;
            try {
                getPreferences(MODE_PRIVATE).edit().putString("app_state", json).apply();
            } catch (Throwable ignored) {
            }
        }

        /** 网页线路：用内置浏览器打开原网页播放 */
        @JavascriptInterface
        public void openWebPlayer(final String url) {
            if (url == null || url.length() == 0) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        openWebOverlay(url);
                    } catch (Throwable ignored) {
                    }
                }
            });
        }

        /** 播放页点「全屏」：切横屏 + 隐藏状态栏/导航栏；退出时恢复竖屏 */
        @JavascriptInterface
        public void setFullscreen(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (on) {
                            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                            applyImmersive(true);
                        } else {
                            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                            applyImmersive(false);
                            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                        }
                    } catch (Throwable ignored) {
                    }
                }
            });
        }
    }

    /** 隐藏/显示系统栏。用 IMMERSIVE_STICKY，手指从边缘划出来会临时出现再自动收回去 */
    private void applyImmersive(boolean on) {
        try {
            View dv = getWindow().getDecorView();
            int flags = dv.getSystemUiVisibility();
            if (on) {
                flags |= View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
            } else {
                flags &= ~(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
            }
            dv.setSystemUiVisibility(flags);
        } catch (Throwable ignored) {
        }
    }

    /** 浅色页面要用深色图标，深色页面用浅色图标；导航栏底色跟着页面走 */
    private void applySystemBars(boolean light) {
        if (Build.VERSION.SDK_INT >= 23) {
            View dv = getWindow().getDecorView();
            int flags = dv.getSystemUiVisibility();
            if (light) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            } else {
                flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            }
            if (Build.VERSION.SDK_INT >= 26) {
                if (light) {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                } else {
                    flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                }
            }
            dv.setSystemUiVisibility(flags);
        }
        getWindow().setStatusBarColor(light ? 0xFFF5F5F8 : 0xFF0B0B0D);
        getWindow().setNavigationBarColor(light ? 0xFFF5F5F8 : 0xFF0B0B0D);
    }

    private void hideFullscreen() {
        if (fullscreenView == null) return;
        root.removeView(fullscreenView);
        fullscreenView = null;
        web.setVisibility(View.VISIBLE);
        if (fullscreenCallback != null) {
            fullscreenCallback.onCustomViewHidden();
            fullscreenCallback = null;
        }
    }

    /* ---------------------------------------------------------------- 网页播放器
       有些源（红牛、火狐之类）给的播放地址是一个网页，真正的播放器在页面里。
       这种线路我们用第二个 WebView 直接打开原网页：origin 还是人家的域名，
       它自己的脚本、加密、请求头都能正常工作，比在本地代理里硬啃 m3u8 靠谱得多。 */

    private FrameLayout webOverlayWrap;
    private WebView webOverlay;

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density + 0.5f);
    }

    private void openWebOverlay(String url) {
        closeWebOverlay();
        if (root == null || url == null || url.length() == 0) return;

        WebView v = new WebView(this);
        WebSettings st = v.getSettings();
        st.setJavaScriptEnabled(true);
        st.setDomStorageEnabled(true);
        st.setDatabaseEnabled(true);
        st.setMediaPlaybackRequiresUserGesture(false);
        st.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        st.setUseWideViewPort(false);
        st.setLoadWithOverviewMode(true);
        st.setSupportZoom(false);
        // 不少站点会拦 WebView 的 UA（带 "; wv"），去掉伪装成普通浏览器
        try {
            String ua = st.getUserAgentString();
            if (ua != null) st.setUserAgentString(ua.replace("; wv", "").replace(" Version/4.0", ""));
        } catch (Throwable ignored) {
        }
        v.setBackgroundColor(0xFF000000);
        v.setWebViewClient(new WebViewClient());
        v.setWebChromeClient(new WebChromeClient());

        FrameLayout wrap = new FrameLayout(this);
        wrap.setBackgroundColor(0xFF000000);
        wrap.addView(v, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        TextView close = new TextView(this);
        close.setText("✕");
        close.setTextSize(17);
        close.setTextColor(0xFFFFFFFF);
        close.setGravity(Gravity.CENTER);
        close.setBackgroundColor(0x66000000);
        close.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View x) {
                closeWebOverlay();
            }
        });
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(dp(38), dp(38), Gravity.TOP | Gravity.END);
        lp.setMargins(0, dp(14), dp(14), 0);
        wrap.addView(close, lp);

        root.addView(wrap, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webOverlayWrap = wrap;
        webOverlay = v;
        try {
            v.loadUrl(url);
        } catch (Throwable t) {
            closeWebOverlay();
        }
    }

    private void closeWebOverlay() {
        if (webOverlayWrap == null && webOverlay == null) return;
        try {
            if (webOverlay != null) {
                webOverlay.stopLoading();
                if (webOverlayWrap != null) webOverlayWrap.removeView(webOverlay);
                webOverlay.destroy();
            }
        } catch (Throwable ignored) {
        }
        try {
            if (webOverlayWrap != null && root != null) root.removeView(webOverlayWrap);
        } catch (Throwable ignored) {
        }
        webOverlay = null;
        webOverlayWrap = null;
    }

    @Override
    public void onBackPressed() {
        if (webOverlayWrap != null) {
            closeWebOverlay();
            return;
        }
        if (fullscreenView != null) {
            hideFullscreen();
            return;
        }
        if (web == null) {
            super.onBackPressed();
            return;
        }
        // 页面自己处理返回（关播放器/关弹层/回上一页），处理不了才退出
        try {
            web.evaluateJavascript(
                    "(function(){try{return (window.__onAndroidBack&&window.__onAndroidBack())?'1':'0'}catch(e){return '0'}})()",
                    new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String value) {
                            if (!"\"1\"".equals(value)) {
                                MainActivity.super.onBackPressed();
                            }
                        }
                    });
        } catch (Throwable t) {
            super.onBackPressed();
        }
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
    }

    @Override
    protected void onDestroy() {
        closeWebOverlay();
        if (server != null) server.stop();
        if (web != null) {
            try {
                root.removeView(web);
                web.destroy();
            } catch (Throwable ignored) {
            }
        }
        super.onDestroy();
    }
}

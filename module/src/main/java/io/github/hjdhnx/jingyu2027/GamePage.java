/* 游戏页：WebView 承载随包分离文件游戏（html/css/js/图片），存档走 DOM Storage 本机保存。
 * 模块 assets 不会合并进宿主 APK 的 android_asset，需从模块包目录读取/解包。
 * 入口仍为 game.html（路径不变，老存档兼容），相对路径引用同目录资源。 */
package io.github.hjdhnx.jingyu2027;

import android.annotation.SuppressLint;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.fongmi.vodplus.module.ModuleEnvironment;
import com.fongmi.vodplus.module.ModulePage;
import com.fongmi.vodplus.module.PageHost;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Enumeration;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public final class GamePage implements ModulePage {
    private final ModuleEnvironment env;
    private WebView web;

    GamePage(ModuleEnvironment env) {
        this.env = env;
    }

    @Override public String title() { return "鲸遇"; }

    /** 定位入口 game.html：资产目录已有分离文件则直接用，否则把包内 assets/ 全部解到数据目录。 */
    private File gameFile() {
        if (env == null) return null;
        File direct = new File(env.assetsDirectory(), "game.html");
        if (direct.isFile() && new File(env.assetsDirectory(), "build-info.json").isFile()) return direct;
        try (ZipFile zip = new ZipFile(env.archive())) {
            File base = env.dataDirectory();
            String basePath = base.getCanonicalPath();
            boolean found = false;
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String name = entry.getName();
                if (!name.startsWith("assets/") || entry.isDirectory()) continue;
                String rel = name.substring("assets/".length());
                if (rel.isEmpty() || rel.equals("module-icon.png")) continue;
                File out = new File(base, rel);
                if (!out.getCanonicalPath().startsWith(basePath + File.separator)) continue; // 防路径穿越
                File parent = out.getParentFile();
                if (parent != null) parent.mkdirs();
                try (InputStream in = zip.getInputStream(entry);
                     FileOutputStream os = new FileOutputStream(out)) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                }
                if (rel.equals("game.html")) found = true;
            }
            File game = new File(base, "game.html");
            return found && game.isFile() ? game : null;
        } catch (Exception e) {
            env.host().log(env.moduleId(), "读取游戏文件失败: " + e.getClass().getSimpleName());
            return null;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override public View createView(PageHost host, Bundle savedState) {
        web = new WebView(host.moduleViewContext());
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        web.setWebViewClient(new WebViewClient());
        File game = gameFile();
        if (game != null) {
            web.loadUrl("file://" + game.getAbsolutePath());
            env.host().log(env.moduleId(), "鲸遇游戏页已打开");
        } else {
            web.loadDataWithBaseURL(null,
                    "<meta charset=utf-8><body style='background:#2a1450;color:#fff;" +
                    "font-family:sans-serif;padding:24px'>游戏文件缺失，请重新安装模块。</body>",
                    "text/html", "utf-8", null);
        }
        return web;
    }

    @Override public void onVisible() {
        if (web != null) web.onResume();
    }

    @Override public void onHidden() {
        if (web != null) web.onPause();
    }

    @Override public boolean onBack() {
        if (web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return false;
    }

    @Override public void destroy() {
        if (web != null) {
            web.stopLoading();
            web.destroy();
            web = null;
        }
    }
}

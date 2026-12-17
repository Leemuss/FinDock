package com.findock.app;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.util.Base64;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.plugin.WebView;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.zip.GZIPInputStream;
import org.json.JSONObject;

/**
 * Native Android hot-update plugin for FinDock.
 * Consumes the exact same SHA-256 verified findock-hot-bundle-<version>.json.gz
 * format as Electron Desktop, with path-traversal guards and crash-loop auto-rollback.
 */
@CapacitorPlugin(name = "FinDockHotUpdate")
public class FinDockHotUpdatePlugin extends Plugin {

    private static final String PREFS_NAME = "FinDockHotUpdate";
    private static final String KEY_ACTIVE_VERSION = "activeHotVersion";
    private static final String KEY_ACTIVE_PATH = "activeHotPath";
    private static final String KEY_STAGED_VERSION = "stagedHotVersion";
    private static final String KEY_STAGED_PATH = "stagedHotPath";
    private static final String KEY_BOOT_ATTEMPTS = "bootAttempts";
    private static final String HOT_ROOT_DIR = "findock-hot-bundles";
    private static final int MAX_BUNDLE_BYTES = 25 * 1024 * 1024;
    private static final int MAX_BOOT_ATTEMPTS = 2;

    /**
     * Called in MainActivity.onCreate() BEFORE super.onCreate() to protect against
     * white-screen/crash loops from any broken hot bundle.
     */
    public static void guardBootBeforeBridge(Context context) {
        SharedPreferences capPrefs = context.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE);
        SharedPreferences hotPrefs = context.getSharedPreferences(PREFS_NAME, Activity.MODE_PRIVATE);

        String capPath = capPrefs.getString(WebView.CAP_SERVER_PATH, "");
        String activeVersion = hotPrefs.getString(KEY_ACTIVE_VERSION, "");
        if (capPath == null || capPath.isEmpty()) {
            if (activeVersion != null && !activeVersion.isEmpty()) {
                hotPrefs.edit()
                    .remove(KEY_ACTIVE_VERSION)
                    .remove(KEY_ACTIVE_PATH)
                    .putInt(KEY_BOOT_ATTEMPTS, 0)
                    .apply();
            }
            return;
        }

        File indexHtml = new File(capPath, "index.html");
        int attempts = hotPrefs.getInt(KEY_BOOT_ATTEMPTS, 0);
        if (!indexHtml.isFile() || attempts >= MAX_BOOT_ATTEMPTS) {
            capPrefs.edit().remove(WebView.CAP_SERVER_PATH).apply();
            hotPrefs.edit()
                .remove(KEY_ACTIVE_VERSION)
                .remove(KEY_ACTIVE_PATH)
                .putInt(KEY_BOOT_ATTEMPTS, 0)
                .apply();
            return;
        }

        hotPrefs.edit().putInt(KEY_BOOT_ATTEMPTS, attempts + 1).apply();
    }

    private String getCoreVersionName() {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            if (info != null && info.versionName != null && !info.versionName.trim().isEmpty()) {
                return normalizeSemver(info.versionName);
            }
        } catch (Exception ignored) {
            // Fall through
        }
        return "1.6.8";
    }

    private static String normalizeSemver(String raw) {
        if (raw == null) return "";
        String t = raw.trim();
        if (t.startsWith("v") || t.startsWith("V")) {
            t = t.substring(1);
        }
        return t;
    }

    private static int compareSemver(String a, String b) {
        String[] pa = normalizeSemver(a).split("[.+-]");
        String[] pb = normalizeSemver(b).split("[.+-]");
        int len = Math.max(Math.max(pa.length, pb.length), 3);
        for (int i = 0; i < len; i++) {
            int da = 0;
            int db = 0;
            if (i < pa.length) {
                try { da = Integer.parseInt(pa[i]); } catch (NumberFormatException ignored) {}
            }
            if (i < pb.length) {
                try { db = Integer.parseInt(pb[i]); } catch (NumberFormatException ignored) {}
            }
            if (da != db) return da > db ? 1 : -1;
        }
        return 0;
    }

    private static boolean isSafeRelativePath(String relPath) {
        if (relPath == null || relPath.isEmpty()) return false;
        if (relPath.startsWith("/") || relPath.startsWith("\\")) return false;
        if (relPath.contains("..") || relPath.contains(":") || relPath.contains("\0")) return false;
        return true;
    }

    private static void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursively(child);
                }
            }
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
    }

    private byte[] downloadBytes(String rawUrl, String authHeader) throws IOException {
        String currentUrl = rawUrl;
        HttpURLConnection conn = null;
        for (int redirect = 0; redirect < 6; redirect++) {
            URL url = new URL(currentUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(30_000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", "FinDock-Android/" + getCoreVersionName());
            conn.setRequestProperty("Accept", "*/*");
            if (authHeader != null && !authHeader.isEmpty() && redirect == 0) {
                conn.setRequestProperty("Authorization", authHeader);
            }

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IOException("Redirect missing Location header");
                }
                currentUrl = new URL(url, location).toString();
                continue;
            }

            if (code < 200 || code >= 300) {
                conn.disconnect();
                throw new IOException("HTTP " + code);
            }

            long total = conn.getContentLengthLong();
            if (total > MAX_BUNDLE_BYTES) {
                conn.disconnect();
                throw new IOException("Hot bundle exceeds size limit");
            }

            try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[16 * 1024];
                long received = 0;
                int lastReportedPct = -1;
                int n;
                while ((n = in.read(buf)) != -1) {
                    received += n;
                    if (received > MAX_BUNDLE_BYTES) {
                        throw new IOException("Hot bundle exceeded max download limit");
                    }
                    out.write(buf, 0, n);
                    int pct = total > 0 ? (int) Math.min(99, (received * 100L) / total) : 50;
                    if (pct >= lastReportedPct + 5) {
                        lastReportedPct = pct;
                        JSObject ev = new JSObject();
                        ev.put("progress", pct);
                        ev.put("downloadedBytes", received);
                        ev.put("totalBytes", Math.max(total, received));
                        notifyListeners("hotUpdateProgress", ev);
                    }
                }
                JSObject doneEv = new JSObject();
                doneEv.put("progress", 100);
                doneEv.put("downloadedBytes", received);
                doneEv.put("totalBytes", Math.max(total, received));
                notifyListeners("hotUpdateProgress", doneEv);
                return out.toByteArray();
            } finally {
                conn.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }

    private static String decodeManifestText(byte[] raw, boolean isGzipHint) throws IOException {
        boolean looksGzip = raw.length >= 2 && (raw[0] == (byte) 0x1f) && (raw[1] == (byte) 0x8b);
        if (!isGzipHint && !looksGzip) {
            return new String(raw, StandardCharsets.UTF_8);
        }
        try (GZIPInputStream gz = new GZIPInputStream(new ByteArrayInputStream(raw));
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16 * 1024];
            int n;
            while ((n = gz.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }

    private static String computeHotFilesSha256(JSONObject filesObj, List<String> sortedKeys) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        for (String key : sortedKeys) {
            String b64 = filesObj.getString(key);
            digest.update(key.getBytes(StandardCharsets.UTF_8));
            digest.update((byte) 0);
            digest.update(b64.getBytes(StandardCharsets.UTF_8));
            digest.update((byte) '\n');
        }
        byte[] hash = digest.digest();
        StringBuilder sb = new StringBuilder(hash.length * 2);
        for (byte b : hash) {
            sb.append(String.format(Locale.US, "%02x", b & 0xff));
        }
        return sb.toString();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        SharedPreferences hotPrefs = getContext().getSharedPreferences(PREFS_NAME, Activity.MODE_PRIVATE);
        SharedPreferences capPrefs = getContext().getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE);
        String coreVersion = getCoreVersionName();
        String serverPath = bridge != null ? bridge.getServerBasePath() : capPrefs.getString(WebView.CAP_SERVER_PATH, "");
        String activeHotVersion = hotPrefs.getString(KEY_ACTIVE_VERSION, null);
        String activeHotPath = hotPrefs.getString(KEY_ACTIVE_PATH, null);

        // If Capacitor booted built-in assets (e.g. after a fresh APK upgrade), clear stale activeHotVersion
        if (activeHotPath == null || serverPath == null || !serverPath.equals(activeHotPath) || !new File(activeHotPath, "index.html").isFile()) {
            activeHotVersion = null;
            hotPrefs.edit().remove(KEY_ACTIVE_VERSION).remove(KEY_ACTIVE_PATH).apply();
        }

        JSObject ret = new JSObject();
        ret.put("coreVersion", coreVersion);
        ret.put("activeHotVersion", activeHotVersion);
        ret.put("stagedHotVersion", hotPrefs.getString(KEY_STAGED_VERSION, null));
        ret.put("serverBasePath", serverPath);
        call.resolve(ret);
    }

    @PluginMethod
    public void confirmBoot(PluginCall call) {
        SharedPreferences hotPrefs = getContext().getSharedPreferences(PREFS_NAME, Activity.MODE_PRIVATE);
        hotPrefs.edit().putInt(KEY_BOOT_ATTEMPTS, 0).apply();
        JSObject ret = new JSObject();
        ret.put("confirmed", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndStageHotBundle(PluginCall call) {
        String url = call.getString("url", "");
        String authHeader = call.getString("authHeader", "");
        if (url == null || url.trim().isEmpty()) {
            call.reject("缺少热更新包下载地址");
            return;
        }

        final String targetUrl = url.trim();
        final String coreVersion = getCoreVersionName();

        new Thread(() -> {
            File stagingDir = null;
            try {
                byte[] raw = downloadBytes(targetUrl, authHeader);
                String jsonText = decodeManifestText(raw, targetUrl.toLowerCase(Locale.US).endsWith(".gz"));
                JSONObject manifest = new JSONObject(jsonText);

                String version = normalizeSemver(manifest.optString("version", ""));
                String minCore = normalizeSemver(manifest.optString("minCoreVersion", ""));
                String expectedSha = manifest.optString("sha256", "").trim().toLowerCase(Locale.US);
                JSONObject filesObj = manifest.optJSONObject("files");

                if (version.isEmpty() || expectedSha.isEmpty() || filesObj == null || filesObj.length() == 0) {
                    call.reject("热更新包清单格式无效");
                    return;
                }
                if (!minCore.isEmpty() && compareSemver(coreVersion, minCore) < 0) {
                    call.reject("该版本要求核心内核 v" + minCore + " 及以上，请下载最新 APK 覆盖安装");
                    return;
                }
                if (!filesObj.has("index.html")) {
                    call.reject("热更新包缺少入口文件 index.html");
                    return;
                }

                List<String> sortedKeys = new ArrayList<>();
                Iterator<String> keysIter = filesObj.keys();
                while (keysIter.hasNext()) {
                    String k = keysIter.next();
                    if (!isSafeRelativePath(k)) {
                        call.reject("热更新包包含非法路径: " + k);
                        return;
                    }
                    sortedKeys.add(k);
                }
                Collections.sort(sortedKeys);

                String computedSha = computeHotFilesSha256(filesObj, sortedKeys);
                if (!computedSha.equals(expectedSha)) {
                    call.reject("热更新包 SHA-256 完整性校验失败，已拒绝应用");
                    return;
                }

                File hotRoot = new File(getContext().getFilesDir(), HOT_ROOT_DIR);
                if (!hotRoot.exists() && !hotRoot.mkdirs()) {
                    throw new IOException("无法创建热更新目录");
                }

                String safeDirName = version.replaceAll("[^0-9A-Za-z._-]", "_");
                stagingDir = new File(hotRoot, safeDirName + ".staging-" + System.currentTimeMillis());
                if (!stagingDir.mkdirs()) {
                    throw new IOException("无法创建热更新暂存目录");
                }

                String canonicalRoot = stagingDir.getCanonicalPath() + File.separator;
                for (String relPath : sortedKeys) {
                    File dest = new File(stagingDir, relPath.replace('/', File.separatorChar));
                    if (!dest.getCanonicalPath().startsWith(canonicalRoot)) {
                        throw new IOException("越界写入拦截: " + relPath);
                    }
                    File parent = dest.getParentFile();
                    if (parent != null && !parent.exists() && !parent.mkdirs()) {
                        throw new IOException("无法创建子目录: " + relPath);
                    }
                    byte[] decoded = Base64.decode(filesObj.getString(relPath), Base64.DEFAULT);
                    try (FileOutputStream fos = new FileOutputStream(dest)) {
                        fos.write(decoded);
                    }
                }

                File targetDir = new File(hotRoot, safeDirName);
                deleteRecursively(targetDir);
                if (!stagingDir.renameTo(targetDir)) {
                    throw new IOException("无法原子切换热更新目录");
                }
                stagingDir = null;

                SharedPreferences hotPrefs = getContext().getSharedPreferences(PREFS_NAME, Activity.MODE_PRIVATE);
                hotPrefs.edit()
                    .putString(KEY_STAGED_VERSION, version)
                    .putString(KEY_STAGED_PATH, targetDir.getAbsolutePath())
                    .apply();

                JSObject ret = new JSObject();
                ret.put("version", version);
                ret.put("minCoreVersion", minCore);
                ret.put("sha256", computedSha);
                ret.put("fileCount", sortedKeys.size());
                ret.put("path", targetDir.getAbsolutePath());
                call.resolve(ret);
            } catch (Exception ex) {
                if (stagingDir != null) {
                    deleteRecursively(stagingDir);
                }
                call.reject(ex.getMessage() != null ? ex.getMessage() : "热更新下载校验失败");
            }
        }, "FinDockHotUpdate").start();
    }

    @PluginMethod
    public void applyHotBundle(PluginCall call) {
        SharedPreferences hotPrefs = getContext().getSharedPreferences(PREFS_NAME, Activity.MODE_PRIVATE);
        String stagedPath = hotPrefs.getString(KEY_STAGED_PATH, null);
        String stagedVersion = hotPrefs.getString(KEY_STAGED_VERSION, null);

        if (stagedPath == null || stagedVersion == null || !new File(stagedPath, "index.html").isFile()) {
            call.reject("没有可应用的热更新包，请重新下载");
            return;
        }

        SharedPreferences capPrefs = getContext().getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE);
        capPrefs.edit().putString(WebView.CAP_SERVER_PATH, stagedPath).commit();

        hotPrefs.edit()
            .putString(KEY_ACTIVE_VERSION, stagedVersion)
            .putString(KEY_ACTIVE_PATH, stagedPath)
            .remove(KEY_STAGED_VERSION)
            .remove(KEY_STAGED_PATH)
            .putInt(KEY_BOOT_ATTEMPTS, 0)
            .commit();

        // Prune obsolete hot bundle directories
        File hotRoot = new File(getContext().getFilesDir(), HOT_ROOT_DIR);
        File[] dirs = hotRoot.listFiles();
        if (dirs != null) {
            for (File d : dirs) {
                if (!d.getAbsolutePath().equals(stagedPath)) {
                    deleteRecursively(d);
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("applied", true);
        ret.put("version", stagedVersion);
        call.resolve(ret);

        final String nextPath = stagedPath;
        getActivity().runOnUiThread(() -> {
            if (bridge != null) {
                bridge.setServerBasePath(nextPath);
            }
        });
    }

    @PluginMethod
    public void rollbackHotBundle(PluginCall call) {
        SharedPreferences capPrefs = getContext().getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE);
        SharedPreferences hotPrefs = getContext().getSharedPreferences(PREFS_NAME, Activity.MODE_PRIVATE);

        capPrefs.edit().remove(WebView.CAP_SERVER_PATH).commit();
        hotPrefs.edit()
            .remove(KEY_ACTIVE_VERSION)
            .remove(KEY_ACTIVE_PATH)
            .remove(KEY_STAGED_VERSION)
            .remove(KEY_STAGED_PATH)
            .putInt(KEY_BOOT_ATTEMPTS, 0)
            .commit();

        deleteRecursively(new File(getContext().getFilesDir(), HOT_ROOT_DIR));

        JSObject ret = new JSObject();
        ret.put("rolledBack", true);
        ret.put("coreVersion", getCoreVersionName());
        call.resolve(ret);

        getActivity().runOnUiThread(() -> {
            if (bridge != null) {
                bridge.setServerAssetPath(Bridge.DEFAULT_WEB_ASSET_DIR);
            }
        });
    }
}

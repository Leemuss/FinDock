package com.findock.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "FinDockBackup")
public class FinDockBackupPlugin extends Plugin {

    private static String sanitizeFilename(String raw) {
        String base = (raw == null || raw.trim().isEmpty()) ? "findock-backup.json" : raw.trim();
        String cleaned = base.replaceAll("[^A-Za-z0-9._-]", "_");
        if (!cleaned.toLowerCase().endsWith(".json")) {
            cleaned = cleaned + ".json";
        }
        return cleaned;
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri, String fallback) {
        Cursor cursor = null;
        try {
            cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null);
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to requested filename
        } finally {
            if (cursor != null) {
                cursor.close();
            }
        }
        return fallback;
    }

    @PluginMethod
    public void saveBackupToDownloads(PluginCall call) {
        String filename = sanitizeFilename(call.getString("filename"));
        String content = call.getString("content");
        if (content == null || content.isEmpty()) {
            call.reject("备份内容为空");
            return;
        }

        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        Context context = getContext();

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = context.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/FinDock");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("系统媒体库未能创建下载目录文件");
                    return;
                }

                try (OutputStream out = resolver.openOutputStream(uri, "w")) {
                    if (out == null) {
                        resolver.delete(uri, null, null);
                        call.reject("无法写入手机下载目录");
                        return;
                    }
                    out.write(bytes);
                    out.flush();
                } catch (Exception writeErr) {
                    resolver.delete(uri, null, null);
                    throw writeErr;
                }

                ContentValues ready = new ContentValues();
                ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, ready, null, null);

                String resolvedName = queryDisplayName(resolver, uri, filename);
                String displayPath = "/storage/emulated/0/Download/FinDock/" + resolvedName;

                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("displayPath", displayPath);
                ret.put("uri", uri.toString());
                ret.put("bytes", bytes.length);
                call.resolve(ret);
                return;
            }

            File baseDir = context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
            if (baseDir == null) {
                baseDir = context.getFilesDir();
            }
            File targetDir = new File(baseDir, "FinDock");
            if (!targetDir.exists() && !targetDir.mkdirs()) {
                call.reject("无法创建本地备份目录");
                return;
            }
            File outFile = new File(targetDir, filename);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
                fos.flush();
            }

            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("displayPath", outFile.getAbsolutePath());
            ret.put("uri", Uri.fromFile(outFile).toString());
            ret.put("bytes", bytes.length);
            call.resolve(ret);
        } catch (Exception err) {
            call.reject("写入备份文件失败: " + err.getMessage(), err);
        }
    }

    @PluginMethod
    public void shareBackupFile(PluginCall call) {
        String filename = sanitizeFilename(call.getString("filename"));
        String content = call.getString("content");
        if (content == null || content.isEmpty()) {
            call.reject("备份内容为空");
            return;
        }

        Context context = getContext();
        try {
            File cacheSub = new File(context.getCacheDir(), "backups");
            if (!cacheSub.exists()) {
                cacheSub.mkdirs();
            }
            File outFile = new File(cacheSub, filename);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(content.getBytes(StandardCharsets.UTF_8));
                fos.flush();
            }

            Uri shareUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                outFile
            );

            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("application/json");
            sendIntent.putExtra(Intent.EXTRA_STREAM, shareUri);
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, filename);
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(sendIntent, "转发或保存 FinDock 备份");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            if (getActivity() != null) {
                getActivity().runOnUiThread(() -> getActivity().startActivity(chooser));
            } else {
                context.startActivity(chooser);
            }

            JSObject ret = new JSObject();
            ret.put("shared", true);
            ret.put("filePath", outFile.getAbsolutePath());
            call.resolve(ret);
        } catch (Exception err) {
            call.reject("拉起系统分享失败: " + err.getMessage(), err);
        }
    }
}

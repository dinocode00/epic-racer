package com.epicracer.tv;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Updates this app from inside itself, so it never needs Downloader again. The fire-tv workflow
 * publishes tv-version.json ({"versionCode": N}) next to tv.apk on every build; if N is newer than
 * this app, the menu offers "Update the app": the new tv.apk is downloaded and handed to Android's
 * installer, which asks once ("Install") and puts it over this one, keeping its settings. That
 * works because every build is signed with the same key (firetv/epic-racer-tv.keystore) and
 * counts its versionCode up.
 */
final class Updater {
    interface Progress {
        void at(int percent);
    }

    private static final Pattern CODE = Pattern.compile("\"versionCode\"\\s*:\\s*(\\d+)");

    private Updater() {}

    private static String base() {
        String b = BuildConfig.HOSTED_URL;
        return b.endsWith("/") ? b : b + "/";
    }

    /** The newest published versionCode, or -1 if it can't be had (offline, not published yet). */
    static int latest() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(base() + "tv-version.json?t=" + System.currentTimeMillis()).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            c.setUseCaches(false);
            if (c.getResponseCode() != 200) return -1;
            byte[] buf = new byte[2048];
            int n, total = 0;
            InputStream in = c.getInputStream();
            while (total < buf.length && (n = in.read(buf, total, buf.length - total)) > 0) total += n;
            Matcher m = CODE.matcher(new String(buf, 0, total, "UTF-8"));
            return m.find() ? Integer.parseInt(m.group(1)) : -1;
        } catch (Exception e) {
            return -1;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Where the download goes: private storage, handed to the installer through ApkProvider. */
    static File file(Activity a) {
        // Before Android 7 the installer can only read a plain file it's allowed to see.
        File dir = Build.VERSION.SDK_INT >= 24 ? a.getCacheDir() : a.getExternalCacheDir();
        return new File(dir == null ? a.getCacheDir() : dir, "update.apk");
    }

    /** Downloads tv.apk. Returns null when done, or what went wrong. */
    static String download(Activity a, Progress progress) {
        File out = file(a);
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(base() + "tv.apk?t=" + System.currentTimeMillis()).openConnection();
            c.setConnectTimeout(10000);
            c.setReadTimeout(20000);
            c.setUseCaches(false);
            if (c.getResponseCode() != 200) return "The download failed (HTTP " + c.getResponseCode() + ").";
            int size = c.getContentLength();
            try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(out)) {
                byte[] buf = new byte[64 * 1024];
                long got = 0;
                int n, last = -1;
                while ((n = in.read(buf)) > 0) {
                    o.write(buf, 0, n);
                    got += n;
                    int pct = size > 0 ? (int) (got * 100 / size) : -1;
                    if (pct != last) progress.at(last = pct);
                }
            }
            // Make sure it is this app, and newer, before asking Android to install it.
            PackageInfo info = a.getPackageManager().getPackageArchiveInfo(out.getPath(), 0);
            if (info == null || !a.getPackageName().equals(info.packageName))
                return "The download wasn't the Epic Racer app.";
            if (!out.setReadable(true, false) && Build.VERSION.SDK_INT < 24)
                return "Couldn't hand the download to the installer.";
            return null;
        } catch (Exception e) {
            return "The download failed: " + e.getMessage();
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Android 8+ asks, once, that this app may install updates. True if it may (or needn't ask). */
    static boolean mayInstall(Activity a) {
        return Build.VERSION.SDK_INT < 26 || a.getPackageManager().canRequestPackageInstalls();
    }

    /** Opens the screen where that's allowed. False if this TV has no such screen. */
    static boolean openInstallPermission(Activity a) {
        if (Build.VERSION.SDK_INT < 26) return false;
        try {
            a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + a.getPackageName())));
            return true;
        } catch (ActivityNotFoundException e) {
            return false;
        }
    }

    /** Hands the download to Android's installer (it shows "Install"). Returns what went wrong, or null. */
    @SuppressWarnings("deprecation")
    static String install(Activity a) {
        File f = file(a);
        Uri uri = Build.VERSION.SDK_INT >= 24 ? ApkProvider.uri(a) : Uri.fromFile(f);
        Intent i = new Intent(Intent.ACTION_INSTALL_PACKAGE)
                .setData(uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                .putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true)
                .putExtra(Intent.EXTRA_INSTALLER_PACKAGE_NAME, a.getPackageName());
        try {
            a.startActivity(i);
            return null;
        } catch (ActivityNotFoundException e) {
            try {
                a.startActivity(new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                return null;
            } catch (ActivityNotFoundException e2) {
                return "This TV has no app installer to hand the update to.";
            }
        }
    }
}

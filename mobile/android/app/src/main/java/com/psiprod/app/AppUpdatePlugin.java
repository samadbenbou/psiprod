package com.psiprod.app;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Installs a new version of this app from inside it (frontend/src/mobile/UpdatePopup.tsx): downloads the file of the
 * GitHub release and hands it to Android, which only accepts it with the same signature as the installed app.
 * Errors: "permission" (not allowed to install), "cancelled", "download", "install".
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String RELEASES = "https://github.com/samadbenbou/psiprod/releases/download/";
    private static final String RESULT = "com.psiprod.app.UPDATE_RESULT";

    private BroadcastReceiver receiver;
    private volatile boolean running = false;

    @PluginMethod
    public void install(PluginCall call) {
        if (!call.getString("url", "").startsWith(RELEASES)) {
            call.reject("download");
        } else if (getContext().getPackageManager().canRequestPackageInstalls()) {
            start(call);
        } else {
            // Once: Android asks the person to let PSIPROD install its updates.
            Uri app = Uri.parse("package:" + getContext().getPackageName());
            startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, app), "allowed");
        }
    }

    @ActivityCallback
    private void allowed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (getContext().getPackageManager().canRequestPackageInstalls()) start(call);
        else call.reject("permission");
    }

    private void start(PluginCall call) {
        if (running) {
            call.reject("install");
            return;
        }
        running = true;
        // Not Capacitor's own thread: the other plugins wait for it.
        new Thread(() -> download(call), "app-update").start();
    }

    private void download(PluginCall call) {
        PackageInstaller installer = getContext().getPackageManager().getPackageInstaller();
        int id = -1;
        String step = "install";
        try {
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(getContext().getPackageName());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                // Android may skip its question when this app also installed the previous version.
                params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            }
            id = installer.createSession(params);
            try (PackageInstaller.Session session = installer.openSession(id)) {
                step = "download";
                copy(call.getString("url"), session);
                step = "install";
                listen(call, id);
                Intent intent = new Intent(RESULT).setPackage(getContext().getPackageName());
                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE; // Android adds the result
                session.commit(PendingIntent.getBroadcast(getContext(), id, intent, flags).getIntentSender());
            }
        } catch (Exception e) {
            if (id != -1) {
                try {
                    installer.abandonSession(id);
                } catch (RuntimeException ignored) {}
            }
            finish();
            call.reject(step, e);
        }
    }

    private void copy(String url, PackageInstaller.Session session) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(20_000);
        connection.setReadTimeout(30_000);
        try {
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) throw new IOException("HTTP " + connection.getResponseCode());
            long size = connection.getContentLengthLong();
            long done = 0;
            int shown = -1;
            try (InputStream in = connection.getInputStream(); OutputStream out = session.openWrite("app", 0, size)) {
                byte[] buffer = new byte[64 * 1024];
                for (int n; (n = in.read(buffer)) != -1; ) {
                    out.write(buffer, 0, n);
                    done += n;
                    int percent = size > 0 ? (int) ((done * 100) / size) : 0;
                    if (percent != shown) {
                        shown = percent;
                        notifyListeners("progress", new JSObject().put("percent", percent));
                    }
                }
                session.fsync(out);
            }
            if (size > 0 && done != size) throw new IOException("incomplete");
        } finally {
            connection.disconnect();
        }
    }

    /** Android's answers: first its own confirmation screen, then the result. A success closes the app. */
    private synchronized void listen(PluginCall call, int id) {
        receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, id) != id) return;
                int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
                if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    Intent confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent.class);
                    if (confirm != null) getActivity().startActivity(confirm);
                    return;
                }
                finish();
                if (status == PackageInstaller.STATUS_SUCCESS) call.resolve();
                else call.reject(status == PackageInstaller.STATUS_FAILURE_ABORTED ? "cancelled" : "install");
            }
        };
        ContextCompat.registerReceiver(getContext(), receiver, new IntentFilter(RESULT), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    private synchronized void finish() {
        running = false;
        if (receiver == null) return;
        getContext().unregisterReceiver(receiver);
        receiver = null;
    }

    @Override
    protected void handleOnDestroy() {
        finish();
    }
}

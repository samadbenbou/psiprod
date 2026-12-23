package com.psiprod.app;

import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdatePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** Before the first page opens: lets psiprod.com sign in with the face or fingerprint (passkeys). */
    @Override
    protected void load() {
        WebView view = findViewById(com.getcapacitor.android.R.id.webview);
        if (view != null && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)) {
            WebSettings settings = view.getSettings();
            WebSettingsCompat.setWebAuthenticationSupport(settings, WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP);
            // Read by frontend/src/admin/webauthn.ts: older versions of the app cannot do it.
            if (WebSettingsCompat.getWebAuthenticationSupport(settings) == WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP) {
                settings.setUserAgentString(settings.getUserAgentString() + " PSIPROD-Passkeys");
            }
        }
        super.load();
    }
}

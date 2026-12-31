package br.com.mobiletext.app;

import android.graphics.Color;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private OnBackPressedCallback backCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().addJavascriptInterface(new SystemUiBridge(), "MobileTextAndroid");
        }

        backCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = (bridge != null) ? bridge.getWebView() : null;
                if (webView == null) {
                    performDefaultBack();
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){ return typeof window.__mobileTextHandleBack === 'function' ? !!window.__mobileTextHandleBack() : false; })()",
                    value -> {
                        if (!"true".equals(value)) {
                            performDefaultBack();
                        }
                    }
                );
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backCallback);
    }

    private void performDefaultBack() {
        runOnUiThread(() -> {
            if (backCallback != null) {
                backCallback.setEnabled(false);
            }
            getOnBackPressedDispatcher().onBackPressed();
            if (backCallback != null) {
                backCallback.setEnabled(true);
            }
        });
    }

    private class SystemUiBridge {
        @JavascriptInterface
        public void setSystemBarsTheme(boolean isDark) {
            runOnUiThread(() -> {
                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!isDark);
                    controller.setAppearanceLightNavigationBars(!isDark);
                }
                getWindow().setStatusBarColor(
                    isDark ? Color.parseColor("#141614") : Color.parseColor("#FFFFFF")
                );
                getWindow().setNavigationBarColor(
                    isDark ? Color.parseColor("#141614") : Color.parseColor("#F4F5F2")
                );
            });
        }
    }
}

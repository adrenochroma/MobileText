package br.com.mobiletext.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.ActionMode;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private OnBackPressedCallback backCallback;
    private View rootContentView;
    private boolean lastKeyboardVisible = false;
    private ActionMode activeActionMode = null;
    private volatile boolean overlayOpen = false;
    private byte[] pendingSaveBytes = null;
    private String pendingSaveCallbackId = null;
    private ActivityResultLauncher<Intent> createDocumentLauncher;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Launcher nativo (Storage Access Framework) para escolher pasta e salvar PDF/DOCX sem precisar de permissão legada
        createDocumentLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                byte[] bytes = pendingSaveBytes;
                String cbId = pendingSaveCallbackId;
                pendingSaveBytes = null;
                pendingSaveCallbackId = null;

                if (result.getResultCode() == Activity.RESULT_OK
                        && result.getData() != null
                        && result.getData().getData() != null
                        && bytes != null) {
                    Uri targetUri = result.getData().getData();
                    new Thread(() -> {
                        try (OutputStream os = getContentResolver().openOutputStream(targetUri)) {
                            if (os == null) {
                                throw new Exception("Não foi possível abrir o local escolhido.");
                            }
                            os.write(bytes);
                            os.flush();
                            notifyExportResult(cbId, true, "Arquivo salvo com sucesso!");
                        } catch (Exception e) {
                            notifyExportResult(cbId, false, "Erro ao salvar arquivo: " + e.getMessage());
                        }
                    }).start();
                } else {
                    notifyExportResult(cbId, false, "cancelled");
                }
            }
        );

        // Edge-to-edge consistente no Android 10–17 com redimensionamento real ao abrir o teclado (IME)
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        rootContentView = findViewById(android.R.id.content);

        if (rootContentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(rootContentView, (view, windowInsets) -> {
                Insets sysBars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());

                int bottomPadding = Math.max(sysBars.bottom, ime.bottom);
                view.setPadding(sysBars.left, sysBars.top, sysBars.right, bottomPadding);

                boolean keyboardVisible = ime.bottom > 0;
                if (keyboardVisible != lastKeyboardVisible) {
                    lastKeyboardVisible = keyboardVisible;
                    notifyKeyboardState(keyboardVisible, ime.bottom);
                }

                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(rootContentView);
        }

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

    @Override
    public void onActionModeStarted(ActionMode mode) {
        super.onActionModeStarted(mode);
        activeActionMode = mode;
        // Impede que o menu flutuante nativo (Traduzir/Recortar/Copiar) apareça por cima de menus/modais do app
        if (overlayOpen && mode != null) {
            mode.finish();
            activeActionMode = null;
        }
    }

    @Override
    public void onActionModeFinished(ActionMode mode) {
        super.onActionModeFinished(mode);
        if (activeActionMode == mode) {
            activeActionMode = null;
        }
    }

    private void finishActiveActionModeOnUi() {
        runOnUiThread(() -> {
            if (activeActionMode != null) {
                try {
                    activeActionMode.finish();
                } catch (Exception ignored) {
                }
                activeActionMode = null;
            }
        });
    }

    private void notifyKeyboardState(boolean visible, int heightPx) {
        WebView webView = (bridge != null) ? bridge.getWebView() : null;
        if (webView == null) return;
        String js = "(function(){" +
            "document.documentElement.classList.toggle('keyboard-open'," + visible + ");" +
            "window.scrollTo(0,0);" +
            "if(typeof window.__mobileTextKeyboardChange==='function'){window.__mobileTextKeyboardChange(" + visible + "," + heightPx + ");}" +
            "})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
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

    private void notifyExportResult(String callbackId, boolean ok, String message) {
        if (callbackId == null || callbackId.isEmpty()) return;
        WebView webView = (bridge != null) ? bridge.getWebView() : null;
        if (webView == null) return;
        String js = "(function(){if(typeof window.__mobileTextExportResult==='function'){" +
            "window.__mobileTextExportResult(" + JSONObject.quote(callbackId) + "," + ok + "," + JSONObject.quote(message != null ? message : "") + ");" +
            "}})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private String sanitizeExportFileName(String rawName, String mimeType) {
        String cleaned = (rawName == null ? "" : rawName)
            .replaceAll("[\\\\/:*?\"<>|\\r\\n]", "_")
            .trim();
        if (cleaned.isEmpty()) {
            cleaned = (mimeType != null && mimeType.contains("wordprocessingml"))
                ? "documento-abnt.docx"
                : "documento-abnt.pdf";
        }
        return cleaned;
    }

    private class SystemUiBridge {
        @JavascriptInterface
        public boolean isNativeExportAvailable() {
            return true;
        }

        @JavascriptInterface
        public void saveFile(String base64Data, String fileName, String mimeType, String callbackId) {
            new Thread(() -> {
                try {
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                    String safeName = sanitizeExportFileName(fileName, mimeType);
                    String safeMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "application/octet-stream";

                    runOnUiThread(() -> {
                        try {
                            pendingSaveBytes = bytes;
                            pendingSaveCallbackId = callbackId;
                            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                            intent.addCategory(Intent.CATEGORY_OPENABLE);
                            intent.setType(safeMime);
                            intent.putExtra(Intent.EXTRA_TITLE, safeName);
                            createDocumentLauncher.launch(intent);
                        } catch (Exception e) {
                            pendingSaveBytes = null;
                            pendingSaveCallbackId = null;
                            notifyExportResult(callbackId, false, "Não foi possível abrir o seletor de pastas: " + e.getMessage());
                        }
                    });
                } catch (Exception e) {
                    notifyExportResult(callbackId, false, "Erro ao preparar arquivo: " + e.getMessage());
                }
            }).start();
        }

        @JavascriptInterface
        public void shareFile(String base64Data, String fileName, String mimeType, String callbackId) {
            new Thread(() -> {
                try {
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                    String safeName = sanitizeExportFileName(fileName, mimeType);
                    String safeMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "application/octet-stream";

                    File exportDir = new File(getCacheDir(), "exports");
                    if (!exportDir.exists()) {
                        exportDir.mkdirs();
                    }

                    // Limpa arquivos temporários antigos de exportação (> 24h)
                    long cutoff = System.currentTimeMillis() - 86400000L;
                    File[] existing = exportDir.listFiles();
                    if (existing != null) {
                        for (File f : existing) {
                            if (f.lastModified() < cutoff) {
                                //noinspection ResultOfMethodCallIgnored
                                f.delete();
                            }
                        }
                    }

                    File outFile = new File(exportDir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }

                    Uri contentUri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        outFile
                    );

                    runOnUiThread(() -> {
                        try {
                            Intent shareIntent = new Intent(Intent.ACTION_SEND);
                            shareIntent.setType(safeMime);
                            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                            shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
                            shareIntent.setClipData(ClipData.newRawUri(safeName, contentUri));
                            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                            Intent chooser = Intent.createChooser(shareIntent, "Compartilhar documento");
                            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(chooser);
                            notifyExportResult(callbackId, true, "Pronto para compartilhar!");
                        } catch (Exception e) {
                            notifyExportResult(callbackId, false, "Não foi possível abrir o compartilhamento: " + e.getMessage());
                        }
                    });
                } catch (Exception e) {
                    notifyExportResult(callbackId, false, "Erro ao preparar compartilhamento: " + e.getMessage());
                }
            }).start();
        }

        @JavascriptInterface
        public void setSystemBarsTheme(boolean isDark) {
            runOnUiThread(() -> {
                int barColor = isDark ? Color.parseColor("#1B1E1B") : Color.parseColor("#FFFFFF");
                int navColor = isDark ? Color.parseColor("#141614") : Color.parseColor("#F4F5F2");

                if (rootContentView != null) {
                    rootContentView.setBackgroundColor(barColor);
                }
                getWindow().getDecorView().setBackgroundColor(barColor);

                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!isDark);
                    controller.setAppearanceLightNavigationBars(!isDark);
                }
                getWindow().setStatusBarColor(barColor);
                getWindow().setNavigationBarColor(navColor);
            });
        }

        @JavascriptInterface
        public void setOverlayOpen(boolean open) {
            overlayOpen = open;
            if (open) {
                finishActiveActionModeOnUi();
            }
        }

        @JavascriptInterface
        public void dismissSelectionOverlay() {
            finishActiveActionModeOnUi();
        }
    }
}

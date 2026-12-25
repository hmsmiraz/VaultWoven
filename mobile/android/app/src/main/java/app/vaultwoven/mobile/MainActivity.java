package app.vaultwoven.mobile;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.lang.ref.WeakReference;

public class MainActivity extends BridgeActivity {
    static WeakReference<WebView> current = new WeakReference<>(null);

    @Override public void onCreate(Bundle state) {
        registerPlugin(GalleryBackup.class);
        super.onCreate(state);
        WebView view = bridge.getWebView();
        current = new WeakReference<>(view);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                // The web UI cancels this event when it consumes Back.
                view.evaluateJavascript(
                    "window.dispatchEvent(new Event('vaultwoven:back', {cancelable:true}))",
                    unhandled -> {
                        if ("true".equals(unhandled) && !isFinishing() && !isDestroyed()) {
                            moveTaskToBack(true);
                        }
                    });
            }
        });
    }

    @Override public void onDestroy() {
        if (current.get() == bridge.getWebView()) current.clear();
        super.onDestroy();
    }
}

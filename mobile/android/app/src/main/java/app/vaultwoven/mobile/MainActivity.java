package app.vaultwoven.mobile;

import android.os.Bundle;
import android.webkit.WebView;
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
    }

    @Override public void onDestroy() {
        if (current.get() == bridge.getWebView()) current.clear();
        super.onDestroy();
    }
}

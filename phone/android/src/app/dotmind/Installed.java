package app.dotmind;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

/** Hears from Android how an update is going. Only Android itself can reach it. */
public final class Installed extends BroadcastReceiver {
    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context c, Intent got) {
        MainActivity now = MainActivity.now;
        int how = got.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (now == null) { if (how == PackageInstaller.STATUS_PENDING_USER_ACTION) MainActivity.question = got.getParcelableExtra(Intent.EXTRA_INTENT); return; }
        if (how == PackageInstaller.STATUS_PENDING_USER_ACTION) now.confirm(got.getParcelableExtra(Intent.EXTRA_INTENT));
        else if (how == PackageInstaller.STATUS_FAILURE_ABORTED) now.fresh("stopped", "");
        else if (how == PackageInstaller.STATUS_FAILURE_STORAGE) now.fresh("failed", "There is not enough room on this phone for the new version.");
        else if (how != PackageInstaller.STATUS_SUCCESS) now.fresh("failed", "Android did not install the new version. You can try again.");
    }
}

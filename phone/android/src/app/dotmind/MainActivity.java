package app.dotmind;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** The window. Everything in it is a page inside the app, and this gives that page what only the phone can do. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK = 1, WRITE = 2;
    /** The second copies of the record, the newest first. */
    private static final String[] COPIES = {"record.gz", "record.old.gz"};

    private final ExecutorService work = Executors.newCachedThreadPool();
    /** The copy of the record is written one after another, never two at once. */
    private final ExecutorService disk = Executors.newSingleThreadExecutor();
    private FrameLayout root;
    private WebView web;
    private Wifi wifi;
    private Door door;
    private Keys keys;
    private final Ask ask = new Ask();
    private ValueCallback<Uri[]> picking;
    /** A file that waits for somebody to say where it goes, and the question it answers. */
    private byte[] writing;
    private int asked;
    /** The window that is there, for word about an update. */
    static MainActivity now;
    /** Android's question about an update that came while nobody was looking. */
    static Intent question;
    /** Whether the window can be seen, and whether its page has to be opened again once it can. */
    private boolean seen, shut;
    /** How often the page ended lately, and when it last did. */
    private int ended;
    private long endedAt;
    /** What went missing because Android ended the app in between. */
    private String missed = "";
    /** Said when the page can't say anything any more. The page gives it in the person's own language. */
    private volatile String tired = "This phone ran out of memory. Your notes are safe. Tap to open them again.";
    /** What other apps handed over and the page has not seen yet, and where the files in it are. */
    private JSONArray handed = new JSONArray();
    private final List<Uri> shared = new CopyOnWriteArrayList<>();

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        now = this;
        wifi = new Wifi(this);
        door = new Door(wifi, this::tell);
        keys = new Keys(this);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        setContentView(root);
        // The page ends where the bars of the phone and the keyboard begin.
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, all) -> {
                android.graphics.Insets i = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        // Coming back from the list of open apps brings the old question along, and it was answered then.
        if (saved == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) take(getIntent());
        open();
    }

    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); take(i); }

    // ---- shared by other apps ----

    @SuppressWarnings("deprecation")
    private void take(Intent i) {
        if (i == null || !(Intent.ACTION_SEND.equals(i.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(i.getAction()))) return;
        work.execute(() -> {
            try {
                CharSequence title = i.getCharSequenceExtra(Intent.EXTRA_SUBJECT), text = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
                List<Uri> all = new ArrayList<>();
                if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) { List<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (l != null) all.addAll(l); }
                else { Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) all.add(u); }
                JSONArray files = new JSONArray();
                // Another app may not hand over a file of this one.
                for (Uri u : all) if (u != null && "content".equals(u.getScheme())) files.put(about(u));
                JSONObject one = new JSONObject().put("title", title == null ? "" : title.toString()).put("text", text == null ? "" : text.toString()).put("files", files);
                synchronized (shared) { handed.put(one); }
                run("window.dotmindPhone && dotmindPhone.came()");
            } catch (JSONException | RuntimeException e) { /* there is nothing in it that can be read */ }
        });
    }

    private JSONObject about(Uri u) throws JSONException {
        String name = u.getLastPathSegment();
        long size = 0;
        try (Cursor c = getContentResolver().query(u, new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null)) {
            if (c != null && c.moveToFirst()) { if (!c.isNull(0)) name = c.getString(0); if (!c.isNull(1)) size = c.getLong(1); }
        } catch (RuntimeException e) { /* it has no name then */ }
        synchronized (shared) { shared.add(u); return new JSONObject().put("at", "/shared/" + (shared.size() - 1)).put("name", name == null ? "" : name).put("size", size); }
    }

    private void open() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Droid(), "Droid");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Files_());
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    protected void onStart() {
        super.onStart();
        seen = true;
        door.awake(true);
        if (shut) { shut = false; root.removeAllViews(); open(); }
        if (question != null) { Intent q = question; question = null; confirm(q); }
    }

    @Override
    protected void onStop() { super.onStop(); seen = false; door.awake(false); }

    /** The page ended three times in a few minutes. Better to say so than to try for ever. */
    private void tired() {
        android.widget.Button b = new android.widget.Button(this);
        b.setText(tired);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setTextSize(17);
        b.setBackgroundColor(Color.BLACK);
        int side = Math.round(28 * getResources().getDisplayMetrics().density);
        b.setPadding(side, side, side, side);
        b.setOnClickListener(v -> { root.removeAllViews(); ended = 0; shut = false; open(); });
        root.addView(b, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    @Override
    protected void onDestroy() {
        if (now == this) now = null;
        door.shut();
        root.removeAllViews();
        if (!shut) web.destroy();
        // A copy that is being written is finished first.
        disk.shutdown();
        work.shutdownNow();
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { back(); }

    /** The page closes what is open. With nothing left to close, the app steps aside. */
    private void back() {
        if (shut) { moveTaskToBack(true); return; }
        web.evaluateJavascript("window.dotmindPhone ? dotmindPhone.goBack() : false", did -> { if (!"true".equals(did)) moveTaskToBack(true); });
    }

    // ---- talking to the page ----

    private void run(String js) { root.post(() -> { if (!shut) web.evaluateJavascript(js, null); }); }
    private void answer(int id, boolean ok, String value) { run("dotmindPhone.answer(" + id + "," + ok + "," + JSONObject.quote(value) + ")"); }
    /** `what` is an object that is written out already. */
    private void tell(String what) { run("window.dotmindPhone && dotmindPhone.tell(" + what + ")"); }

    private interface Job { String run() throws Exception; }
    private void later(ExecutorService on, int id, Job job) {
        on.execute(() -> {
            try { answer(id, true, job.run()); } catch (Exception | OutOfMemoryError e) { answer(id, false, e.getMessage() == null ? "That did not work." : e.getMessage()); }
        });
    }

    /** What the page can ask of the phone. */
    private final class Droid {
        @JavascriptInterface
        public String about() {
            String name = Settings.Global.getString(getContentResolver(), "device_name");
            if (name == null || name.trim().isEmpty()) name = Build.MODEL;
            try { return new JSONObject().put("name", name.trim()).put("version", getPackageManager().getPackageInfo(getPackageName(), 0).versionName).put("parts", true).toString(); } catch (org.json.JSONException | PackageManager.NameNotFoundException e) { return "{\"name\":\"Phone\"}"; }
        }

        @JavascriptInterface
        public void tint(String color, boolean dark) {
            root.post(() -> {
                int c;
                try { c = Color.parseColor(color); } catch (IllegalArgumentException e) { return; }
                root.setBackgroundColor(c);
                if (!shut) web.setBackgroundColor(c);
                bars(c, dark);
            });
        }

        @JavascriptInterface
        public void post(int id, String url, String body, int wait) {
            later(work, id, () -> wifi.post(url, Base64.decode(body, Base64.DEFAULT), wait));
        }

        @JavascriptInterface
        public void find(int id, String text) { later(work, id, () -> wifi.find(text)); }

        /** Where the second copies lie, the newest first. The page reads them from there, so nobody has to hold one whole. */
        @JavascriptInterface
        public void load(int id) {
            later(disk, id, () -> {
                StringBuilder all = new StringBuilder();
                for (String name : COPIES) if (new File(getFilesDir(), name).exists()) all.append(all.length() == 0 ? "" : " ").append("/kept/").append(name);
                return all.toString();
            });
        }

        /** The second copy in pieces. The last piece makes it count. The one of an earlier day stays beside it, unless words were erased since. */
        @JavascriptInterface
        public void part(int id, String body, boolean first, boolean last, boolean alone) {
            later(disk, id, () -> {
                File f = new File(getFilesDir(), COPIES[0]), old = new File(getFilesDir(), COPIES[1]), next = new File(getFilesDir(), "record.new");
                try (FileOutputStream out = new FileOutputStream(next, !first)) {
                    out.write(Base64.decode(body, Base64.DEFAULT));
                    if (last) out.getFD().sync();
                }
                if (!last) return "";
                boolean keep = !alone && f.exists() && (!old.exists() || f.lastModified() - old.lastModified() > 86_400_000L);
                if (keep) Files.copy(f.toPath(), old.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.COPY_ATTRIBUTES);
                if (!next.renameTo(f)) throw new IOException("The copy could not be kept.");
                if (alone && old.exists() && !old.delete()) throw new IOException("The older copy could not be taken away.");
                return "";
            });
        }

        /** The page can put a key in, use it and forget it. It can't read one. */
        @JavascriptInterface
        public String keys() { return keys.list(); }
        @JavascriptInterface
        public void keep(int id, String service, String key) { later(work, id, () -> keys.keep(service, key)); }
        @JavascriptInterface
        public void drop(int id, String service) { later(work, id, () -> { keys.drop(service); return ""; }); }

        /** Asks a service. With `key` a new one is tried, before it is kept. */
        @JavascriptInterface
        public void ask(int id, int flow, String service, String path, String body, String key) {
            later(work, id, () -> {
                String with = key.isEmpty() ? keys.of(service) : key;
                if (with == null) throw new IOException("unsent");
                ask.ask(flow, service, path, body, with, new Ask.Told() {
                    @Override
                    public void begun(int status, int wait) { tell("{\"flow\":" + flow + ",\"status\":" + status + ",\"wait\":" + wait + "}"); }
                    @Override
                    public void text(String part) { tell("{\"flow\":" + flow + ",\"text\":" + JSONObject.quote(part) + "}"); }
                });
                return "";
            });
        }
        @JavascriptInterface
        public void halt(int flow) { work.execute(() -> ask.halt(flow)); }

        /** The screen stays on while something long goes on, such as the first sync. */
        @JavascriptInterface
        public void stay(boolean on) {
            int f = android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
            root.post(() -> { if (on) getWindow().addFlags(f); else getWindow().clearFlags(f); });
        }

        /** One sentence about what went missing, once. */
        @JavascriptInterface
        public String missed() { String m = missed; missed = ""; return m; }
        @JavascriptInterface
        public void tired(String text) { tired = text; }

        /** What other apps handed over, once. */
        @JavascriptInterface
        public String handed() { synchronized (shared) { String all = handed.toString(); handed = new JSONArray(); return all; } }

        /** The phone's own window for saving, which has Drive in it when that is installed. */
        @JavascriptInterface
        public void write(int id, String name, String body) {
            byte[] b = Base64.decode(body, Base64.DEFAULT);
            root.post(() -> {
                if (writing != null) answer(asked, true, "");
                writing = b;
                asked = id;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(name.endsWith(".png") ? "image/png" : "application/octet-stream").putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(i, WRITE); } catch (android.content.ActivityNotFoundException e) { writing = null; answer(id, false, "This phone has no app for saving files."); }
            });
        }

        @JavascriptInterface
        public void listen(int id) { later(work, id, () -> door.open()); }

        @JavascriptInterface
        public void unlisten() { work.execute(door::shut); }

        @JavascriptInterface
        public void reply(int knock, int status, String body) { door.reply(knock, status, Base64.decode(body, Base64.DEFAULT)); }

        @JavascriptInterface
        public void say(int heard, String text) { door.say(heard, text); }

        @JavascriptInterface
        public void look() {
            work.execute(() -> {
                try { fresh("list", Fresh.list(Fresh.PLACE)); } catch (IOException | RuntimeException e) { fresh("nolist", ""); }
            });
        }

        @JavascriptInterface
        public void renew(int size, String sha512) {
            work.execute(() -> {
                try { install(size, sha512); } catch (IOException | RuntimeException e) { fresh("failed", e instanceof java.net.UnknownHostException || e instanceof java.net.SocketException || e instanceof java.net.SocketTimeoutException ? "The download stopped. Check your internet and try again." : e.getMessage() == null ? "The new version did not install." : e.getMessage()); }
            });
        }
    }

    // ---- new versions ----

    void fresh(String what, String value) { run("window.dotmindPhone && dotmindPhone.fresh(" + JSONObject.quote(what) + "," + JSONObject.quote(value) + ")"); }

    /** Hands the new version to Android, which asks the person first and only takes it when it is signed with the same key. */
    private void install(int size, String sha512) throws IOException {
        File f = new File(getCacheDir(), "update.apk");
        try {
            Fresh.bring(Fresh.PLACE, f, size, sha512, p -> fresh("part", String.valueOf(p / 100.0)));
            PackageInfo in = getPackageManager().getPackageArchiveInfo(f.getPath(), 0);
            if (in == null || !getPackageName().equals(in.packageName)) throw new IOException("The new version is not the file it should be, so it was not installed.");
            PackageInstaller to = getPackageManager().getPackageInstaller();
            // What an earlier try left behind.
            for (PackageInstaller.SessionInfo old : to.getMySessions()) try { to.abandonSession(old.getSessionId()); } catch (SecurityException e) { /* already gone */ }
            PackageInstaller.SessionParams how = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            how.setAppPackageName(getPackageName());
            how.setSize(size);
            int id = to.createSession(how);
            try (PackageInstaller.Session s = to.openSession(id)) {
                try (OutputStream out = s.openWrite("Mindspeck.apk", 0, size)) { Files.copy(f.toPath(), out); s.fsync(out); }
                // Android fills in the answer, so this one may be changed. It names its receiver, so it can go nowhere else.
                PendingIntent then = PendingIntent.getBroadcast(this, id, new Intent(this, Installed.class), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
                fresh("ready", "");
                s.commit(then.getIntentSender());
            } catch (IOException | RuntimeException e) { try { to.abandonSession(id); } catch (SecurityException gone) { /* already gone */ } throw e; }
        } finally { f.delete(); }
    }

    /** Android's own question whether the new version may be installed. */
    void confirm(Intent ask) {
        root.post(() -> {
            // Out of sight Android shows nothing, so it waits until somebody looks.
            if (!seen) { question = ask; return; }
            try { if (ask != null) startActivity(ask); } catch (android.content.ActivityNotFoundException | SecurityException e) { fresh("failed", "This phone does not let Mindspeck install the new version."); }
        });
    }

    @SuppressWarnings("deprecation")
    private void bars(int color, boolean dark) {
        if (Build.VERSION.SDK_INT < 35) { getWindow().setStatusBarColor(color); getWindow().setNavigationBarColor(color); }
        if (Build.VERSION.SDK_INT >= 30) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) c.setSystemBarsAppearance(dark ? 0 : light, light);
        } else getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }

    // ---- the page's own files ----

    private final class Pages extends WebViewClient {
        /** Everything comes out of the app itself. Any other address gets nothing. */
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest ask) {
            Uri u = ask.getUrl();
            String path = u.getPath() == null ? "" : u.getPath();
            if (!"https".equals(u.getScheme()) || !HOST.equals(u.getHost()) || path.contains("..")) return none();
            if (path.startsWith("/knock/")) {
                byte[] body = door.body(path.substring(7));
                return body == null ? none() : page("application/octet-stream", new ByteArrayInputStream(body));
            }
            if (path.startsWith("/shared/")) {
                try {
                    InputStream in = getContentResolver().openInputStream(shared.get(Integer.parseInt(path.substring(8))));
                    return in == null ? none() : page("application/octet-stream", in);
                } catch (IOException | RuntimeException e) { return none(); }
            }
            if (path.startsWith("/kept/")) for (String name : COPIES) if (path.equals("/kept/" + name)) {
                try { return page("application/octet-stream", new java.io.FileInputStream(new File(getFilesDir(), name))); } catch (IOException e) { return none(); }
            }
            try { return page(kind(path), getAssets().open("www" + ("/".equals(path) ? "/index.html" : path))); } catch (IOException e) { return none(); }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest ask) {
            Uri u = ask.getUrl();
            if (HOST.equals(u.getHost())) return false;
            if (ask.hasGesture() && "https".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (android.content.ActivityNotFoundException e) { /* no browser */ }
            return true;
        }

        /** The phone may stop the page when it runs out of memory. It starts again with everything still there, but not out of sight, which is when Android wanted the room. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail why) {
            door.shut();
            root.removeAllViews();
            view.destroy();
            shut = true;
            getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if (picking != null) { picking.onReceiveValue(null); picking = null; }
            long at = android.os.SystemClock.elapsedRealtime();
            ended = at - endedAt < 180_000 ? ended + 1 : 1;
            endedAt = at;
            if (ended >= 3) { shut = true; tired(); } else if (seen) { shut = false; open(); }
            return true;
        }

        private WebResourceResponse page(String kind, InputStream body) {
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-store");
            h.put("X-Content-Type-Options", "nosniff");
            return new WebResourceResponse(kind, kind.startsWith("text/") ? "utf-8" : null, 200, "OK", h, body);
        }
        private WebResourceResponse none() { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
        private String kind(String path) {
            switch (path.substring(path.lastIndexOf('.') + 1)) {
                case "js": return "text/javascript";
                case "css": return "text/css";
                case "wasm": return "application/wasm";
                case "svg": return "image/svg+xml";
                case "png": return "image/png";
                case "woff2": return "font/woff2";
                case "json": return "application/json";
                default: return "text/html";
            }
        }
    }

    // ---- choosing files ----

    private final class Files_ extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> done, FileChooserParams how) {
            if (picking != null) picking.onReceiveValue(null);
            picking = done;
            Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, how.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try { startActivityForResult(i, PICK); } catch (android.content.ActivityNotFoundException e) { picking = null; return false; }
            return true;
        }
    }

    private void put(Uri to) {
        byte[] b = writing;
        writing = null;
        if (b == null) {
            // Mindspeck was closed meanwhile, so there is nothing to put into the empty file.
            if (to != null) missed = "The file was not saved, because the phone closed Mindspeck in between. Please save it again.";
            if (to != null) try { DocumentsContract.deleteDocument(getContentResolver(), to); } catch (Exception e) { /* it stays, empty */ }
            return;
        }
        int id = asked;
        if (to == null) { answer(id, true, ""); return; }
        later(work, id, () -> {
            try (OutputStream out = getContentResolver().openOutputStream(to, "wt")) {
                if (out == null) throw new IOException("Nothing can be saved there.");
                out.write(b);
            }
            // Some places leave the end of an older, longer file behind, and then it can't be opened.
            try (android.os.ParcelFileDescriptor d = getContentResolver().openFileDescriptor(to, "r")) {
                if (d != null && d.getStatSize() > b.length) throw new IOException("An older file is still in there. Save it under another name.");
            } catch (java.io.FileNotFoundException | SecurityException e) { /* it can't be read back here */ }
            return "saved";
        });
    }

    @Override
    protected void onActivityResult(int what, int how, Intent got) {
        if (what == WRITE) { put(how == RESULT_OK && got != null ? got.getData() : null); return; }
        if (what == PICK && picking == null && how == RESULT_OK) { missed = "That file didn't come in, because the phone closed Mindspeck in between. Please choose it again."; return; }
        if (what != PICK || picking == null) { super.onActivityResult(what, how, got); return; }
        Uri[] all = null;
        if (how == RESULT_OK && got != null) {
            if (got.getClipData() != null) {
                all = new Uri[got.getClipData().getItemCount()];
                for (int i = 0; i < all.length; i++) all[i] = got.getClipData().getItemAt(i).getUri();
            } else if (got.getData() != null) all = new Uri[] {got.getData()};
        }
        // Another app may not hand over a file of this one.
        if (all != null) for (Uri u : all) if (!"content".equals(u.getScheme())) { all = null; break; }
        picking.onReceiveValue(all);
        picking = null;
    }
}

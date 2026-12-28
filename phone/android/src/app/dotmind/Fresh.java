package app.dotmind;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** Fetches new versions. It only ever asks this one place, and sends nothing about the phone or the notes. */
final class Fresh {
    static final String PLACE = "https://github.com/goonsn/mindspeck/releases/latest/download/";
    private static final int LIST = 20_000;

    interface Told { void part(int percent); }

    private Fresh() {}

    /** What the newest version says about itself. */
    static String list(String place) throws IOException {
        HttpURLConnection c = ask(place + "phone.json");
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[4096];
            for (int n; (n = in.read(b)) > 0; ) {
                out.write(b, 0, n);
                if (out.size() > LIST) throw new IOException("The update list is too long.");
            }
            return out.toString("UTF-8");
        } finally { c.disconnect(); }
    }

    /** Brings the new version over. It is only kept when it is exactly the file that was announced. */
    static void bring(String place, File to, long size, String sha512, Told told) throws IOException {
        MessageDigest sum;
        try { sum = MessageDigest.getInstance("SHA-512"); } catch (NoSuchAlgorithmException e) { throw new IOException(e); }
        boolean good = false;
        HttpURLConnection c = ask(place + "Mindspeck.apk");
        try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(to)) {
            byte[] b = new byte[65536];
            long got = 0;
            int last = -1;
            for (int n; (n = in.read(b)) > 0; ) {
                got += n;
                if (got > size) break;
                sum.update(b, 0, n);
                out.write(b, 0, n);
                int p = (int) (got * 100 / size);
                if (p != last) told.part(last = p);
            }
            StringBuilder hex = new StringBuilder();
            for (byte x : sum.digest()) hex.append(String.format("%02x", x));
            if (got != size || !hex.toString().equals(sha512)) throw new IOException("The new version is not the file it should be, so it was not installed.");
            good = true;
        } finally {
            c.disconnect();
            if (!good) to.delete();
        }
    }

    private static HttpURLConnection ask(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15_000);
        c.setReadTimeout(30_000);
        c.setUseCaches(false);
        c.setRequestProperty("User-Agent", "Mindspeck");
        // Java never follows a redirect from https to http, but the last address is looked at all the same.
        int is = c.getResponseCode();
        if (is != 200 || !"https".equals(c.getURL().getProtocol())) { c.disconnect(); throw new IOException("The new version could not be downloaded."); }
        return c;
    }
}

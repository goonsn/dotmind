package app.dotmind;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.Reader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Asks one of the four services with a key. There is no way to send one anywhere else. */
final class Ask {
    interface Told { void begun(int status, int wait); void text(String part); }

    /** The address of each service, and the few paths that are ever asked for there. */
    private static final Map<String, String[]> PLACES = Map.of(
        "claude", new String[] {"https://api.anthropic.com", "/v1/models?limit=1000", "/v1/messages"},
        "chatgpt", new String[] {"https://api.openai.com", "/v1/models", "/v1/responses"},
        "gemini", new String[] {"https://generativelanguage.googleapis.com", "/v1beta/models?pageSize=1000", "/v1beta/interactions"},
        "openrouter", new String[] {"https://openrouter.ai", "/api/v1/key", "/api/v1/models", "/api/v1/responses"});
    private final Map<Integer, HttpURLConnection> open = new ConcurrentHashMap<>();

    static boolean known(String service) { return PLACES.containsKey(service); }

    /** Says "unsent" when nothing ever got to the service, so nobody counts money for it. */
    void ask(int flow, String service, String path, String body, String key, Told told) throws IOException {
        String[] place = PLACES.get(service);
        boolean fits = false;
        if (place != null) for (int i = 1; i < place.length; i++) fits |= place[i].equals(path);
        if (!fits || !key.matches("[\\x21-\\x7e]{12,500}")) throw new IOException("unsent");
        go(flow, (HttpURLConnection) new URL(place[0] + path).openConnection(), service, body, key, told);
    }

    void go(int flow, HttpURLConnection c, String service, String body, String key, Told told) throws IOException {
        boolean sent = false;
        open.put(flow, c);
        try {
            byte[] b = body.getBytes(StandardCharsets.UTF_8);
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(20_000);
            c.setReadTimeout(180_000);
            c.setRequestProperty("User-Agent", "Mindspeck");
            // Packed, the words would wait for each other.
            c.setRequestProperty("Accept-Encoding", "identity");
            if (service.equals("claude")) { c.setRequestProperty("x-api-key", key); c.setRequestProperty("anthropic-version", "2026-10-21"); }
            else if (service.equals("gemini")) c.setRequestProperty("x-goog-api-key", key);
            else c.setRequestProperty("Authorization", "Bearer " + key);
            if (b.length > 0) {
                c.setRequestMethod("POST");
                c.setRequestProperty("Content-Type", "application/json");
                c.setDoOutput(true);
                // With its length said before, Java never sends it a second time by itself.
                c.setFixedLengthStreamingMode(b.length);
            }
            c.connect();
            sent = true;
            if (b.length > 0) try (OutputStream out = c.getOutputStream()) { out.write(b); }
            int status = c.getResponseCode();
            told.begun(status, seconds(c.getHeaderField("Retry-After")));
            InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) read(in, told, flow);
        } catch (IOException | RuntimeException e) {
            throw new IOException(sent ? "broken" : "unsent");
        } finally {
            open.remove(flow);
            c.disconnect();
        }
    }

    /** Passes the words on as they come. A sign made of two halves is never cut in the middle. */
    private void read(InputStream from, Told told, int flow) throws IOException {
        try (Reader in = new InputStreamReader(from, StandardCharsets.UTF_8)) {
            char[] c = new char[8192];
            int left = 0;
            for (int n; (n = in.read(c, left, c.length - left)) > 0; ) {
                if (!open.containsKey(flow)) throw new IOException("broken");
                int all = left + n, give = Character.isHighSurrogate(c[all - 1]) ? all - 1 : all;
                if (give > 0) told.text(new String(c, 0, give));
                left = all - give;
                if (left > 0) c[0] = c[give];
            }
        }
    }

    private static int seconds(String s) { return s != null && s.matches("\\d{1,6}") ? Integer.parseInt(s) : 0; }

    void halt(int flow) { HttpURLConnection c = open.remove(flow); if (c != null) c.disconnect(); }
}

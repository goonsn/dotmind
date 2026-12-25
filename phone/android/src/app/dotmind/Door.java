package app.dotmind;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import java.util.regex.Pattern;

/** Lets other phones reach this one while it keeps the main copy. It is only there while the page asks for it and the app is open. */
final class Door {
    private static final int MOST = 48_000_000, GREETING = 4_000;
    private static final Pattern BOX = Pattern.compile("/box/[0-9a-f]{32}");

    private static final class Answer {
        final int status; final byte[] body;
        Answer(int status, byte[] body) { this.status = status; this.body = body; }
    }

    private final Wifi wifi;
    private final Consumer<String> tell;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final AtomicInteger count = new AtomicInteger();
    private final Map<Integer, CompletableFuture<Answer>> knocks = new ConcurrentHashMap<>();
    private final Map<Integer, byte[]> bodies = new ConcurrentHashMap<>();
    private final Map<Integer, DatagramPacket> calls = new ConcurrentHashMap<>();
    private ServerSocket web;
    private DatagramSocket ear;
    private ExecutorService hands;
    private int port;
    private boolean wanted;

    Door(Wifi wifi, Consumer<String> tell) { this.wifi = wifi; this.tell = tell; }

    synchronized String open() throws Exception {
        wanted = true;
        listen();
        return new JSONObject().put("port", port).put("at", new JSONArray(wifi.addresses())).toString();
    }

    private synchronized void listen() throws IOException {
        if (web != null || !wanted) return;
        IOException wrong = null;
        // The same place as before, so the others find it again.
        for (int p : port != 0 ? new int[] {port, Wifi.PORT, 0} : new int[] {Wifi.PORT, 0}) {
            ServerSocket s = new ServerSocket();
            s.setReuseAddress(true);
            try { s.bind(new InetSocketAddress(p), 16); } catch (IOException e) { s.close(); wrong = e; continue; }
            web = s; port = s.getLocalPort();
            break;
        }
        if (web == null) throw wrong;
        ServerSocket mine = web;
        ExecutorService pool = hands = new ThreadPoolExecutor(3, 3, 30, TimeUnit.SECONDS, new LinkedBlockingQueue<>(12), new ThreadPoolExecutor.AbortPolicy());
        new Thread(() -> {
            while (!mine.isClosed()) {
                try {
                    Socket c = mine.accept();
                    try { pool.execute(() -> serve(c)); } catch (java.util.concurrent.RejectedExecutionException e) { c.close(); }
                } catch (IOException e) { if (!mine.isClosed()) try { Thread.sleep(100); } catch (InterruptedException x) { return; } }
            }
        }, "door").start();
        wifi.hear(true);
        // Without this the phone can still be reached by typing its address.
        try {
            DatagramSocket u = new DatagramSocket(null);
            u.setReuseAddress(true);
            u.bind(new InetSocketAddress(Wifi.PORT));
            ear = u;
            new Thread(() -> listenFor(u), "ear").start();
        } catch (IOException e) { ear = null; }
    }

    private synchronized void close() {
        try { if (web != null) web.close(); } catch (IOException e) { /* it is closed */ }
        if (ear != null) ear.close();
        if (hands != null) hands.shutdownNow();
        web = null; ear = null; hands = null;
        wifi.hear(false);
    }
    synchronized void shut() { wanted = false; close(); }

    private final Runnable rest = this::close;
    /** An app out of sight is put to sleep, so its door closes a little later and opens again with it. */
    void awake(boolean on) {
        clock.removeCallbacks(rest);
        if (!on) { clock.postDelayed(rest, 20_000); return; }
        new Thread(() -> { try { listen(); } catch (IOException e) { /* the next time the app is opened */ } }).start();
    }

    // ---- one question ----

    private static String line(InputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        for (int c; (c = in.read()) != '\n'; ) {
            if (c < 0) throw new IOException("Gone.");
            if (b.length() > 2000) throw new IOException("Too long.");
            if (c != '\r') b.append((char) c);
        }
        return b.toString();
    }

    private void serve(Socket c) {
        int id = count.incrementAndGet();
        try (Socket s = c) {
            s.setSoTimeout(15_000);
            InputStream in = new BufferedInputStream(s.getInputStream());
            String[] first = line(in).split(" ");
            long length = -1; boolean mark = false, page = false;
            for (int i = 0; ; i++) {
                String l = line(in);
                if (l.isEmpty()) break;
                if (i > 40) return;
                int cut = l.indexOf(':');
                if (cut < 0) return;
                String name = l.substring(0, cut).trim().toLowerCase(java.util.Locale.ROOT), value = l.substring(cut + 1).trim();
                if (name.equals("content-length")) { if (!value.matches("\\d{1,9}")) return; length = Long.parseLong(value); }
                if (name.equals("x-dotmind")) mark = value.equals("1");
                if (name.equals("origin")) page = true;
            }
            boolean pair = first.length == 3 && first[1].equals("/pair");
            // A web page can't send the mark to another place without asking first, and it gets no answer to that.
            if (first.length != 3 || !first[0].equals("POST") || !mark || page || !(pair || BOX.matcher(first[1]).matches())) { send(s, new Answer(404, new byte[0])); return; }
            if (length < 0 || length > (pair ? GREETING : MOST)) { send(s, new Answer(413, new byte[0])); return; }
            byte[] body = new byte[(int) length];
            for (int at = 0, n; at < body.length; at += n) if ((n = in.read(body, at, body.length - at)) < 0) return;
            CompletableFuture<Answer> said = new CompletableFuture<>();
            knocks.put(id, said);
            bodies.put(id, body);
            tell.accept("{\"knock\":" + id + ",\"path\":\"" + first[1] + "\",\"known\":true}");
            send(s, said.get(90, TimeUnit.SECONDS));
        } catch (Exception | OutOfMemoryError e) {
            // The other device tries again by itself.
        } finally { knocks.remove(id); bodies.remove(id); tell.accept("{\"gone\":" + id + "}"); }
    }

    private static void send(Socket s, Answer a) throws IOException {
        OutputStream out = s.getOutputStream();
        out.write(("HTTP/1.1 " + a.status + " " + (a.status == 200 ? "OK" : "No") + "\r\nContent-Type: application/octet-stream\r\nContent-Length: " + a.body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(a.body);
        out.flush();
    }

    /** What was sent, once, for the page that has to answer it. */
    byte[] body(String id) { try { return bodies.remove(Integer.parseInt(id)); } catch (NumberFormatException e) { return null; } }
    void reply(int id, int status, byte[] body) { CompletableFuture<Answer> k = knocks.remove(id); if (k != null) k.complete(new Answer(status, body)); }

    // ---- being found ----

    private void listenFor(DatagramSocket u) {
        byte[] in = new byte[400];
        while (!u.isClosed()) {
            DatagramPacket p = new DatagramPacket(in, in.length);
            try { u.receive(p); } catch (IOException e) { if (u.isClosed()) return; continue; }
            String text = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8);
            if (!text.contains("dotmind") || calls.size() > 30) continue;
            int id = count.incrementAndGet();
            calls.put(id, new DatagramPacket(new byte[0], 0, p.getAddress(), p.getPort()));
            clock.postDelayed(() -> calls.remove(id), 5_000);
            tell.accept("{\"heard\":" + id + ",\"text\":" + JSONObject.quote(text) + "}");
        }
    }
    void say(int id, String text) {
        DatagramPacket p = calls.remove(id);
        DatagramSocket u = ear;
        if (p == null || u == null || text.isEmpty()) return;
        p.setData(text.getBytes(StandardCharsets.UTF_8));
        new Thread(() -> { try { u.send(p); } catch (IOException e) { /* it asks again */ } }).start();
    }
}

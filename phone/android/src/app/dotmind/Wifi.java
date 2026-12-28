package app.dotmind;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Proxy;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;

/** Reaches the other devices, and only over the home network. */
final class Wifi {
    static final int PORT = 47475;
    private static final int MOST = 64_000_000;
    private static final Pattern FOUR = Pattern.compile("\\d{1,3}(\\.\\d{1,3}){3}");

    private final ConnectivityManager net;
    private final WifiManager.MulticastLock ear;

    Wifi(Context c) {
        net = c.getSystemService(ConnectivityManager.class);
        ear = c.getApplicationContext().getSystemService(WifiManager.class).createMulticastLock("dotmind");
        ear.setReferenceCounted(false);
    }

    /** Some phones stop hearing calls on the Wi-Fi unless they are asked to. */
    void hear(boolean on) {
        try { if (on) ear.acquire(); else ear.release(); } catch (RuntimeException e) { /* then the address still works */ }
    }

    /** The home network, also while the phone prefers mobile data because the Wi-Fi has no internet. */
    @SuppressWarnings("deprecation")
    private Network home() {
        for (Network n : net.getAllNetworks()) {
            NetworkCapabilities c = net.getNetworkCapabilities(n);
            if (c == null || c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue;
            if (c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return n;
        }
        return null;
    }

    private static boolean near(String host) throws IOException {
        if (host == null || !FOUR.matcher(host).matches()) return false;
        InetAddress a = InetAddress.getByName(host);
        return a.isSiteLocalAddress() || a.isLinkLocalAddress() || a.isLoopbackAddress();
    }

    /** Gives back the status, a space and the answer. */
    String post(String to, byte[] body, int wait) throws IOException {
        URL url = new URL(to);
        if (!"http".equals(url.getProtocol()) || !near(url.getHost())) throw new IOException("That address is not in the home network.");
        Network n = InetAddress.getByName(url.getHost()).isLoopbackAddress() ? null : home();
        HttpURLConnection c = (HttpURLConnection) (n == null ? url.openConnection(Proxy.NO_PROXY) : n.openConnection(url, Proxy.NO_PROXY));
        try {
            c.setRequestMethod("POST");
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(2500);
            c.setReadTimeout(Math.max(1000, wait));
            c.setDoOutput(true);
            c.setRequestProperty("x-dotmind", "1");
            c.setRequestProperty("Content-Type", "application/octet-stream");
            c.setFixedLengthStreamingMode(body.length);
            c.getOutputStream().write(body);
            int status = c.getResponseCode();
            InputStream in = status < 400 ? c.getInputStream() : c.getErrorStream();
            return status + " " + (in == null ? "" : android.util.Base64.encodeToString(all(in, MOST), android.util.Base64.NO_WRAP));
        } finally { c.disconnect(); }
    }

    private static byte[] all(InputStream in, int most) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[65536];
        for (int n; (n = in.read(part)) > 0; ) { out.write(part, 0, n); if (out.size() > most) throw new IOException("Too big."); }
        return out.toByteArray();
    }

    /** The networks around the phone. The mobile network is never one of them. */
    private static List<InterfaceAddress> around() throws IOException {
        List<InterfaceAddress> out = new ArrayList<>();
        List<NetworkInterface> all = Collections.list(NetworkInterface.getNetworkInterfaces());
        for (NetworkInterface i : all) {
            if (!i.isUp() || i.isLoopback() || i.isPointToPoint() || i.getName().matches("(rmnet|ccmni|pdp|tun|ppp|clat|v4-|r_|dummy).*")) continue;
            for (InterfaceAddress a : i.getInterfaceAddresses()) if (a.getAddress() instanceof Inet4Address && a.getAddress().isSiteLocalAddress()) out.add(a);
        }
        return out;
    }

    List<String> addresses() {
        List<String> out = new ArrayList<>();
        try { for (InterfaceAddress a : around()) out.add(a.getAddress().getHostAddress()); } catch (IOException e) { /* no network */ }
        return out;
    }

    /** Calls out for Mindspeck, and gives back who answers within a second. */
    String find(String text) throws Exception {
        JSONArray got = new JSONArray();
        byte[] call = text.getBytes(StandardCharsets.UTF_8);
        boolean one = text.contains("\"find\"");
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            Network n = home();
            if (n != null) try { n.bindSocket(s); } catch (IOException e) { /* the usual way then */ }
            List<InetAddress> to = new ArrayList<>();
            to.add(InetAddress.getByName("255.255.255.255"));
            for (InterfaceAddress a : around()) if (a.getBroadcast() != null) to.add(a.getBroadcast());
            long start = System.nanoTime();
            int called = 0;
            byte[] in = new byte[600];
            while (true) {
                long ms = (System.nanoTime() - start) / 1_000_000;
                if (ms >= 900) break;
                if (called == 0 || (called == 1 && ms >= 300)) {
                    called++;
                    for (InetAddress a : to) try { s.send(new DatagramPacket(call, call.length, a, PORT)); } catch (IOException e) { /* this network is gone */ }
                }
                s.setSoTimeout((int) Math.max(1, (called == 1 ? 300 : 900) - ms));
                DatagramPacket p = new DatagramPacket(in, in.length);
                try { s.receive(p); } catch (SocketTimeoutException e) { continue; }
                got.put(new JSONObject().put("from", p.getAddress().getHostAddress()).put("text", new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8)));
                if (one) break;
            }
        }
        return got.toString();
    }
}

package app.dotmind;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** The API keys on this phone. What locks them never leaves Android's own store, and the page never gets one back. */
final class Keys {
    private static final String STORE = "AndroidKeyStore", LOCK = "mindspeck-keys", HOW = "AES/GCM/NoPadding";
    private final SharedPreferences kept;
    /** Opened ones, and those that Android could not lock away. They are gone when the app is. */
    private final Map<String, String> open = new ConcurrentHashMap<>();

    Keys(Context context) { kept = context.getSharedPreferences("keys", Context.MODE_PRIVATE); }

    /** The services that have a key which can still be opened. */
    synchronized String list() {
        StringBuilder all = new StringBuilder();
        for (String s : new String[] {"claude", "chatgpt", "gemini", "openrouter"}) if (of(s) != null) all.append(all.length() == 0 ? "" : " ").append(s);
        return all.toString();
    }

    synchronized String of(String service) {
        String key = open.get(service), locked = key == null ? kept.getString(service, null) : null;
        if (locked == null) return key;
        try {
            int cut = locked.indexOf(' ');
            Cipher c = Cipher.getInstance(HOW);
            c.init(Cipher.DECRYPT_MODE, lock(), new GCMParameterSpec(128, Base64.decode(locked.substring(0, cut), Base64.NO_WRAP)));
            c.updateAAD(service.getBytes(StandardCharsets.UTF_8));
            key = new String(c.doFinal(Base64.decode(locked.substring(cut + 1), Base64.NO_WRAP)), StandardCharsets.UTF_8);
            open.put(service, key);
            return key;
        } catch (Exception e) { return null; }
    }

    /** Locks a key away. Where that can't be done it is only remembered until the app ends, and never written down. */
    synchronized String keep(String service, String key) {
        if (!Ask.known(service)) throw new IllegalArgumentException("That did not work.");
        open.put(service, key);
        try {
            Cipher c = Cipher.getInstance(HOW);
            c.init(Cipher.ENCRYPT_MODE, lock());
            c.updateAAD(service.getBytes(StandardCharsets.UTF_8));
            String locked = Base64.encodeToString(c.doFinal(key.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (kept.edit().putString(service, Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + " " + locked).commit()) return "kept";
        } catch (Exception e) { /* said by the answer */ }
        kept.edit().remove(service).commit();
        return "open";
    }

    synchronized void drop(String service) {
        open.remove(service);
        kept.edit().remove(service).commit();
    }

    private static SecretKey lock() throws GeneralSecurityException, java.io.IOException {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        if (store.getKey(LOCK, null) instanceof SecretKey k) return k;
        KeyGenerator make = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        make.init(new KeyGenParameterSpec.Builder(LOCK, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return make.generateKey();
    }
}

package de.bitshiftdev.mycel;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.nio.ByteBuffer;
import java.security.KeyStore;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Verschlüsselt mit einem Schlüssel aus dem Android Keystore, den auch Mycel selbst nie sieht. */
final class Keys {
  private static final String STORE = "AndroidKeyStore";
  private static final String ALIAS = "mycel-secrets";
  private static final String CIPHER = "AES/GCM/NoPadding";
  private static final int IV_BYTES = 12;
  private static final int TAG_BITS = 128;

  private Keys() {}

  /** Vor den Daten steht der zufällige Startwert, den Entschlüsseln wieder braucht. */
  static String encrypt(String base64) throws Exception {
    Cipher cipher = Cipher.getInstance(CIPHER);
    cipher.init(Cipher.ENCRYPT_MODE, key());
    byte[] data = cipher.doFinal(Base64.getDecoder().decode(base64));
    byte[] iv = cipher.getIV();
    byte[] out = ByteBuffer.allocate(iv.length + data.length).put(iv).put(data).array();
    return Base64.getEncoder().encodeToString(out);
  }

  static String decrypt(String base64) throws Exception {
    byte[] in = Base64.getDecoder().decode(base64);
    Cipher cipher = Cipher.getInstance(CIPHER);
    cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(TAG_BITS, in, 0, IV_BYTES));
    return Base64.getEncoder().encodeToString(cipher.doFinal(in, IV_BYTES, in.length - IV_BYTES));
  }

  private static synchronized SecretKey key() throws Exception {
    KeyStore store = KeyStore.getInstance(STORE);
    store.load(null);
    if (store.getKey(ALIAS, null) instanceof SecretKey known) return known;
    KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
    generator.init(new KeyGenParameterSpec.Builder(
        ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build());
    return generator.generateKey();
  }
}

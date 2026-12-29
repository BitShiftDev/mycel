package de.bitshiftdev.mycel;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;

/**
 * Nimmt Ausgaben von Programmen und Antworten aus dem Netz entgegen. Kleine gehen als Base64 an die
 * Oberfläche, große landen in einer Datei im Cache, die sie über eine Adresse abholt.
 */
final class Transfer {
  private final File cache;

  Transfer(File cache) {
    this.cache = cache;
    // Reste eines früheren Laufs holt niemand mehr ab.
    File[] old = cache.listFiles((folder, name) -> name.startsWith("transfer-"));
    if (old != null) for (File file : old) file.delete();
  }

  Object take(InputStream stream) throws IOException {
    ByteArrayOutputStream small = new ByteArrayOutputStream();
    byte[] buffer = new byte[64 * 1024];
    try (stream) {
      int count;
      while ((count = stream.read(buffer)) > 0) {
        small.write(buffer, 0, count);
        if (small.size() > Disk.INLINE_LIMIT) return spill(small, stream, buffer);
      }
    }
    return Base64.getEncoder().encodeToString(small.toByteArray());
  }

  private Object spill(ByteArrayOutputStream start, InputStream rest, byte[] buffer)
      throws IOException {
    File file = new File(cache, "transfer-" + UUID.randomUUID());
    long size = start.size();
    try (OutputStream out = new FileOutputStream(file)) {
      start.writeTo(out);
      int count;
      while ((count = rest.read(buffer)) > 0) {
        out.write(buffer, 0, count);
        size += count;
      }
    } catch (IOException error) {
      file.delete();
      throw error;
    }
    return Map.of("file", file.getPath(), "size", size);
  }
}

package de.bitshiftdev.mycel;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Beantwortet die Adressen, die die WebView lädt, alles auf dem Gerät: die Oberfläche selbst, Dateien
 * des offenen Vaults (`resourceUrl`) und große Dateien für den Unterbau.
 */
final class Site {
  /** Diese Namen gibt es im Netz garantiert nicht (RFC 2606). */
  static final String APP_HOST = "app.mycel.invalid";
  /** Eigener Ursprung: Eine HTML-Datei aus dem Vault kommt so nicht an die Oberfläche heran. */
  static final String VAULT_HOST = "vault.mycel.invalid";

  private static final String TOKEN_MARK = "%MYCEL_TOKEN%";
  private static final Pattern RANGE = Pattern.compile("\\s*bytes\\s*=\\s*(\\d*)\\s*-\\s*(\\d*)\\s*");

  interface Assets {
    InputStream open(String path) throws IOException;
  }

  record Answer(int status, String reason, String type, Map<String, String> headers, InputStream body) {}

  private final Assets assets;
  private final String token;
  private final Map<String, String> types = new ConcurrentHashMap<>();
  private volatile String vaultId = "";
  private volatile Path vaultRoot;

  Site(Assets assets, String token) {
    this.assets = assets;
    this.token = token;
  }

  /** Dateitypen aus `CONTENT_TYPES`, damit Desktop und Handy dieselben nennen. */
  void setTypes(String lines) {
    for (String line : lines.split("\n")) {
      String[] parts = line.split("\t");
      if (parts.length == 2) types.put(parts[0], parts[1]);
    }
  }

  void setVault(String id, String root) throws IOException {
    vaultRoot = id.isEmpty() ? null : new File(root).toPath().toRealPath();
    vaultId = id;
  }

  /** @param path Pfad der Adresse, noch kodiert, ohne Abfrage */
  Answer answer(String host, String path, String range, boolean isMainFrame) {
    try {
      if (host.equals(VAULT_HOST)) return vaultFile(path, range);
      if (path.startsWith("/file/")) return hostFile(path.substring(6), range);
      return asset(path.equals("/") ? "index.html" : decode(path.substring(1)), isMainFrame);
    } catch (Exception error) {
      return refuse(404, "Not Found");
    }
  }

  private Answer asset(String name, boolean isMainFrame) throws IOException {
    if (name.contains("..")) return refuse(404, "Not Found");
    InputStream body = assets.open(name);
    Map<String, String> headers = headers();
    if (name.equals("index.html")) {
      // Nur die Seite selbst erfährt den Schlüssel zur Brücke, kein eingebetteter Rahmen.
      String html = new String(all(body), StandardCharsets.UTF_8);
      body = new ByteArrayInputStream(
          html.replace(TOKEN_MARK, isMainFrame ? token : "").getBytes(StandardCharsets.UTF_8));
    }
    return new Answer(200, "OK", typeOf(name), headers, body);
  }

  /** `/file/<Schlüssel>/<Pfad>`: jede Datei des Geräts, deshalb nur mit dem Schlüssel der Brücke. */
  private Answer hostFile(String rest, String range) throws IOException {
    int slash = rest.indexOf('/');
    if (slash < 0 || !Host.isSame(rest.substring(0, slash), token)) return refuse(403, "Forbidden");
    File file = new File(decode(rest.substring(slash)));
    return file(file, "application/octet-stream", range, headers());
  }

  private Answer vaultFile(String path, String range) throws IOException {
    int slash = path.indexOf('/', 1);
    Path root = vaultRoot;
    if (root == null || slash < 0 || !path.substring(1, slash).equals(vaultId)) {
      return refuse(404, "Not Found");
    }
    for (String part : path.substring(slash + 1).split("/")) {
      String name = decode(part);
      // Wie `parseResourceUrl`: kein Weg nach oben und keine versteckten Trenner.
      if (name.equals("..") || name.equals(".") || name.matches("(?s).*[/\\\\\0].*")) {
        return refuse(400, "Bad Request");
      }
    }
    Path file = root.resolve(decode(path.substring(slash + 1))).toRealPath();
    if (!file.startsWith(root)) return refuse(403, "Forbidden");
    String type = typeOf(file.getFileName().toString());
    Map<String, String> headers = headers();
    headers.put("Access-Control-Allow-Origin", "*");
    headers.put("Access-Control-Expose-Headers", "Accept-Ranges, Content-Range");
    headers.put("X-Content-Type-Options", "nosniff");
    // Wie auf dem Desktop: Ein Dokument aus einem fremden Vault führt keine Skripte aus.
    if (type.matches("(text/html|application/xhtml\\+xml|application/xml|image/svg\\+xml).*")) {
      headers.put("Content-Security-Policy", "sandbox");
    }
    return file(file.toFile(), type, range, headers);
  }

  private static Answer file(File file, String type, String range, Map<String, String> headers)
      throws IOException {
    if (!file.isFile()) return refuse(404, "Not Found");
    long size = file.length();
    headers.put("Accept-Ranges", "bytes");
    long start = 0;
    long end = size - 1;
    boolean partial = false;
    Matcher match = range == null ? null : RANGE.matcher(range);
    if (match != null && match.matches() && !(match.group(1) + match.group(2)).isEmpty()) {
      String first = match.group(1);
      String last = match.group(2);
      if (first.isEmpty()) start = Math.max(0, size - Long.parseLong(last));
      else {
        start = Long.parseLong(first);
        if (!last.isEmpty()) end = Math.min(end, Long.parseLong(last));
      }
      if (start >= size) {
        headers.put("Content-Range", "bytes */" + size);
        return new Answer(416, "Range Not Satisfiable", "text/plain", headers, empty());
      }
      partial = end >= start;
      if (!partial) {
        start = 0;
        end = size - 1;
      }
    }
    headers.put("Content-Length", String.valueOf(end - start + 1));
    if (partial) headers.put("Content-Range", "bytes " + start + "-" + end + "/" + size);
    FileInputStream stream = new FileInputStream(file);
    stream.getChannel().position(start);
    return new Answer(partial ? 206 : 200, partial ? "Partial Content" : "OK", type, headers,
        new Limited(stream, end - start + 1));
  }

  private String typeOf(String name) {
    String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    // Bevor der Unterbau die Typen nennt, braucht es nur die der Oberfläche.
    String type = types.get(extension);
    if (type != null) return type;
    return switch (extension) {
      case "html" -> "text/html; charset=utf-8";
      case "js", "mjs" -> "text/javascript; charset=utf-8";
      case "css" -> "text/css; charset=utf-8";
      case "json" -> "application/json; charset=utf-8";
      case "svg" -> "image/svg+xml";
      case "png" -> "image/png";
      case "woff" -> "font/woff";
      case "woff2" -> "font/woff2";
      case "wasm" -> "application/wasm";
      default -> "application/octet-stream";
    };
  }

  private static Map<String, String> headers() {
    Map<String, String> headers = new LinkedHashMap<>();
    headers.put("Cache-Control", "no-cache");
    return headers;
  }

  private static Answer refuse(int status, String reason) {
    Map<String, String> headers = headers();
    headers.put("Access-Control-Allow-Origin", "*");
    return new Answer(status, reason, "text/plain", headers, empty());
  }

  private static InputStream empty() {
    return new ByteArrayInputStream(new byte[0]);
  }

  private static String decode(String text) throws IOException {
    // `URLDecoder` ist für Formulare: Dort steht `+` für ein Leerzeichen, in Pfaden für sich.
    return URLDecoder.decode(text.replace("+", "%2B"), "UTF-8");
  }

  static byte[] all(InputStream stream) throws IOException {
    java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
    byte[] buffer = new byte[64 * 1024];
    try (stream) {
      int count;
      while ((count = stream.read(buffer)) > 0) out.write(buffer, 0, count);
    }
    return out.toByteArray();
  }

  /** Endet nach dem verlangten Ausschnitt. */
  private static final class Limited extends FilterInputStream {
    private long left;

    Limited(InputStream stream, long length) {
      super(stream);
      left = length;
    }

    @Override
    public int read() throws IOException {
      if (left <= 0) return -1;
      int value = super.read();
      if (value >= 0) left--;
      return value;
    }

    @Override
    public int read(byte[] buffer, int offset, int length) throws IOException {
      if (left <= 0) return -1;
      int count = super.read(buffer, offset, (int) Math.min(length, left));
      if (count > 0) left -= count;
      return count;
    }

    @Override
    public int available() throws IOException {
      return (int) Math.min(super.available(), left);
    }
  }
}

package de.bitshiftdev.mycel;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Anfragen ohne die Beschränkungen einer Webseite, wie `net.fetch` auf dem Desktop. */
final class Network {
  private static final int CONNECT_TIMEOUT_MS = 30_000;
  private static final int READ_TIMEOUT_MS = 120_000;
  private static final int MAX_REDIRECTS = 20;

  private final Map<String, HttpURLConnection> running = new ConcurrentHashMap<>();
  private final Transfer transfer;

  Network(Transfer transfer) {
    this.transfer = transfer;
  }

  /** `headers` ist abwechselnd Name und Wert, mit NUL getrennt. */
  Object request(String id, String method, String address, String headers, String body)
      throws Exception {
    byte[] data = Base64.getDecoder().decode(body);
    String[] fields = headers.isEmpty() ? new String[0] : headers.split("\0", -1);
    URL url = new URL(address);
    try {
      for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
        requireWeb(url);
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        running.put(id, connection);
        connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
        connection.setReadTimeout(READ_TIMEOUT_MS);
        // Java folgte nicht von http nach https und wiederholte die Anmeldung am fremden Server.
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setRequestMethod(method);
        for (int index = 0; index + 1 < fields.length; index += 2) {
          connection.setRequestProperty(fields[index], fields[index + 1]);
        }
        if (data.length > 0) {
          connection.setDoOutput(true);
          connection.setFixedLengthStreamingMode(data.length);
          try (OutputStream out = connection.getOutputStream()) {
            out.write(data);
          }
        }
        int status = connection.getResponseCode();
        String location = connection.getHeaderField("Location");
        if (isRedirect(status) && location != null) {
          URL next = new URL(url, location);
          connection.disconnect();
          if (!next.getHost().equals(url.getHost())) fields = withoutLogin(fields);
          if (status == 303 || (status < 307 && method.equals("POST"))) {
            method = "GET";
            data = new byte[0];
            fields = withoutContent(fields);
          }
          url = next;
          continue;
        }
        InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
        Object content = transfer.take(stream == null ? new ByteArrayInputStream(new byte[0]) : stream);
        return Map.of(
            "status", status, "url", url.toString(), "headers", headersOf(connection), "body", content);
      }
      throw new IOException("Zu viele Umleitungen: " + address);
    } finally {
      running.remove(id);
    }
  }

  void cancel(String id) {
    HttpURLConnection connection = running.get(id);
    if (connection != null) connection.disconnect();
  }

  private static void requireWeb(URL url) throws HostException {
    String protocol = url.getProtocol();
    if (!protocol.equals("https") && !protocol.equals("http")) {
      throw new HostException("EINVAL", "Keine Webadresse: " + url);
    }
  }

  private static boolean isRedirect(int status) {
    return status == 301 || status == 302 || status == 303 || status == 307 || status == 308;
  }

  private static String[] withoutLogin(String[] fields) {
    return without(fields, List.of("authorization", "cookie", "proxy-authorization"));
  }

  private static String[] withoutContent(String[] fields) {
    return without(fields, List.of("content-type", "content-length", "content-encoding"));
  }

  private static String[] without(String[] fields, List<String> names) {
    List<String> kept = new ArrayList<>();
    for (int index = 0; index + 1 < fields.length; index += 2) {
      if (names.contains(fields[index].toLowerCase(java.util.Locale.ROOT))) continue;
      kept.add(fields[index]);
      kept.add(fields[index + 1]);
    }
    return kept.toArray(new String[0]);
  }

  private static List<Object> headersOf(HttpURLConnection connection) {
    List<Object> out = new ArrayList<>();
    for (Map.Entry<String, List<String>> field : connection.getHeaderFields().entrySet()) {
      // Ohne Namen steht dort die Statuszeile; `X-Android-…` trägt Android selbst ein.
      if (field.getKey() == null || field.getKey().startsWith("X-Android-")) continue;
      for (String value : field.getValue()) out.add(List.of(field.getKey(), value));
    }
    return out;
  }
}

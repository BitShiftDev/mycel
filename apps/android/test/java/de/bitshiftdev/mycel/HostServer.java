package de.bitshiftdev.mycel;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Stellt für Tests die App ohne Android nach: derselbe `Host` und dieselbe `Site`, die Brücke läuft
 * über Ein- und Ausgabe statt über die WebView, Adressen beantwortet ein kleiner Webserver.
 *
 * Aufruf: HostServer &lt;Profil&gt; &lt;Cache&gt; &lt;Git&gt; &lt;Oberfläche&gt; &lt;Schlüssel&gt;, Einstellungen in der Umgebung.
 */
public final class HostServer {
  private static String choice = "";

  private HostServer() {}

  public static void main(String[] args) throws Exception {
    File profile = new File(args[0]);
    File cache = new File(args[1]);
    cache.mkdirs();
    String token = args[4];
    ServerSocket server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
    Site site = new Site(path -> new FileInputStream(new File(args[3], path)), token);
    Host.System system = (op, a, reply) -> {
      switch (op) {
        case "start" -> reply.done(info(profile, args[2], server.getLocalPort()));
        case "choose" -> reply.done(choice.isEmpty() ? null : choice);
        // Vertauscht nur die Bytes: Hier zählt, dass die Datei nicht den Klartext enthält.
        case "encrypt", "decrypt" -> {
          byte[] data = Base64.getDecoder().decode(a[0]);
          for (int index = 0; index < data.length; index++) data[index] ^= 0x5a;
          reply.done(Base64.getEncoder().encodeToString(data));
        }
        case "watch", "unwatch", "share", "openFile", "openUrl", "leave", "restart", "barColors" -> {
          say(Json.of(List.of("test:" + op, a.length == 0 ? "" : a[0])));
          reply.done(op.equals("openFile") ? "" : null);
        }
        default -> {
          return false;
        }
      }
      return true;
    };
    Host host = new Host(token, cache, new File(args[2]), site, system, HostServer::say);
    Thread web = new Thread(() -> serve(server, site), "web");
    web.setDaemon(true);
    web.start();
    say("{\"port\":" + server.getLocalPort() + "}");

    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
    for (String line; (line = in.readLine()) != null; ) {
      String[] parts = line.split("\t", -1);
      String text = new String(Base64.getDecoder().decode(parts[3]), StandardCharsets.UTF_8);
      switch (parts[0]) {
        case "call" -> {
          String[] head = parts[2].split(" ");
          host.call(parts[1], Integer.parseInt(head[0]), head[1], text);
        }
        case "choice" -> choice = text;
        case "tell" -> host.tell(parts[1], text.isEmpty() ? null : List.of(text.split("\n")));
        default -> throw new IllegalArgumentException(line);
      }
    }
    java.lang.System.exit(0);
  }

  private static synchronized void say(String line) {
    System.out.println(line);
    System.out.flush();
  }

  private static Map<String, Object> info(File profile, String git, int port) {
    Map<String, Object> environment = new LinkedHashMap<>();
    for (String name : new String[] {
      "PATH", "HOME", "MYCEL_LANGUAGE", "GIT_EXEC_PATH", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM",
      "GIT_SSL_CAINFO", "https_proxy",
    }) {
      if (System.getenv(name) != null) environment.put(name, System.getenv(name));
    }
    Map<String, Object> info = new LinkedHashMap<>();
    info.put("version", "0.1.0");
    info.put("chrome", "150.0.0.0");
    info.put("arch", "arm64");
    info.put("osVersion", "16");
    info.put("device", "Testhandy");
    info.put("languages", List.of("de-DE"));
    info.put("profile", profile.getPath());
    String fontScale = System.getenv("MYCEL_FONT_SCALE");
    info.put("fontScale", fontScale == null ? 1.0 : Double.parseDouble(fontScale));
    info.put("environment", environment);
    info.put("vaultBase", "http://localhost:" + port);
    info.put("isRelease", false);
    return info;
  }

  private static void serve(ServerSocket server, Site site) {
    while (true) {
      try {
        Socket socket = server.accept();
        Thread thread = new Thread(() -> answer(socket, site), "web-request");
        thread.setDaemon(true);
        thread.start();
      } catch (IOException error) {
        return;
      }
    }
  }

  private static void answer(Socket socket, Site site) {
    try (socket) {
      BufferedReader in = new BufferedReader(
          new InputStreamReader(socket.getInputStream(), StandardCharsets.ISO_8859_1));
      String request = in.readLine();
      if (request == null) return;
      Map<String, String> headers = new LinkedHashMap<>();
      for (String line; (line = in.readLine()) != null && !line.isEmpty(); ) {
        int colon = line.indexOf(':');
        headers.put(line.substring(0, colon).toLowerCase(Locale.ROOT), line.substring(colon + 1).trim());
      }
      String path = request.split(" ")[1].split("\\?")[0];
      boolean isVault = headers.getOrDefault("host", "").startsWith("localhost");
      Site.Answer answer = site.answer(isVault ? Site.VAULT_HOST : Site.APP_HOST, path,
          headers.get("range"), "document".equals(headers.get("sec-fetch-dest")));
      byte[] body = Site.all(answer.body());
      StringBuilder head = new StringBuilder(
          "HTTP/1.1 " + answer.status() + " " + answer.reason() + "\r\nContent-Type: " + answer.type());
      answer.headers().forEach((name, value) -> {
        if (!name.equals("Content-Length")) head.append("\r\n").append(name).append(": ").append(value);
      });
      head.append("\r\nContent-Length: ").append(body.length).append("\r\nConnection: close\r\n\r\n");
      OutputStream out = socket.getOutputStream();
      out.write(head.toString().getBytes(StandardCharsets.UTF_8));
      out.write(body);
      out.flush();
    } catch (IOException ignored) {
      // Der Browser hat abgebrochen, etwa beim Springen im Video.
    }
  }
}

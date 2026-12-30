package de.bitshiftdev.mycel;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Die Gegenstelle der Brücke: nimmt Befehle aus `apps/android/src/native.ts` an und antwortet. Alles
 * hier läuft auch ohne Android, damit die Tests denselben Code prüfen; was Android braucht, steckt
 * hinter {@link System}.
 */
final class Host {
  /** Was nur die App selbst kann: Dialoge, Schlüsselspeicher, Beobachten von Ordnern. */
  interface System {
    /** Antwortet über `reply`, sofort oder später; `false`, wenn es den Befehl nicht gibt. */
    boolean run(String op, String[] arguments, Reply reply) throws Exception;
  }

  interface Reply {
    void done(Object value);

    void failed(HostException error);
  }

  /** Bringt fertige Antworten in die Oberfläche: `[id, ok, Wert]` als JSON. */
  interface Output {
    void send(String json);
  }

  private final String token;
  private final Output output;
  private final System system;
  private final Site site;
  private final Disk disk = new Disk();
  private final Programs programs;
  private final Network network;
  private final ExecutorService files = Executors.newFixedThreadPool(6);
  private final ExecutorService slow = Executors.newCachedThreadPool();

  Host(String token, File cache, File git, Site site, System system, Output output) {
    this.token = token;
    this.site = site;
    this.system = system;
    this.output = output;
    Transfer transfer = new Transfer(cache);
    programs = new Programs(git, transfer);
    network = new Network(transfer);
  }

  static boolean isSame(String given, String expected) {
    return given != null && MessageDigest.isEqual(
        given.getBytes(StandardCharsets.UTF_8), expected.getBytes(StandardCharsets.UTF_8));
  }

  /** @param packed Argumente hintereinander, jedes als `<Länge>:<Text>` */
  void call(String given, int id, String op, String packed) {
    // Auch eingebettete Rahmen sehen das Java-Objekt der Brücke, den Schlüssel aber nicht.
    if (!isSame(given, token) || files.isShutdown()) return;
    String[] arguments = unpack(packed);
    ExecutorService pool = op.equals("run") || op.equals("request") ? slow : files;
    pool.execute(() -> {
      Reply reply = replyTo(id);
      try {
        switch (op) {
          case "run" -> reply.done(programs.run(
              arguments[0], arguments[1], arguments[2], arguments[3], arguments[4]));
          case "kill" -> {
            programs.kill(arguments[0]);
            reply.done(null);
          }
          case "request" -> reply.done(network.request(
              arguments[0], arguments[1], arguments[2], arguments[3], arguments[4]));
          case "cancel" -> {
            network.cancel(arguments[0]);
            reply.done(null);
          }
          case "types" -> {
            site.setTypes(arguments[0]);
            reply.done(null);
          }
          case "vault" -> {
            site.setVault(arguments[0], arguments[1]);
            reply.done(null);
          }
          default -> {
            if (!system.run(op, arguments, reply)) reply.done(disk.run(op, arguments));
          }
        }
      } catch (Throwable error) {
        reply.failed(HostException.of(error));
      }
    });
  }

  void close() {
    files.shutdown();
    slow.shutdown();
  }

  /** Meldet der Oberfläche etwas, wonach sie nicht gefragt hat. */
  void tell(String event, Object value) {
    output.send(Json.of(List.of(event, value == null ? new Json.Raw("null") : value)));
  }

  private Reply replyTo(int id) {
    return new Reply() {
      @Override
      public void done(Object value) {
        output.send(Json.of(List.of(id, true, value == null ? new Json.Raw("null") : value)));
      }

      @Override
      public void failed(HostException error) {
        output.send(Json.of(List.of(id, false, List.of(error.code, error.getMessage()))));
      }
    };
  }

  static String[] unpack(String packed) {
    java.util.ArrayList<String> out = new java.util.ArrayList<>();
    int position = 0;
    while (position < packed.length()) {
      int colon = packed.indexOf(':', position);
      int end = colon + 1 + Integer.parseInt(packed.substring(position, colon));
      out.add(packed.substring(colon + 1, end));
      position = end;
    }
    return out.toArray(new String[0]);
  }
}

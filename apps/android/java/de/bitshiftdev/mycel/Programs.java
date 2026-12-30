package de.bitshiftdev.mycel;

import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;

/** Startet das mitgelieferte Git; andere Programme nimmt {@link #run} nicht an. */
final class Programs {
  private final Map<String, Process> running = new ConcurrentHashMap<>();
  private final Transfer transfer;
  private final File git;

  Programs(File git, Transfer transfer) {
    this.git = git;
    this.transfer = transfer;
  }

  /** Argumente und Umgebung sind mit NUL getrennt; die Umgebung gilt ganz, nichts kommt dazu. */
  Object run(String id, String program, String arguments, String environment, String input)
      throws Exception {
    if (!program.equals("git")) throw new HostException("ENOENT", "Programm fehlt: " + program);
    List<String> command = new ArrayList<>(List.of(git.getPath()));
    if (!arguments.isEmpty()) command.addAll(List.of(arguments.split("\0", -1)));
    ProcessBuilder builder = new ProcessBuilder(command);
    builder.environment().clear();
    for (String entry : environment.split("\0")) {
      int split = entry.indexOf('=');
      if (split > 0) builder.environment().put(entry.substring(0, split), entry.substring(split + 1));
    }
    Process process;
    try {
      process = builder.start();
    } catch (IOException error) {
      throw new HostException("ENOENT", String.valueOf(error.getMessage()));
    }
    running.put(id, process);
    try {
      CompletableFuture<Object> out = collect(process.getInputStream());
      CompletableFuture<Object> err = collect(process.getErrorStream());
      try (OutputStream in = process.getOutputStream()) {
        in.write(Base64.getDecoder().decode(input));
      } catch (IOException ignored) {
        // Endet Git, bevor es alles gelesen hat, steht der Grund in seinem Exit-Code.
      }
      return Map.of("code", process.waitFor(), "out", out.join(), "err", err.join());
    } catch (CompletionException error) {
      throw HostException.of(error.getCause());
    } finally {
      running.remove(id);
    }
  }

  void kill(String id) {
    Process process = running.get(id);
    if (process != null) process.destroy();
  }

  private CompletableFuture<Object> collect(java.io.InputStream stream) {
    CompletableFuture<Object> result = new CompletableFuture<>();
    new Thread(() -> {
      try {
        result.complete(transfer.take(stream));
      } catch (IOException error) {
        result.completeExceptionally(error);
      }
    }, "git-output").start();
    return result;
  }
}

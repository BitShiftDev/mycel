package de.bitshiftdev.mycel;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.DirectoryStream;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.NoSuchFileException;
import java.nio.file.NotDirectoryException;
import java.nio.file.OpenOption;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.FileTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Dateibefehle unter `node/fs-promises.ts`. Kennt keine Vaults; die Grenzen zieht `libs/host`. */
final class Disk {
  /** Größere Inhalte holt die Oberfläche über eine Adresse, statt sie durch die Brücke zu reichen. */
  static final int INLINE_LIMIT = 256 * 1024;

  /** Was mit einem Punkt beginnt, gehört nicht zu den Notizen, und in `.git` liegt sehr viel. */
  private static boolean isWatched(Path path) {
    String name = path.getFileName().toString();
    return !name.startsWith(".") && !name.equals("node_modules");
  }

  Object run(String op, String[] a) throws Exception {
    return switch (op) {
      case "stat" -> stat(Paths.get(a[0]), a[1].equals("follow"));
      case "list" -> list(Paths.get(a[0]));
      case "read" -> read(Paths.get(a[0]));
      case "readPart" -> readPart(Paths.get(a[0]), Long.parseLong(a[1]), Integer.parseInt(a[2]));
      case "write" -> write(Paths.get(a[0]), a[1], Base64.getDecoder().decode(a[2]));
      case "chmod" -> chmod(Paths.get(a[0]), Integer.parseInt(a[1]));
      case "sync" -> sync(Paths.get(a[0]));
      case "mkdir" -> mkdir(Paths.get(a[0]), a[1].equals("recursive"));
      case "rename" -> Files.move(Paths.get(a[0]), Paths.get(a[1]),
          StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING).toString();
      case "copy" -> Files.copy(Paths.get(a[0]), Paths.get(a[1]),
          StandardCopyOption.REPLACE_EXISTING).toString();
      case "remove" -> remove(Paths.get(a[0]), a[1]);
      case "realpath" -> Paths.get(a[0]).toRealPath().toString();
      case "readlink" -> Files.readSymbolicLink(Paths.get(a[0])).toString();
      case "scan" -> scan(Paths.get(a[0]), a[1], a[2].equals("recursive"));
      default -> throw new HostException("ENOSYS", "Unbekannter Dateibefehl: " + op);
    };
  }

  private static Object stat(Path path, boolean follow) throws IOException {
    LinkOption[] options = follow ? new LinkOption[0] : new LinkOption[] {LinkOption.NOFOLLOW_LINKS};
    Map<String, Object> all = Files.readAttributes(
        path, "unix:mode,ino,dev,nlink,uid,size,lastModifiedTime,ctime", options);
    Map<String, Object> out = new LinkedHashMap<>();
    for (String name : new String[] {"mode", "ino", "dev", "nlink", "uid", "size"}) {
      out.put(name, all.get(name));
    }
    out.put("mtimeMs", millis((FileTime) all.get("lastModifiedTime")));
    out.put("ctimeMs", millis((FileTime) all.get("ctime")));
    return out;
  }

  private static double millis(FileTime time) {
    return time.to(java.util.concurrent.TimeUnit.MICROSECONDS) / 1000.0;
  }

  private static String kindOf(BasicFileAttributes entry) {
    if (entry.isSymbolicLink()) return "l";
    return entry.isDirectory() ? "d" : entry.isRegularFile() ? "f" : "o";
  }

  private static Object list(Path folder) throws IOException {
    List<Object> out = new ArrayList<>();
    try (DirectoryStream<Path> entries = Files.newDirectoryStream(folder)) {
      for (Path entry : entries) {
        try {
          BasicFileAttributes attributes = Files.readAttributes(
              entry, BasicFileAttributes.class, LinkOption.NOFOLLOW_LINKS);
          out.add(List.of(entry.getFileName().toString(), kindOf(attributes)));
        } catch (NoSuchFileException gone) {
          // Zwischen Auflisten und Ansehen gelöscht.
        }
      }
    }
    return out;
  }

  /** Base64, oder bei großen Dateien nur die Größe; siehe {@link #INLINE_LIMIT}. */
  private static Object read(Path file) throws Exception {
    long size = Files.size(file);
    if (Files.isDirectory(file)) throw new HostException("EISDIR", "Is a directory: " + file);
    if (size > INLINE_LIMIT) return Map.of("size", size);
    return Base64.getEncoder().encodeToString(Files.readAllBytes(file));
  }

  private static Object readPart(Path file, long offset, int length) throws IOException {
    ByteBuffer buffer = ByteBuffer.allocate(length);
    try (FileChannel channel = FileChannel.open(file, StandardOpenOption.READ)) {
      while (buffer.hasRemaining() && channel.read(buffer, offset + buffer.position()) > 0) {
        // Bis der Puffer voll oder die Datei zu Ende ist.
      }
    }
    buffer.flip();
    byte[] bytes = new byte[buffer.remaining()];
    buffer.get(bytes);
    return Base64.getEncoder().encodeToString(bytes);
  }

  /** `new` legt an und scheitert an einer vorhandenen Datei, `append` hängt an. */
  private static Object write(Path file, String mode, byte[] data) throws IOException {
    OpenOption[] options = switch (mode) {
      case "new" -> new OpenOption[] {StandardOpenOption.WRITE, StandardOpenOption.CREATE_NEW};
      case "append" -> new OpenOption[] {
        StandardOpenOption.WRITE, StandardOpenOption.CREATE, StandardOpenOption.APPEND,
      };
      default -> new OpenOption[] {
        StandardOpenOption.WRITE, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING,
      };
    };
    try (FileChannel channel = FileChannel.open(file, options)) {
      ByteBuffer buffer = ByteBuffer.wrap(data);
      while (buffer.hasRemaining()) channel.write(buffer);
    }
    return null;
  }

  private static Object sync(Path file) throws IOException {
    try (FileChannel channel = FileChannel.open(file, StandardOpenOption.WRITE)) {
      channel.force(true);
    }
    return null;
  }

  /** Der gemeinsame Speicher kennt keine Rechte und lehnt den Aufruf ab; dann bleibt es dabei. */
  private static Object chmod(Path file, int mode) {
    try {
      Files.setAttribute(file, "unix:mode", mode);
    } catch (IOException | RuntimeException ignored) {
      // Siehe oben.
    }
    return null;
  }

  private static Object mkdir(Path folder, boolean recursive) throws IOException {
    if (recursive) Files.createDirectories(folder);
    else Files.createDirectory(folder);
    return null;
  }

  /** `file`, `folder` (nur leer) oder `tree`. Links löscht Java selbst, nie ihr Ziel. */
  private static Object remove(Path target, String what) throws IOException {
    boolean isFolder = Files.isDirectory(target, LinkOption.NOFOLLOW_LINKS);
    if (what.equals("folder") && !isFolder) throw new NotDirectoryException(target.toString());
    if (what.equals("file") && isFolder) throw new IOException("Is a directory: " + target);
    if (!what.equals("tree") || !isFolder) {
      Files.delete(target);
      return null;
    }
    Files.walkFileTree(target, new SimpleFileVisitor<>() {
      @Override
      public FileVisitResult visitFile(Path file, BasicFileAttributes attributes) throws IOException {
        Files.delete(file);
        return FileVisitResult.CONTINUE;
      }

      @Override
      public FileVisitResult postVisitDirectory(Path folder, IOException error) throws IOException {
        if (error != null) throw error;
        Files.delete(folder);
        return FileVisitResult.CONTINUE;
      }
    });
    return null;
  }

  /**
   * Zeile je Eintrag unter `folder`: Art, Änderungszeit, Größe, Pfad ab `root`. Als Text, weil große
   * Vaults Tausende Einträge haben. Links bleiben Einträge und werden nicht verfolgt.
   */
  private static Object scan(Path root, String folder, boolean recursive) throws IOException {
    StringBuilder out = new StringBuilder();
    Path start = folder.isEmpty() ? root : root.resolve(folder);
    Files.walkFileTree(start, Set.of(), recursive ? Integer.MAX_VALUE : 1, new SimpleFileVisitor<>() {
      @Override
      public FileVisitResult preVisitDirectory(Path path, BasicFileAttributes attributes) {
        if (path.equals(start)) return FileVisitResult.CONTINUE;
        if (!isWatched(path)) return FileVisitResult.SKIP_SUBTREE;
        add(path, attributes);
        return FileVisitResult.CONTINUE;
      }

      @Override
      public FileVisitResult visitFile(Path path, BasicFileAttributes attributes) {
        // Unterhalb der erlaubten Tiefe kommen auch Ordner hier an.
        if (isWatched(path)) add(path, attributes);
        return FileVisitResult.CONTINUE;
      }

      @Override
      public FileVisitResult visitFileFailed(Path path, IOException error) throws IOException {
        if (path.equals(start)) throw error;
        return FileVisitResult.CONTINUE;
      }

      private void add(Path path, BasicFileAttributes attributes) {
        String relative = root.relativize(path).toString();
        if (relative.indexOf('\n') >= 0) return;
        out.append(kindOf(attributes)).append('\t')
            .append(attributes.lastModifiedTime().toMillis()).append('\t')
            .append(attributes.isDirectory() ? 0 : attributes.size()).append('\t')
            .append(relative).append('\n');
      }
    });
    return out.toString();
  }
}

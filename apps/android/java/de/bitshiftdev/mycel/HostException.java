package de.bitshiftdev.mycel;

import java.io.IOException;
import java.nio.file.AccessDeniedException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.DirectoryNotEmptyException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.FileSystemException;
import java.nio.file.FileSystemLoopException;
import java.nio.file.NoSuchFileException;
import java.nio.file.NotDirectoryException;
import java.nio.file.NotLinkException;

/** Ein Fehler mit dem Code, den Node für denselben Fall nennt; danach richtet sich `libs/host`. */
final class HostException extends Exception {
  final String code;

  HostException(String code, String message) {
    super(message);
    this.code = code;
  }

  static HostException of(Throwable error) {
    if (error instanceof HostException known) return known;
    String message = error.getMessage() == null ? error.toString() : error.getMessage();
    String code = codeOf(error, message);
    // Java nennt bei Dateifehlern oft nur den Pfad, Node stellt den Code voran.
    if (error instanceof FileSystemException) message = code + ": " + message;
    return new HostException(code, message);
  }

  private static String codeOf(Throwable error, String message) {
    if (error instanceof NoSuchFileException) return "ENOENT";
    if (error instanceof FileAlreadyExistsException) return "EEXIST";
    if (error instanceof DirectoryNotEmptyException) return "ENOTEMPTY";
    if (error instanceof NotDirectoryException) return "ENOTDIR";
    if (error instanceof FileSystemLoopException) return "ELOOP";
    if (error instanceof NotLinkException) return "EINVAL";
    if (error instanceof AtomicMoveNotSupportedException) return "EXDEV";
    if (error instanceof AccessDeniedException) return "EACCES";
    if (error instanceof InterruptedException) return "ABORT_ERR";
    if (!(error instanceof IOException)) return "EINVAL";
    // Den Rest nennt Java nur im Text, mit den Worten des Systems.
    String[][] known = {
      {"No such file", "ENOENT"},
      {"Not a directory", "ENOTDIR"},
      {"Is a directory", "EISDIR"},
      {"Operation not permitted", "EPERM"},
      {"Permission denied", "EACCES"},
      {"No space left", "ENOSPC"},
      {"Read-only file system", "EROFS"},
      {"Too many levels of symbolic links", "ELOOP"},
      {"Directory not empty", "ENOTEMPTY"},
      {"Invalid cross-device link", "EXDEV"},
      {"File name too long", "ENAMETOOLONG"},
      {"Device or resource busy", "EBUSY"},
      {"Invalid argument", "EINVAL"},
    };
    for (String[] entry : known) if (message.contains(entry[0])) return entry[1];
    return "EIO";
  }
}

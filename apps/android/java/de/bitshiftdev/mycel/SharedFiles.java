package de.bitshiftdev.mycel;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileNotFoundException;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Reicht einzelne Dateien an andere Apps, und nur die, die der Nutzer dort öffnet oder teilt. */
public final class SharedFiles extends ContentProvider {
  static final String AUTHORITY = "de.bitshiftdev.mycel.files";
  private static final Map<String, File> SHARED = new ConcurrentHashMap<>();

  static Uri uriFor(File file) {
    String id = UUID.randomUUID().toString();
    SHARED.put(id, file);
    return new Uri.Builder().scheme("content").authority(AUTHORITY)
        .appendPath(id).appendPath(file.getName()).build();
  }

  static String typeOf(String name) {
    String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
    if (type != null) return type;
    return extension.equals("md") ? "text/markdown" : "application/octet-stream";
  }

  private static File fileOf(Uri uri) throws FileNotFoundException {
    File file = uri.getPathSegments().isEmpty() ? null : SHARED.get(uri.getPathSegments().get(0));
    if (file == null) throw new FileNotFoundException(uri.toString());
    return file;
  }

  @Override
  public boolean onCreate() {
    return true;
  }

  @Override
  public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    return ParcelFileDescriptor.open(fileOf(uri), ParcelFileDescriptor.parseMode(mode));
  }

  @Override
  public String getType(Uri uri) {
    return typeOf(String.valueOf(uri.getLastPathSegment()));
  }

  @Override
  public Cursor query(Uri uri, String[] columns, String where, String[] values, String order) {
    MatrixCursor cursor =
        new MatrixCursor(new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
    try {
      File file = fileOf(uri);
      cursor.addRow(new Object[] {file.getName(), file.length()});
    } catch (FileNotFoundException gone) {
      // Eine leere Antwort heißt: gibt es nicht.
    }
    return cursor;
  }

  @Override
  public Uri insert(Uri uri, ContentValues values) {
    throw new UnsupportedOperationException();
  }

  @Override
  public int delete(Uri uri, String where, String[] values) {
    throw new UnsupportedOperationException();
  }

  @Override
  public int update(Uri uri, ContentValues values, String where, String[] arguments) {
    throw new UnsupportedOperationException();
  }
}

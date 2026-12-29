package de.bitshiftdev.mycel;

import java.util.Map;

/** Schreibt Antworten an die Oberfläche. `org.json` gibt es nur auf Android, nicht in den Tests. */
final class Json {
  private Json() {}

  /** Fertiges JSON, das {@link #write} unverändert übernimmt. */
  record Raw(String text) {}

  static String of(Object value) {
    StringBuilder out = new StringBuilder();
    write(out, value);
    return out.toString();
  }

  static void write(StringBuilder out, Object value) {
    if (value == null) out.append("null");
    else if (value instanceof Raw raw) out.append(raw.text());
    else if (value instanceof Boolean || value instanceof Number) out.append(value);
    else if (value instanceof Map<?, ?> map) {
      out.append('{');
      String separator = "";
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        out.append(separator);
        quote(out, String.valueOf(entry.getKey()));
        out.append(':');
        write(out, entry.getValue());
        separator = ",";
      }
      out.append('}');
    } else if (value instanceof Iterable<?> list) {
      out.append('[');
      String separator = "";
      for (Object item : list) {
        out.append(separator);
        write(out, item);
        separator = ",";
      }
      out.append(']');
    } else quote(out, value.toString());
  }

  private static void quote(StringBuilder out, String text) {
    out.append('"');
    for (int index = 0; index < text.length(); index++) {
      char c = text.charAt(index);
      switch (c) {
        case '"' -> out.append("\\\"");
        case '\\' -> out.append("\\\\");
        case '\n' -> out.append("\\n");
        case '\r' -> out.append("\\r");
        case '\t' -> out.append("\\t");
        default -> {
          // Zeilentrenner und halbe Zeichen kämen im Skript der WebView nicht heil an.
          if (c < 0x20 || c == 0x2028 || c == 0x2029 || Character.isSurrogate(c)) {
            out.append(String.format("\\u%04x", (int) c));
          } else out.append(c);
        }
      }
    }
    out.append('"');
  }
}

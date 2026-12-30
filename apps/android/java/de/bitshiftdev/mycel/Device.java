package de.bitshiftdev.mycel;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Environment;
import android.os.LocaleList;
import android.provider.Settings;
import android.system.ErrnoException;
import android.system.Os;
import android.webkit.WebView;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Was Gerät und Paket über sich wissen, und die Umgebung für das mitgelieferte Git. */
final class Device {
  private Device() {}

  static Map<String, Object> info(Context context) throws Exception {
    PackageInfo self =
        context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
    PackageInfo web = WebView.getCurrentWebViewPackage();
    List<String> languages = new ArrayList<>();
    LocaleList locales = context.getResources().getConfiguration().getLocales();
    for (int index = 0; index < locales.size(); index++) {
      languages.add(locales.get(index).toLanguageTag());
    }
    String name = Settings.Global.getString(context.getContentResolver(), "device_name");
    Map<String, Object> info = new LinkedHashMap<>();
    info.put("version", self.versionName);
    info.put("chrome", web == null ? "" : web.versionName);
    info.put("arch", Build.SUPPORTED_ABIS[0].equals("arm64-v8a") ? "arm64" : "x64");
    info.put("osVersion", Build.VERSION.RELEASE);
    info.put("device", name == null || name.isBlank() ? Build.MODEL : name);
    info.put("languages", languages);
    info.put("profile", new File(context.getFilesDir(), "profile").getPath());
    info.put("environment", gitEnvironment(context));
    info.put("vaultBase", "https://" + Site.VAULT_HOST);
    info.put("isRelease", !isDebuggable(context));
    info.put("fontScale", context.getResources().getConfiguration().fontScale);
    return info;
  }

  static boolean isDebuggable(Context context) {
    return (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
  }

  static int webViewVersion() {
    PackageInfo web = WebView.getCurrentWebViewPackage();
    try {
      return web == null ? 0 : Integer.parseInt(web.versionName.split("\\.")[0]);
    } catch (NumberFormatException unusual) {
      return Integer.MAX_VALUE;
    }
  }

  /** Programme darf eine App nur aus dem Ordner starten, in den Android ihr Paket auspackt. */
  static File git(Context context) {
    return new File(context.getApplicationInfo().nativeLibraryDir, "libgit.so");
  }

  private static Map<String, String> gitEnvironment(Context context)
      throws IOException, ErrnoException {
    File home = new File(context.getFilesDir(), "git");
    File core = new File(home, "core");
    core.mkdirs();
    String libraries = context.getApplicationInfo().nativeLibraryDir;
    // Der Ordner des Pakets heißt nach jedem Update anders, deshalb jedes Mal neu.
    link(libraries + "/libgit.so", new File(core, "git"));
    link(libraries + "/libgit-remote-http.so", new File(core, "git-remote-http"));
    link(libraries + "/libgit-remote-http.so", new File(core, "git-remote-https"));
    File config = new File(home, "config");
    Files.write(config.toPath(), GIT_CONFIG.getBytes(StandardCharsets.UTF_8));
    File updated = new File("/apex/com.android.conscrypt/cacerts");
    Map<String, String> environment = new LinkedHashMap<>();
    environment.put("HOME", home.getPath());
    environment.put("PATH", core.getPath() + ":/system/bin");
    environment.put("TMPDIR", context.getCacheDir().getPath());
    environment.put("GIT_EXEC_PATH", core.getPath());
    environment.put("GIT_CONFIG_GLOBAL", config.getPath());
    environment.put("GIT_CONFIG_NOSYSTEM", "1");
    environment.put("GIT_TEMPLATE_DIR", "");
    environment.put("GIT_SSL_CAPATH",
        updated.isDirectory() ? updated.getPath() : "/system/etc/security/cacerts");
    return environment;
  }

  /**
   * Dateien im gemeinsamen Speicher gehören für Git einem anderen Nutzer; geöffnet hat den Ordner
   * aber der Nutzer selbst. Ihre Nebenangaben ändern sich ohne Anlass, und Aufräumen im Hintergrund
   * überlebte das Beenden der App nicht.
   */
  private static final String GIT_CONFIG = """
      [safe]
      	directory = *
      [core]
      	trustctime = false
      	checkStat = minimal
      [gc]
      	autoDetach = false
      [maintenance]
      	autoDetach = false
      [pack]
      	windowMemory = 64m
      	threads = 2
      """;

  private static void link(String target, File link) throws ErrnoException {
    link.delete();
    Os.symlink(target, link.getPath());
  }

  /** Ordner hinter einer Kennung wie `primary:Documents/Notizen`; `null` bei Cloud-Speichern. */
  static String folderOf(String documentId) {
    String[] parts = documentId.split(":", 2);
    String inside = parts.length > 1 ? parts[1] : "";
    File volume = parts[0].equals("primary")
        ? Environment.getExternalStorageDirectory()
        : new File("/storage", parts[0]);
    File folder = new File(volume, inside);
    return folder.isDirectory() ? folder.getPath() : null;
  }
}

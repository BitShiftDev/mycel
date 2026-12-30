package de.bitshiftdev.mycel;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;
import java.io.File;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;

/**
 * Das einzige Fenster der App: eine WebView mit derselben Oberfläche wie auf dem Desktop. Dateien,
 * Netz und Git erreicht sie über {@link Host}, alles Übrige von Android über {@link #run}.
 */
public final class MainActivity extends Activity implements Host.System {
  private static final String TAG = "Mycel";
  private static final String START = "https://" + Site.APP_HOST + "/";
  private static final int CHOOSE_FOLDER = 1;
  private static final int ALLOW_FILES = 2;
  private static final int CHOOSE_FILE = 3;
  /** Ältere Browser kennen Teile von CSS und JavaScript nicht, die die Oberfläche braucht. */
  private static final int OLDEST_WEB_VIEW = 119;

  private final List<String> waitingMessages = new ArrayList<>();
  private WebView web;
  private Host host;
  private Site site;
  private FolderWatch folders;
  private Host.Reply folderReply;
  private ValueCallback<Uri[]> fileReply;
  private WebChromeClient.CustomViewCallback fullScreenEnd;
  private View fullScreen;
  private boolean isKeyboardOpen;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    if (Device.webViewVersion() < OLDEST_WEB_VIEW) {
      setContentView(R.layout.outdated);
      return;
    }
    String token = newToken();
    site = new Site(path -> getAssets().open("www/" + path), token);
    folders = new FolderWatch(list -> host.tell("changed", list));
    host = new Host(token, getCacheDir(), Device.git(this), site, this, this::send);
    if (Build.VERSION.SDK_INT >= 33) {
      getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
          OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
    }
    web = createWebView();
    setContentView(web);
    web.loadUrl(START);
  }

  private static String newToken() {
    byte[] bytes = new byte[32];
    new SecureRandom().nextBytes(bytes);
    StringBuilder out = new StringBuilder();
    for (byte part : bytes) out.append(String.format("%02x", part));
    return out.toString();
  }

  private WebView createWebView() {
    WebView view = new WebView(this);
    WebView.setWebContentsDebuggingEnabled(Device.isDebuggable(this));
    view.setBackgroundColor(getColor(R.color.background));
    WebSettings settings = view.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setMediaPlaybackRequiresUserGesture(false);
    // Sonst wüchse mit der Schriftgröße von Android nur der Text; die Seite rechnet selbst um.
    settings.setTextZoom(100);
    // Bilder mit `http://` in Notizen zeigt auch der Desktop.
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
    view.addJavascriptInterface(new Bridge(), "MycelNative");
    view.setOnApplyWindowInsetsListener((target, insets) -> {
      boolean isOpen = insets.isVisible(WindowInsets.Type.ime());
      if (isOpen != isKeyboardOpen) host.tell("keyboard", isOpen);
      isKeyboardOpen = isOpen;
      return target.onApplyWindowInsets(insets);
    });
    view.setWebViewClient(new Pages());
    view.setWebChromeClient(new Chrome());
    return view;
  }

  /** Was die Seite aufrufen kann. Ohne den Schlüssel aus `index.html` tut es nichts. */
  private final class Bridge {
    @JavascriptInterface
    public void call(String token, int id, String op, String packed) {
      host.call(token, id, op, packed);
    }
  }

  /** Sammelt, was in kurzer Zeit zusammenkommt; das Einlesen eines Vaults fragt tausendfach. */
  private void send(String json) {
    synchronized (waitingMessages) {
      waitingMessages.add(json);
      if (waitingMessages.size() > 1) return;
    }
    runOnUiThread(() -> {
      String messages;
      synchronized (waitingMessages) {
        messages = String.join(",", waitingMessages);
        waitingMessages.clear();
      }
      if (web != null) web.evaluateJavascript("mycelReceive([" + messages + "])", null);
    });
  }

  @Override
  public boolean run(String op, String[] a, Host.Reply reply) throws Exception {
    switch (op) {
      case "start" -> reply.done(Device.info(this));
      case "encrypt" -> reply.done(Keys.encrypt(a[0]));
      case "decrypt" -> reply.done(Keys.decrypt(a[0]));
      case "watch" -> {
        folders.add(a[0].split("\n"));
        reply.done(null);
      }
      case "unwatch" -> {
        folders.clear();
        reply.done(null);
      }
      case "choose" -> runOnUiThread(() -> chooseFolder(reply));
      case "openFile" -> runOnUiThread(() -> reply.done(show(Intent.ACTION_VIEW, a[0])));
      case "share" -> runOnUiThread(() -> reply.done(show(Intent.ACTION_SEND, a[0])));
      case "openUrl" -> runOnUiThread(() -> reply.done(openUrl(Uri.parse(a[0]))));
      case "barColors" -> runOnUiThread(() -> {
        colorBars(a[0], a[1]);
        reply.done(null);
      });
      case "leave" -> runOnUiThread(() -> {
        moveTaskToBack(true);
        reply.done(null);
      });
      case "restart" -> runOnUiThread(this::recreate);
      default -> {
        return false;
      }
    }
    return true;
  }

  // --- Ordner wählen ---------------------------------------------------------------------------

  /**
   * Ein Vault ist ein gewöhnlicher Ordner, den auch andere Apps und Git lesen. Dafür braucht Mycel
   * den Zugriff auf alle Dateien; gefragt wird erst, wenn es einen Ordner öffnen soll.
   */
  private void chooseFolder(Host.Reply reply) {
    if (folderReply != null) folderReply.done(null);
    folderReply = reply;
    if (Environment.isExternalStorageManager()) {
      startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), CHOOSE_FOLDER);
      return;
    }
    new android.app.AlertDialog.Builder(this)
        .setTitle(R.string.files_title)
        .setMessage(R.string.files_message)
        .setPositiveButton(R.string.files_allow, (dialog, button) -> askForFiles())
        .setNegativeButton(android.R.string.cancel, (dialog, button) -> answerFolder(null))
        .setOnCancelListener(dialog -> answerFolder(null))
        .show();
  }

  private void askForFiles() {
    Uri self = Uri.parse("package:" + getPackageName());
    try {
      startActivityForResult(
          new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, self), ALLOW_FILES);
    } catch (ActivityNotFoundException missing) {
      startActivityForResult(
          new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION), ALLOW_FILES);
    }
  }

  private void answerFolder(String folder) {
    Host.Reply reply = folderReply;
    folderReply = null;
    if (reply != null) reply.done(folder);
  }

  @Override
  protected void onActivityResult(int request, int result, Intent data) {
    if (request == CHOOSE_FILE) {
      if (fileReply != null) {
        fileReply.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
      }
      fileReply = null;
    } else if (request == ALLOW_FILES) {
      if (Environment.isExternalStorageManager() && folderReply != null) chooseFolder(takeReply());
      else answerFolder(null);
    } else if (request == CHOOSE_FOLDER) {
      if (data == null || data.getData() == null) {
        answerFolder(null);
        return;
      }
      String folder = Device.folderOf(DocumentsContract.getTreeDocumentId(data.getData()));
      if (folder != null) answerFolder(folder);
      else if (folderReply != null) {
        takeReply().failed(new HostException("EINVAL", getString(R.string.folder_elsewhere)));
      }
    }
  }

  private Host.Reply takeReply() {
    Host.Reply reply = folderReply;
    folderReply = null;
    return reply;
  }

  // --- Andere Apps -----------------------------------------------------------------------------

  /** Leer bei Erfolg, sonst der Grund, wie `shell.openPath` auf dem Desktop. */
  private String show(String action, String path) {
    File file = new File(path);
    Uri uri = SharedFiles.uriFor(file);
    String type = SharedFiles.typeOf(file.getName());
    int grant = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    Intent intent = new Intent(action);
    if (action.equals(Intent.ACTION_SEND)) {
      intent.setType(type).putExtra(Intent.EXTRA_STREAM, uri);
      intent.setClipData(android.content.ClipData.newRawUri(file.getName(), uri));
      grant = Intent.FLAG_GRANT_READ_URI_PERMISSION;
    } else intent.setDataAndType(uri, type);
    return launch(Intent.createChooser(intent.addFlags(grant), null).addFlags(grant));
  }

  private String openUrl(Uri uri) {
    String scheme = String.valueOf(uri.getScheme());
    if (!List.of("https", "http", "mailto", "tel").contains(scheme)) return scheme;
    return launch(new Intent(Intent.ACTION_VIEW, uri));
  }

  private String launch(Intent intent) {
    try {
      startActivity(intent);
      return "";
    } catch (ActivityNotFoundException missing) {
      return getString(R.string.no_app);
    }
  }

  // --- Fenster ---------------------------------------------------------------------------------

  private void colorBars(String background, String symbols) {
    int color = Color.parseColor(background);
    getWindow().setStatusBarColor(color);
    getWindow().setNavigationBarColor(color);
    web.setBackgroundColor(color);
    int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
    boolean isDarkText = Color.luminance(Color.parseColor(symbols)) < 0.5;
    WindowInsetsController bars = getWindow().getInsetsController();
    if (bars != null) bars.setSystemBarsAppearance(isDarkText ? dark : 0, dark);
  }

  private void goBack() {
    if (fullScreen != null) web.getWebChromeClient().onHideCustomView();
    else if (host == null) finish();
    else host.tell("back", null);
  }

  @Override
  @SuppressWarnings("deprecation")
  public void onBackPressed() {
    goBack();
  }

  @Override
  public void onConfigurationChanged(Configuration changed) {
    super.onConfigurationChanged(changed);
    if (host != null) host.tell("fontScale", changed.fontScale);
  }

  @Override
  protected void onPause() {
    super.onPause();
    if (host != null) host.tell("pause", null);
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (host != null) host.tell("resume", null);
  }

  @Override
  protected void onDestroy() {
    super.onDestroy();
    if (folders != null) folders.clear();
    if (host != null) host.close();
    if (web != null) web.destroy();
    web = null;
  }

  private final class Pages extends WebViewClient {
    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
      Uri uri = request.getUrl();
      String name = String.valueOf(uri.getHost());
      if (!name.equals(Site.APP_HOST) && !name.equals(Site.VAULT_HOST)) return null;
      String range = null;
      for (var header : request.getRequestHeaders().entrySet()) {
        if (header.getKey().equalsIgnoreCase("Range")) range = header.getValue();
      }
      Site.Answer answer =
          site.answer(name, uri.getEncodedPath(), range, request.isForMainFrame());
      String[] type = answer.type().split("; charset=");
      return new WebResourceResponse(type[0], type.length > 1 ? type[1] : null, answer.status(),
          answer.reason(), answer.headers(), answer.body());
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
      Uri uri = request.getUrl();
      if (!request.isForMainFrame() || uri.toString().equals(START)) return false;
      // In diesem Fenster lädt nie etwas anderes als Mycel: Es hätte die Brücke vor sich.
      openUrl(uri);
      return true;
    }

    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
      Log.e(TAG, "Oberfläche beendet, Absturz: " + detail.didCrash());
      web = null;
      view.destroy();
      recreate();
      return true;
    }
  }

  private final class Chrome extends WebChromeClient {
    @Override
    public boolean onConsoleMessage(ConsoleMessage message) {
      if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.e(TAG, message.message());
      return true;
    }

    @Override
    public boolean onShowFileChooser(
        WebView view, ValueCallback<Uri[]> reply, FileChooserParams parameters) {
      if (fileReply != null) fileReply.onReceiveValue(null);
      fileReply = reply;
      try {
        startActivityForResult(parameters.createIntent(), CHOOSE_FILE);
        return true;
      } catch (ActivityNotFoundException missing) {
        fileReply = null;
        return false;
      }
    }

    @Override
    public void onShowCustomView(View view, CustomViewCallback callback) {
      fullScreen = view;
      fullScreenEnd = callback;
      setContentView(view);
    }

    @Override
    public void onHideCustomView() {
      if (fullScreen == null) return;
      fullScreen = null;
      setContentView(web);
      fullScreenEnd.onCustomViewHidden();
    }
  }
}

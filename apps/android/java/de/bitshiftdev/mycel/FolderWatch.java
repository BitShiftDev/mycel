package de.bitshiftdev.mycel;

import android.os.FileObserver;
import java.io.File;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Timer;
import java.util.TimerTask;

/** Meldet gebündelt, in welchen Ordnern sich etwas geändert hat; was, vergleicht `folder-watch.ts`. */
final class FolderWatch {
  private static final int EVENTS = FileObserver.CREATE | FileObserver.CLOSE_WRITE
      | FileObserver.DELETE | FileObserver.MOVED_FROM | FileObserver.MOVED_TO;
  private static final long BUNDLE_MS = 250;

  interface Listener {
    void changed(List<String> folders);
  }

  private final Map<String, FileObserver> observers = new HashMap<>();
  private final Set<String> changed = new LinkedHashSet<>();
  private final Timer timer = new Timer("folder-watch", true);
  private final Listener listener;

  FolderWatch(Listener listener) {
    this.listener = listener;
  }

  synchronized void add(String[] folders) {
    for (String folder : folders) {
      FileObserver old = observers.remove(folder);
      if (old != null) old.stopWatching();
      FileObserver observer = new FileObserver(new File(folder), EVENTS) {
        @Override
        public void onEvent(int event, String name) {
          // Zwischendateien beim Speichern (`atomic-write.ts`) kündigen nur die eigentliche an.
          if (name != null && !name.startsWith(".")) report(folder);
        }
      };
      observer.startWatching();
      observers.put(folder, observer);
    }
  }

  synchronized void clear() {
    for (FileObserver observer : observers.values()) observer.stopWatching();
    observers.clear();
    changed.clear();
  }

  private synchronized void report(String folder) {
    changed.add(folder);
    if (changed.size() > 1) return;
    timer.schedule(new TimerTask() {
      @Override
      public void run() {
        List<String> folders;
        synchronized (FolderWatch.this) {
          folders = new ArrayList<>(changed);
          changed.clear();
        }
        if (!folders.isEmpty()) listener.changed(folders);
      }
    }, BUNDLE_MS);
  }
}

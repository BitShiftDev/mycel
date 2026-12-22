import { computed, effect, inject, Service, signal } from '@angular/core';
import { entryLabel } from '@mycel/api-v2';
import type { VaultFile } from '@mycel/core';
import { SubjectCalendar } from '../calendar/subject-calendar';
import { fileIcon } from '../folder-page/file-icon';
import { lessonNotePath, localDay } from '../folder-page/folder-content';
import { collectPlaces } from '../inbox/filing-places';
import { findInboxFolder } from '../inbox/inbox-folder';
import { VaultSession } from '../session/vault-session';
import { buildMap, collectRelations, type MapData, type Relations } from './map-content';

/** Änderungen beim Tippen und beim Kopieren von Ordnern kommen in Serie und zählen einmal. */
const SETTLE_MS = 300;
const NO_LESSONS: readonly (readonly string[])[] = [];

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Was die Karte über eine Datei zeigt. */
export interface MapLabel {
  readonly name: string;
  /** Endung, außer bei Notizen. */
  readonly tag: string;
}

/**
 * Verbindungen im ganzen Vault für die Karte und die kleine Karte im Umfeld: Links in beide
 * Richtungen und Unterlagen desselben Termins. Ein Skript als PDF verlinkt nirgendwohin, gehört aber
 * zur Mitschrift daneben. Bilder fehlen, sie gehören fast immer zu genau einer Notiz.
 */
@Service()
export class MapRelations {
  private readonly session = inject(VaultSession);
  private readonly calendar = inject(SubjectCalendar);
  private readonly version = signal(0);
  private readonly visibilityVersion = signal(0);
  private readonly lessons = signal(NO_LESSONS);

  /**
   * Die Datei, um die es gerade geht: die im aktiven Tab, sonst die zuletzt aktive. Die Karte
   * selbst und Seiten wie „Heute“ haben keine.
   */
  readonly activePath = computed(() => {
    this.session.treeVersion();
    const path = this.session.layout()?.activeFile ?? this.session.lastActiveFile();
    return (path && this.session.vault()?.getFile(path)?.path) || null;
  });

  readonly relations = computed<Relations>(() => {
    this.version();
    this.visibilityVersion();
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    if (!vault || !metadataCache) return new Map();
    const isVisible = this.session.workbench()?.fileVisibility.filter() ?? (() => true);
    return collectRelations({
      resolvedLinks: metadataCache.resolvedLinks,
      lessons: this.lessons(),
      isShown: (path) => {
        const file = vault.getFile(path);
        return file !== null && isVisible(file) && !isImage(file);
      },
    });
  });

  constructor() {
    effect((onCleanup) => {
      this.session.treeVersion();
      this.session.metadataVersion();
      const wait = setTimeout(() => this.version.update((count) => count + 1), SETTLE_MS);
      onCleanup(() => clearTimeout(wait));
    });
    effect((onCleanup) => {
      const visibility = this.session.workbench()?.fileVisibility;
      const stop = visibility?.onChange(() => this.visibilityVersion.update((count) => count + 1));
      onCleanup(() => stop?.());
    });
    effect((onCleanup) => {
      this.session.vault();
      this.lessonNotes();
      this.calendar.version();
      let current = true;
      const wait = setTimeout(() => void this.loadLessons(() => current), 0);
      onCleanup(() => {
        current = false;
        clearTimeout(wait);
      });
    });
  }

  /** Die Umgebung einer Datei; `limit` sagt, wie viel davon. */
  around(center: string, limit: (path: string, level: number) => number): MapData {
    return buildMap(this.relations(), center, {
      limit,
      // Nach Ordnern, damit zusammensteht, was zusammengehört.
      compare: (a, b) => collator.compare(folderOf(a), folderOf(b)) || collator.compare(a, b),
      changed: (path) => this.session.vault()?.getFile(path)?.stat.mtime ?? 0,
    });
  }

  label(path: string): MapLabel {
    const file = this.session.vault()?.getFile(path);
    if (!file) return { name: path, tag: '' };
    return file.extension === 'md'
      ? { name: entryLabel(file), tag: '' }
      : { name: file.basename, tag: file.extension };
  }

  /** Ändert sich mit dem Dateibaum und mit jeder `Termine.md`; nur davon hängen Termine ab. */
  private readonly lessonNotes = computed(() => {
    this.version();
    const vault = this.session.vault();
    const notes = (vault?.markdownFiles() ?? []).filter(
      (file) => file.parent && file.path === lessonNotePath(file.parent),
    );
    return [
      this.session.treeVersion(),
      ...notes.map(({ path, stat }) => `${path}:${stat.mtime}`),
    ].join('\n');
  });

  private async loadLessons(isCurrent: () => boolean): Promise<void> {
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    if (!vault || !metadataCache) return;
    const inbox = findInboxFolder(vault);
    const calendar = await this.calendar.dates();
    const today = localDay();
    const { modules } = await collectPlaces({ vault, metadataCache, inbox, today, calendar });
    if (!isCurrent()) return;
    this.lessons.set(
      modules.flatMap(({ plan }) =>
        (plan?.lessons ?? []).map(({ files }) =>
          Object.values(files).flatMap((kind) => kind.map(({ path }) => path)),
        ),
      ),
    );
  }
}

function isImage(file: VaultFile): boolean {
  return fileIcon(file.extension.toLowerCase()) === 'image';
}

function folderOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/') + 1);
}

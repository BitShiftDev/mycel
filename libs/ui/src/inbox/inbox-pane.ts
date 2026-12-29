import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  ViewEncapsulation,
} from '@angular/core';
import { Menu } from '@mycel/api-v2';
import { deviceKind, type VaultFile } from '@mycel/core';
import { prepareFiling, type FilingSuggestion, type LessonPlan } from '@mycel/core/lessons';
import { formatNumber, newVaultWords, t } from '@mycel/i18n';
import { SubjectCalendar } from '../calendar/subject-calendar';
import {
  fileIcon,
  filesUnder,
  kindName,
  lessonNoteTitle,
  localDay,
} from '../folder-page/folder-content';
import { Icon } from '../icons/icon';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { collectPlaces, lessonNotesStamp } from './filing-places';
import { InboxActions, targetPath, type Filing } from './inbox-actions';
import { findInboxFolder } from './inbox-folder';
import { carriesFiles, droppedFiles } from './dropped-files';

/** Längere Listen zeigen den Rest erst auf Wunsch. */
const MAX_ROWS = 100;
/** Mehrere Änderungen kurz nacheinander, etwa beim Ablegen vieler Dateien, zählen einmal. */
const SETTLE_MS = 60;

/** Der vorgeschlagene Ort in Worten. */
interface Place {
  readonly label: string;
  /** Der Weg dorthin, wenn ihn das Label nicht schon sagt. */
  readonly path: string;
  /** Woran Mycel den Ort erkennt und was beim Ablegen sonst noch geschieht. */
  readonly notes: readonly string[];
}

interface Row {
  readonly file: VaultFile;
  readonly icon: string;
  readonly size: string;
  readonly place: Place | null;
  readonly filing: Filing | null;
}

/** Aufbereitete Orte; `suggest` urteilt je Datei. */
interface Places {
  readonly suggest: (file: VaultFile) => FilingSuggestion | null;
  readonly plans: ReadonlyMap<string, LessonPlan | null>;
}

/**
 * Inhalt des Eingangs: Ablagefläche und je Datei der Vorschlag, wohin sie gehört. Die Vorschläge
 * entstehen neu, sobald sich Ordner, Dateien oder eine `Termine.md` ändern.
 */
@Component({
  selector: 'my-inbox-pane',
  imports: [Icon],
  templateUrl: './inbox-pane.html',
  styleUrl: './inbox-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-inbox' },
})
export class InboxPane {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly actions = inject(InboxActions);
  private readonly calendar = inject(SubjectCalendar);

  protected readonly dropText = deviceKind() === 'desktop' ? 'inbox.drop' : 'mobile.addFiles';
  protected readonly isBusy = this.actions.busy;
  protected readonly isOver = signal(false);
  protected readonly showsAll = signal(false);
  private readonly places = signal<Places | null>(null);
  protected readonly isReady = computed(() => this.places() !== null);

  private readonly folder = computed(() => {
    this.session.treeVersion();
    const vault = this.session.vault();
    return vault ? findInboxFolder(vault) : null;
  });
  protected readonly folderName = computed(
    () => this.folder()?.name ?? newVaultWords().inboxFolder,
  );

  /** Auch Dateien, die der Dateibaum ausblendet: Im Eingang soll nichts liegen bleiben. */
  private readonly files = computed(() => {
    this.session.treeVersion();
    const folder = this.folder();
    return folder ? filesUnder(folder, () => true) : [];
  });

  private readonly allRows = computed<readonly Row[]>(() => {
    const places = this.places();
    return this.files().map((file) => this.rowOf(file, places));
  });
  protected readonly rows = computed(() =>
    this.showsAll() ? this.allRows() : this.allRows().slice(0, MAX_ROWS),
  );
  protected readonly hiddenCount = computed(() => this.allRows().length - this.rows().length);
  protected readonly countText = computed(() => t('inbox.files', { count: this.files().length }));
  /** Nur sichtbare Zeilen: Niemand soll Vorschläge annehmen, die er nicht gesehen hat. */
  protected readonly suggested = computed(() => this.rows().flatMap(({ filing }) => filing ?? []));

  /** Ändert sich mit jeder `Termine.md`; andere Notizen sind für die Vorschläge gleichgültig. */
  private readonly lessonNotes = computed(() => {
    this.session.treeVersion();
    this.session.metadataVersion();
    const vault = this.session.vault();
    return vault && this.files().length > 0 ? lessonNotesStamp(vault) : '';
  });

  constructor() {
    effect((onCleanup) => {
      this.session.treeVersion();
      this.lessonNotes();
      this.calendar.version();
      const isNeeded = this.files().length > 0;
      let current = true;
      const timer = setTimeout(
        () => {
          if (isNeeded) void this.loadPlaces(() => current);
        },
        untracked(this.places) ? SETTLE_MS : 0,
      );
      onCleanup(() => {
        current = false;
        clearTimeout(timer);
      });
    });
  }

  protected dragOver(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.isOver.set(true);
  }

  protected dragLeave(event: DragEvent): void {
    const area = event.currentTarget as HTMLElement;
    if (!area.contains(event.relatedTarget as Node | null)) this.isOver.set(false);
  }

  protected drop(event: DragEvent): void {
    this.isOver.set(false);
    if (!carriesFiles(event)) return;
    event.preventDefault();
    void this.actions.add(droppedFiles(event));
  }

  protected pick(input: HTMLInputElement): void {
    void this.actions.add({ files: [...(input.files ?? [])], folders: 0 });
    // Sonst meldet der Browser dieselbe Datei beim nächsten Mal nicht.
    input.value = '';
  }

  protected open(file: VaultFile, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    this.navigation.followFile(file.path, event);
  }

  protected fileOne(filing: Filing): void {
    void this.actions.file([filing]);
  }

  protected fileAll(): void {
    void this.actions.file(this.suggested());
  }

  protected chooseFolder(file: VaultFile): void {
    this.actions.chooseFolder(file);
  }

  protected showMenu(file: VaultFile, event: MouseEvent): void {
    const workbench = this.session.workbench();
    if (!workbench) return;
    const menu = new Menu(workbench.icons);
    workbench.fileMenus.contribute(menu, { entry: file, source: 'file-explorer-context-menu' });
    menu.showAtMouseEvent(event);
  }

  private async loadPlaces(isCurrent: () => boolean): Promise<void> {
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    if (!vault || !metadataCache) return;
    const inbox = findInboxFolder(vault);
    const calendar = await this.calendar.dates();
    const today = localDay();
    const found = await collectPlaces({ vault, metadataCache, inbox, today, calendar });
    if (!isCurrent()) return;
    this.places.set({
      suggest: prepareFiling(found),
      plans: new Map(found.modules.map(({ path, plan }) => [path, plan])),
    });
  }

  private rowOf(file: VaultFile, places: Places | null): Row {
    const suggestion = places?.suggest(file) ?? null;
    const plan = places?.plans.get(suggestion?.module ?? '') ?? null;
    const place = suggestion && this.placeOf(file, suggestion);
    return {
      file,
      icon: fileIcon(file.extension.toLowerCase()),
      size: sizeText(file.stat.size),
      place,
      filing: place && { file, suggestion, plan },
    };
  }

  /** `null`, wenn es den Ordner seit der letzten Auswertung nicht mehr gibt. */
  private placeOf(file: VaultFile, suggestion: FilingSuggestion): Place | null {
    const folder = this.session.vault()?.getFolder(suggestion.folder);
    if (!folder) return null;
    const { module, number, kind, needsEntry, reasons } = suggestion;
    const nameOf = (path: string) =>
      path === '/' ? (this.session.vault()?.name ?? '') : path.slice(path.lastIndexOf('/') + 1);
    const label =
      module === null
        ? nameOf(folder.path)
        : [
            nameOf(module),
            number === null ? '' : t('lessons.session', { number }),
            kind ? kindName(kind) : folder.path === module ? '' : nameOf(folder.path),
          ]
            .filter(Boolean)
            .join(', ');
    const course = module === null ? null : this.session.vault()?.getFolder(module);
    const target = targetPath(folder, file);
    const newName = target.slice(target.lastIndexOf('/') + 1);
    return {
      label,
      path: folder.path === label || folder.path === '/' ? '' : folder.path.replaceAll('/', ' / '),
      notes: [
        reasons.join(' '),
        needsEntry && course ? t('inbox.addsSession', { note: lessonNoteTitle(course) }) : '',
        newName === file.name ? '' : t('inbox.nameTaken', { name: newName }),
      ].filter(Boolean),
    };
  }
}

/** „240 KB“, „3,1 MB“. */
function sizeText(bytes: number): string {
  const [value, unit] = bytes >= 1e6 ? [bytes / 1e6, 'MB'] : [Math.max(1, bytes / 1e3), 'KB'];
  const digits = unit === 'MB' && value < 100 ? 1 : 0;
  return `${formatNumber(value, { maximumFractionDigits: digits })} ${unit}`;
}

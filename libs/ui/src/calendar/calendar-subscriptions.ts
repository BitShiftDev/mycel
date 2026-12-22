import { computed, effect, inject, Service, signal } from '@angular/core';
import { readCurrent, showNotice, VaultChanges, type Workspace } from '@mycel/api-v2';
import {
  describeError,
  isSecretId,
  SECRET_CHANNELS,
  type SecretSnapshot,
  type SecretWrite,
  type Vault,
  type VaultFile,
} from '@mycel/core';
import { feedText, feedUrl, parseCalendar, sameCalendar } from '@mycel/core/calendar';
import { counted } from '../folder-page/folder-content';
import { nameInVault } from '../inbox/inbox-import';
import { VAULT_BRIDGE } from '../session/vault-bridge';
import { VaultSession } from '../session/vault-session';
import { offerUndo, showError } from '../workspace/offer-undo';
import { fetchFeed } from './calendar-feed';
import { createCalendar, findSameCalendar } from './calendar-files';
import { CALENDAR_CONFIG_ID, withRenamedPath } from './subject-assignments';

/** So oft fragt Mycel nach neuen Terminen. */
const REFRESH_MS = 60 * 60_000;
/** Kürzer als {@link REFRESH_MS}: Nach dem Ruhezustand des Rechners liefe ein Stundentakt zu spät. */
const TICK_MS = 5 * 60_000;
/** Schlüssel in `localStorage`: wann welches Abo zuletzt abgerufen wurde, auf diesem Gerät. */
const CHECKED_KEY = 'mycel.calendarChecked';

/**
 * Ein Abo, wie es in `.mycel/calendar.json` steht. Der Link fehlt dort absichtlich: Er liegt unter
 * dieser Kennung im Schlüsselbund, weil der Vault oft synchronisiert oder geteilt wird.
 */
interface StoredSubscription {
  readonly id: string;
  /** Die Kalenderdatei, die das Abo aktuell hält. */
  readonly path: string;
}

/** Was von einem Abo nur im Speicher steht. */
interface Progress {
  readonly isChecking: boolean;
  readonly attemptedAt: number;
  /** Warum der letzte Abruf scheiterte; sonst leer. */
  readonly problem: string;
  readonly needsLink: boolean;
}

const IDLE: Progress = { isChecking: false, attemptedAt: 0, problem: '', needsLink: false };

export interface Subscription extends StoredSubscription, Progress {
  /** Letzter gelungener Abruf auf diesem Gerät. */
  readonly checkedAt: number | null;
}

/** Der offene Vault während eines Vorgangs; danach kann schon ein anderer offen sein. */
interface Host {
  readonly root: string;
  readonly vault: Vault;
  readonly workspace: Workspace;
}

/**
 * Abonnierte Kalender. Ihre Termine stehen als `.ics`-Datei im Vault wie importierte, sind also auch
 * ohne Netz da; jeder Abruf ersetzt die Datei, wenn sich etwas geändert hat.
 */
@Service()
export class CalendarSubscriptions {
  private readonly session = inject(VaultSession);
  private readonly bridge = inject(VAULT_BRIDGE);

  private readonly configVersion = signal(0);
  private readonly progress = signal<ReadonlyMap<string, Progress>>(new Map());
  private readonly checkedAt = signal<Readonly<Record<string, number>>>({});
  /** Links dieser Sitzung; ohne Schlüsselbund die einzigen. */
  private readonly links = new Map<string, string>();

  /** Einstellungen des Kalenders in diesem Vault. */
  readonly options = computed<Readonly<Record<string, unknown>>>(() => {
    this.configVersion();
    return this.session.workbench()?.config.pluginOptions(CALENDAR_CONFIG_ID) ?? {};
  });

  readonly all = computed<readonly Subscription[]>(() => {
    this.session.treeVersion();
    const vault = this.session.vault();
    return storedIn(this.options())
      .filter(({ path }) => vault?.getFile(path))
      .map((stored) => ({
        ...stored,
        ...(this.progress().get(stored.id) ?? IDLE),
        checkedAt: this.checkedAt()[stored.id] ?? null,
      }));
  });
  readonly isChecking = computed(() => this.all().some(({ isChecking }) => isChecking));

  constructor() {
    effect((onCleanup) => {
      const stop = this.session.workbench()?.config.onPluginOptions((id) => {
        if (id === CALENDAR_CONFIG_ID) this.configVersion.update((count) => count + 1);
      });
      onCleanup(() => stop?.());
    });
  }

  updateOptions(patch: Record<string, unknown>): Promise<void> {
    const config = this.session.workbench()?.config;
    return config ? config.updatePluginOptions(CALENDAR_CONFIG_ID, patch) : Promise.resolve();
  }

  /** Hält die Abos des offenen Vaults aktuell, bis die zurückgegebene Funktion läuft. */
  start(): () => void {
    const host = this.host();
    const view = this.session.workbench()?.document.defaultView;
    if (!host || !view) return () => {};
    this.progress.set(new Map());
    this.checkedAt.set(readChecked(view.localStorage));
    const stopRenames = host.vault.on((change) => {
      if (change.type === 'rename') this.followRename(change.oldPath, change.entry.path);
    });
    const refresh = () => void this.refreshAll();
    const timer = view.setInterval(() => void this.refreshAll(REFRESH_MS), TICK_MS);
    view.addEventListener('online', refresh);
    void this.forgetDeleted(host).then(refresh);
    return () => {
      stopRenames();
      view.clearInterval(timer);
      view.removeEventListener('online', refresh);
    };
  }

  isSubscribed(file: VaultFile): boolean {
    return this.all().some(({ path }) => path === file.path);
  }

  /** Ruft alle Abos ab; mit `olderThan` nur die, deren letzter Versuch so lange her ist. */
  async refreshAll(olderThan = 0): Promise<void> {
    const due = this.all().filter(({ attemptedAt }) => Date.now() - attemptedAt >= olderThan);
    await Promise.all(due.map(({ id }) => this.refresh(id)));
  }

  async refresh(id: string): Promise<void> {
    const host = this.host();
    if (!host || this.progress().get(id)?.isChecking) return;
    const attemptedAt = Date.now();
    this.setProgress(id, { ...IDLE, attemptedAt, isChecking: true });
    try {
      const url = await this.linkOf(host, id);
      if (url === null) {
        this.setProgress(id, { ...IDLE, attemptedAt, needsLink: true });
        return;
      }
      const { text } = await this.fetch(url);
      // Inzwischen kann das Abo beendet, die Datei umbenannt oder der Vault gewechselt sein.
      const file = this.isCurrent(host) ? this.fileOf(host, id) : null;
      if (file) {
        await replaceCalendar(host, new VaultChanges(host.vault, host.workspace), file, text);
        this.markChecked(id, attemptedAt);
      }
      this.setProgress(id, { ...IDLE, attemptedAt });
    } catch (error) {
      this.setProgress(id, { ...IDLE, attemptedAt, problem: describeError(error) });
    }
  }

  /**
   * Abonniert den Kalender unter diesem Link; mit `id` bekommt ein vorhandenes Abo den neuen Link.
   * Gibt es den Kalender schon, erkennbar an einem gemeinsamen Termin, wird er zum Abo. Wirft mit
   * Klartext, wenn der Link nicht geht. Liefert die Datei eines neuen Kalenders, sonst `null`.
   */
  async subscribe(input: string, id?: string): Promise<VaultFile | null> {
    const host = this.host();
    const document = this.session.workbench()?.document;
    if (!host || !document) return null;
    const attemptedAt = Date.now();
    const url = feedUrl(input);
    const { text, name, eventCount } = await this.fetch(url);
    if (!this.isCurrent(host)) return null;

    const { vault, workspace } = host;
    const changes = new VaultChanges(vault, workspace);
    const known =
      (id === undefined ? null : this.fileOf(host, id)) ??
      (await findSameCalendar(vault, workspace, text, null, () => false))?.file;
    const before = this.stored().find(({ path }) => path === known?.path);
    const subscriptionId = before?.id ?? newId();
    let file: VaultFile;
    try {
      if (known) await replaceCalendar(host, changes, known, text);
      file =
        known ??
        (await createCalendar(
          vault,
          changes,
          nameInVault(`${name ?? new URL(url).hostname}.ics`).base,
          text,
        ));
      await this.setLink(host, subscriptionId, url);
      if (!before) await this.addStored({ id: subscriptionId, path: file.path });
    } catch (error) {
      await changes.undo();
      throw error;
    }
    this.markChecked(subscriptionId, attemptedAt);
    this.setProgress(subscriptionId, { ...IDLE, attemptedAt });

    const title = `„${file.basename}“`;
    if (before) {
      showNotice(document, `${title} nutzt jetzt den neuen Link.`);
      return null;
    }
    const message = known
      ? `${title} ist jetzt ein Abo und bleibt von selbst aktuell.`
      : `${title} abonniert: ${counted(eventCount, 'Termin', 'Termine')}.`;
    offerUndo(document, message, {
      undo: async () => {
        await this.remove(host, subscriptionId);
        return changes.undo();
      },
    });
    return known ? null : file;
  }

  /** Beendet ein Abo; seine Termine bleiben als gewöhnlicher Kalender im Vault. */
  async end(id: string): Promise<void> {
    const host = this.host();
    const document = this.session.workbench()?.document;
    const file = host && this.fileOf(host, id);
    if (!host || !document || !file) return;
    try {
      const url = await this.linkOf(host, id);
      await this.remove(host, id);
      const message = `„${file.basename}“ wird nicht mehr aktualisiert. Die Termine bleiben.`;
      offerUndo(document, message, {
        undo: async () => {
          if (host.vault.getFile(file.path) !== file) return [file.path];
          if (url !== null) await this.setLink(host, id, url);
          await this.addStored({ id, path: file.path });
          return [];
        },
      });
    } catch (error) {
      showError(document, 'Das Abo ließ sich nicht beenden', error);
    }
  }

  private host(): Host | null {
    const root = this.session.info()?.root;
    const vault = this.session.vault();
    const workspace = this.session.workspace();
    return root !== undefined && vault && workspace ? { root, vault, workspace } : null;
  }

  private isCurrent(host: Host): boolean {
    return this.session.vault() === host.vault;
  }

  private stored(): readonly StoredSubscription[] {
    return storedIn(this.session.workbench()?.config.pluginOptions(CALENDAR_CONFIG_ID) ?? {});
  }

  private fileOf(host: Host, id: string): VaultFile | null {
    const path = this.stored().find((stored) => stored.id === id)?.path;
    return path === undefined ? null : host.vault.getFile(path);
  }

  private async fetch(
    url: string,
  ): Promise<{ readonly text: string; readonly name: string | null; readonly eventCount: number }> {
    if (!this.bridge) throw new Error('Abos gibt es nur in der installierten App.');
    const answer = await fetchFeed(this.bridge.invoke, url);
    try {
      const text = feedText(answer, url);
      const { name, eventCount } = parseCalendar(text);
      return { text, name, eventCount };
    } catch {
      // Meist die Anmeldeseite, zu der ein abgelaufener Link führt.
      throw new Error(`${new URL(url).host} liefert unter diesem Link keinen Kalender.`);
    }
  }

  private async addStored(subscription: StoredSubscription): Promise<void> {
    const others = this.stored().filter(({ id }) => id !== subscription.id);
    await this.updateOptions({ subscriptions: [...others, subscription] });
  }

  private async remove(host: Host, id: string): Promise<void> {
    await this.setLink(host, id, null);
    if (!this.isCurrent(host)) return;
    await this.updateOptions({ subscriptions: this.stored().filter((each) => each.id !== id) });
    this.markChecked(id, null);
  }

  /**
   * Wer die Kalenderdatei gelöscht hat, will das Abo nicht mehr; der Link soll dann nicht liegen
   * bleiben. Erst beim nächsten Start, damit „Rückgängig“ noch alles vorfindet. Kennt dieses Gerät
   * den Link nicht, bleibt der Eintrag: Die Datei fehlt vielleicht nur hier.
   */
  private async forgetDeleted(host: Host): Promise<void> {
    for (const { id, path } of this.stored()) {
      if (host.vault.getFile(path)) continue;
      try {
        if ((await this.linkOf(host, id)) !== null) await this.remove(host, id);
      } catch (error) {
        console.error('Ein beendetes Abo ließ sich nicht aufräumen:', error);
      }
    }
  }

  private followRename(from: string, to: string): void {
    const subscriptions = this.stored();
    const hidden = this.options()['hidden'];
    const patch: Record<string, unknown> = { ...withRenamedPath(this.options(), from, to) };
    if (subscriptions.some(({ path }) => path === from)) {
      patch['subscriptions'] = subscriptions.map((each) =>
        each.path === from ? { ...each, path: to } : each,
      );
    }
    if (Array.isArray(hidden) && hidden.includes(from)) {
      patch['hidden'] = hidden.map((path: unknown) => (path === from ? to : path));
    }
    if (Object.keys(patch).length === 0) return;
    this.updateOptions(patch).catch((error: unknown) =>
      console.error('Der neue Name eines Kalenders ließ sich nicht merken:', error),
    );
  }

  private async linkOf({ root }: Host, id: string): Promise<string | null> {
    const known = this.links.get(id);
    if (known !== undefined || !this.bridge) return known ?? null;
    const snapshot = await this.bridge.invoke(SECRET_CHANNELS.load, scopeOf(root));
    return (snapshot as SecretSnapshot).secrets[id] ?? null;
  }

  private async setLink({ root }: Host, id: string, value: string | null): Promise<void> {
    if (!this.bridge) return;
    const write: SecretWrite = { vault: scopeOf(root), id, value };
    await this.bridge.invoke(SECRET_CHANNELS.set, write);
    if (value === null) {
      this.links.delete(id);
      return;
    }
    this.links.set(id, value);
    const { persistent } = (await this.bridge.invoke(
      SECRET_CHANNELS.load,
      scopeOf(root),
    )) as SecretSnapshot;
    const document = this.session.workbench()?.document;
    if (persistent || !document) return;
    showNotice(
      document,
      'Kein Schlüsselbund gefunden: Mycel kennt den Link nur, bis du es beendest. ' +
        'Unter Linux hilft ein Schlüsselbund wie GNOME Keyring oder KWallet.',
    );
  }

  private setProgress(id: string, progress: Progress): void {
    this.progress.update((all) => new Map(all).set(id, progress));
  }

  private markChecked(id: string, time: number | null): void {
    const { [id]: _, ...others } = this.checkedAt();
    const next = time === null ? others : { ...others, [id]: time };
    this.checkedAt.set(next);
    this.session
      .workbench()
      ?.document.defaultView?.localStorage.setItem(CHECKED_KEY, JSON.stringify(next));
  }
}

/** Eigener Bereich im Geheimnisspeicher, getrennt von den Geheimnissen der Plugins. */
function scopeOf(root: string): string {
  return `kalender:${root}`;
}

function newId(): string {
  return `abo-${crypto.randomUUID()}`;
}

function storedIn(options: Readonly<Record<string, unknown>>): StoredSubscription[] {
  const value = options['subscriptions'];
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown): StoredSubscription[] => {
    const { id, path } = (entry ?? {}) as Partial<Record<keyof StoredSubscription, unknown>>;
    return isSecretId(id) && typeof path === 'string' ? [{ id, path }] : [];
  });
}

function readChecked(storage: Storage): Record<string, number> {
  try {
    const value = JSON.parse(storage.getItem(CHECKED_KEY) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(value).filter((entry): entry is [string, number] => Number.isFinite(entry[1])),
    );
  } catch {
    return {};
  }
}

/** Schreibt nur bei echten Änderungen, sonst meldeten Git und Synchronisierung sie stündlich. */
async function replaceCalendar(
  { vault, workspace }: Host,
  changes: VaultChanges,
  file: VaultFile,
  text: string,
): Promise<void> {
  const current = await readCurrent(vault, workspace, file);
  let isSame = false;
  try {
    isSame = sameCalendar(current, text);
  } catch {
    // Eine beschädigte Datei ersetzt der Abruf.
  }
  if (!isSame) await changes.modify(file, text);
}

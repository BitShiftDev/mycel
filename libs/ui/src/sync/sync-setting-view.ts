import {
  addButton,
  addDropdown,
  addTextInput,
  addToggle,
  createSettingRow,
  showNotice,
} from '@mycel/api-v2';
import {
  describeError,
  IpcVaultSyncInfo,
  openConflicts,
  SYNC_STATISTICS_DAYS,
  type SyncPlace,
  type SyncSetupStatus,
  type SyncStatistics,
} from '@mycel/core';
import { settingsConflicts } from './settings-conflicts';
import { SyncHistory } from './sync-history';
import { describeSkipped } from './sync-messages';
import { GAP_MINUTES, IDLE_MINUTES } from './sync-preferences';
import type { SyncSettingTabOptions } from './sync-setting-tab';
import type { SyncSetupActions } from './sync-setup-actions';
import {
  describeEntry,
  describeMoment,
  deviceFacts,
  files,
  isWebAddress,
  minutes,
  statisticFacts,
  type Fact,
} from './sync-statistics';

/** So viele Einträge des Verlaufs stehen im Tab. */
const SHOWN_ENTRIES = 10;

/**
 * Inhalt des Tabs „Synchronisierung“: Stand, Automatik, Statistik und Verlauf. Lädt erst beim ersten
 * Öffnen nach. Nach jedem Abgleich zeichnen sich nur die Angaben neu, damit Eingaben und Fokus in den
 * Einstellungen bleiben.
 */
export class SyncSettingView {
  private readonly info: IpcVaultSyncInfo;
  private readonly history: SyncHistory;
  private shown = 0;
  private refreshed = 0;
  /** Warum hier gerade kein Abgleich möglich ist, etwa weil kein Branch aktiv ist. */
  private obstacle: string | null = null;
  /** Anzahl offener Konflikte bei Einstellungen. */
  private settingsConflicts = 0;
  private stopListening: (() => void) | null = null;

  constructor(
    private readonly containerEl: HTMLElement,
    private readonly options: SyncSettingTabOptions,
    private readonly setup: SyncSetupActions,
  ) {
    this.info = new IpcVaultSyncInfo(options.invoke);
    this.history = new SyncHistory(options.storage);
  }

  show(): void {
    this.hide();
    const { shown } = this;
    void this.setup.status().then(
      (status) => {
        if (shown === this.shown) this.render(status);
      },
      (error: unknown) => {
        if (shown !== this.shown) return;
        const row = createSettingRow(this.containerEl, {
          name: 'Synchronisieren geht hier noch nicht',
          desc: describeError(error),
        });
        addButton(row.controlEl, { text: 'Erneut prüfen', onClick: () => this.show() });
      },
    );
  }

  hide(): void {
    this.shown++;
    this.stopListening?.();
    this.stopListening = null;
    this.containerEl.replaceChildren();
  }

  private render(status: SyncSetupStatus): void {
    if (status.repository !== 'linked') {
      this.addConnect();
      this.addAccount(this.containerEl, status);
      return;
    }
    const stateEl = this.section();
    this.addAccount(this.section(), status);
    this.renderAutomatic(this.section());
    const deviceEl = this.section();
    const statisticsEl = this.section();
    const historyEl = this.section();

    const update = () => {
      this.renderState(stateEl, null, null);
      this.renderHistory(historyEl);
      void this.refresh(stateEl, deviceEl, statisticsEl);
    };
    this.stopListening = this.options.sync.onRun(() => {
      if (this.options.sync.isRunning) this.renderState(stateEl, null, null);
      else update();
    });
    update();
  }

  private section(): HTMLElement {
    const el = this.containerEl.ownerDocument.createElement('div');
    this.containerEl.append(el);
    return el;
  }

  /** Fragt den Main-Prozess; ein späterer Aufruf oder ein anderer Tab macht die Antwort ungültig. */
  private async refresh(
    stateEl: HTMLElement,
    deviceEl: HTMLElement,
    statisticsEl: HTMLElement,
  ): Promise<void> {
    const { shown } = this;
    const refreshed = ++this.refreshed;
    const isCurrent = () => shown === this.shown && refreshed === this.refreshed;
    let place: SyncPlace;
    try {
      place = await this.info.place();
      if (!isCurrent()) return;
      this.obstacle = null;
    } catch (error) {
      if (!isCurrent()) return;
      this.obstacle = describeError(error);
      this.renderState(stateEl, null, null);
      statisticsEl.replaceChildren();
      return;
    }
    try {
      const conflicts = await settingsConflicts(this.options.vault.adapter);
      if (!isCurrent()) return;
      this.settingsConflicts = conflicts.length;
      this.renderState(stateEl, place, null);
      if (deviceEl.childElementCount === 0) this.addDevice(deviceEl, place.device);
      // Vor der Zustimmung läuft hier nichts, was im Repository eingestellte Programme startet.
      if (!this.options.consent.isGiven(place.target)) {
        this.renderFacts(statisticsEl, 'Statistik', [], 'Sie erscheint nach dem ersten Abgleich.');
        return;
      }
      if (statisticsEl.childElementCount === 0) {
        this.renderFacts(statisticsEl, 'Statistik', [], 'Wird gezählt …');
      }
      const statistics = await this.info.statistics();
      if (!isCurrent()) return;
      this.renderState(stateEl, place, statistics);
      this.renderFacts(
        statisticsEl,
        'Statistik',
        statisticFacts(statistics, this.history.totals()),
        `Abgleiche und übertragene Dateien zählen die letzten ${SYNC_STATISTICS_DAYS} Tage auf diesem Rechner.`,
      );
      if (statistics.devices.length > 0) {
        this.renderFacts(this.child(statisticsEl), 'Geräte', deviceFacts(statistics, place.device));
      }
    } catch (error) {
      if (!isCurrent()) return;
      this.renderFacts(statisticsEl, 'Statistik', [], describeError(error));
    }
  }

  private child(parent: HTMLElement): HTMLElement {
    const el = parent.ownerDocument.createElement('div');
    parent.append(el);
    return el;
  }

  // --- Stand -----------------------------------------------------------------------------------

  private renderState(
    el: HTMLElement,
    place: SyncPlace | null,
    statistics: SyncStatistics | null,
  ): void {
    const { sync, vault } = this.options;
    const { activeElement } = el.ownerDocument;
    const hadFocus = activeElement !== null && el.contains(activeElement);
    // Solange nichts Neues da ist, bleiben die alten Angaben stehen, statt kurz zu verschwinden.
    const { obstacle } = this;
    const old = place === null && obstacle === null ? [...el.children].slice(1) : [];
    el.replaceChildren();
    const [last] = this.history.entries;
    const row = createSettingRow(el, {
      name: sync.isRunning
        ? 'Wird gerade synchronisiert …'
        : obstacle !== null
          ? 'Synchronisieren geht gerade nicht'
          : !last
            ? 'Noch nicht synchronisiert'
            : last.error === undefined
              ? `Zuletzt synchronisiert: ${describeMoment(last.time)}`
              : `Zuletzt gescheitert: ${describeMoment(last.time)}`,
      desc:
        obstacle ??
        (last ? describeEntry(last) : 'Der erste Abgleich zeigt vorher, wohin der Vault geht.'),
    });
    if (obstacle !== null) {
      addButton(row.controlEl, { text: 'Erneut prüfen', onClick: () => this.show() });
    }
    row.nameEl.setAttribute('role', 'status');
    const button = addButton(row.controlEl, {
      text: 'Jetzt synchronisieren',
      onClick: () => {
        if (this.obstacle === null) sync.run();
      },
    });
    button.classList.add('mod-cta');
    // Nicht `disabled`: Der Knopf verlöre beim Klicken den Fokus.
    button.setAttribute('aria-disabled', String(!sync.canRun || obstacle !== null));
    if (hadFocus) button.focus();
    el.append(...old);
    if (!place) return;

    const { address, branch } = place.target;
    const target = createSettingRow(el, {
      name: 'Repository',
      desc:
        `${address}, Branch „${branch}“` +
        (this.options.consent.isGiven(place.target)
          ? ''
          : '. Dieses Ziel ist noch nicht bestätigt.'),
    });
    if (isWebAddress(address)) {
      addButton(target.controlEl, {
        text: 'Im Browser öffnen',
        onClick: () =>
          void el.ownerDocument.defaultView?.open(
            address.replace(/\.git$/, ''),
            '_blank',
            'noopener',
          ),
      });
    }
    if (statistics?.pending) {
      createSettingRow(el, {
        name: `${files(statistics.pending)} noch nicht hochgeladen`,
        desc: 'Der nächste Abgleich nimmt sie mit.',
      });
    }
    const conflicts = openConflicts(vault).length + this.settingsConflicts;
    if (conflicts > 0) {
      const conflictRow = createSettingRow(el, {
        name: conflicts === 1 ? '1 offener Konflikt' : `${conflicts} offene Konflikte`,
        desc: 'Von diesen Dateien gibt es zwei Fassungen. Du entscheidest, welche gilt.',
      });
      addButton(conflictRow.controlEl, {
        text: 'Vergleichen',
        onClick: () => {
          this.options.closeSettings();
          void sync.showConflicts().catch((error: unknown) => this.notify(error));
        },
      });
    }
    if (statistics && statistics.skipped.length > 0) {
      createSettingRow(el, {
        name: 'Nicht übertragen',
        desc: describeSkipped(statistics.skipped),
      });
    }
  }

  // --- Einstellungen ---------------------------------------------------------------------------

  private addConnect(): void {
    const row = createSettingRow(this.containerEl, {
      name: 'Vault verbinden',
      desc:
        'Mycel gleicht diesen Vault über ein Git-Repository mit deinen anderen Geräten ab, etwa ' +
        'über ein privates Repository auf GitHub. Einen eigenen Server brauchst du nicht.',
    });
    const button = addButton(row.controlEl, {
      text: 'Verbinden …',
      onClick: () => this.refreshAfter(this.setup.connect()),
    });
    button.classList.add('mod-cta');
  }

  private renderAutomatic(el: HTMLElement): HTMLElement {
    const { sync } = this.options;
    el.replaceChildren();
    createSettingRow(el, {
      name: 'Automatik',
      desc: 'Gilt nur für diesen Vault auf diesem Rechner.',
      heading: true,
    });
    const row = createSettingRow(el, {
      name: 'Automatisch synchronisieren',
      desc: 'Gleicht diesen Vault beim Öffnen und in Schreibpausen ab.',
    });
    const { shown } = this;
    const toggle = addToggle(row.controlEl, {
      value: sync.isAutomatic,
      label: 'Automatisch synchronisieren',
      onChange: (value) =>
        void sync.setAutomatic(value).then(() => {
          if (shown === this.shown) this.renderAutomatic(el).focus();
        }),
    });
    if (!sync.isAutomatic) return toggle;

    const { gap, idle, onQuit } = sync.preferences;
    const gapRow = createSettingRow(el, {
      name: 'Abstand während der Arbeit',
      desc:
        'So viel Zeit liegt mindestens zwischen zwei Abgleichen. Mycel wartet zusätzlich auf eine ' +
        'Schreibpause von zwei Minuten.',
    });
    addDropdown(gapRow.controlEl, {
      label: 'Abstand während der Arbeit',
      entries: GAP_MINUTES.map((value) => [String(value), minutes(value)]),
      value: String(gap),
      onChange: (value) => sync.setPreferences({ gap: Number(value) }),
    });
    const idleRow = createSettingRow(el, {
      name: 'Nach fremden Änderungen sehen',
      desc:
        'So oft fragt Mycel beim Server nach, wenn du selbst nichts änderst. Wechselst du nach ' +
        'einer Weile zurück zu Mycel, sieht es immer nach.',
    });
    addDropdown(idleRow.controlEl, {
      label: 'Nach fremden Änderungen sehen',
      entries: IDLE_MINUTES.map((value) => [
        String(value),
        value === 0 ? 'Nur beim Zurückwechseln' : `Alle ${minutes(value)}`,
      ]),
      value: String(idle),
      onChange: (value) => sync.setPreferences({ idle: Number(value) }),
    });
    const quitRow = createSettingRow(el, {
      name: 'Vor dem Beenden hochladen',
      desc:
        'Mycel wartet beim Schließen höchstens eine Minute, bis deine letzten Änderungen oben ' +
        'sind. Ausgeschaltet gehen sie beim nächsten Öffnen mit.',
    });
    addToggle(quitRow.controlEl, {
      value: onQuit,
      label: 'Vor dem Beenden hochladen',
      onChange: (value) => sync.setPreferences({ onQuit: value }),
    });
    return toggle;
  }

  private addDevice(el: HTMLElement, device: string): void {
    const row = createSettingRow(el, {
      name: 'Name dieses Geräts',
      desc:
        'Steht in Konfliktkopien und in der Liste der Geräte. Er gilt ab dem nächsten Abgleich; ' +
        'leer nimmt Mycel den Namen des Rechners.',
    });
    const input = addTextInput(row.controlEl, {
      value: device,
      placeholder: 'Name des Rechners',
      label: 'Name dieses Geräts',
      onChange: (value) =>
        void this.info.setDevice(value).then(
          (name) => (input.value = name),
          (error: unknown) => this.notify(error),
        ),
    });
    input.maxLength = 40;
  }

  private addAccount(el: HTMLElement, { usesGitHubLogin, isSignedIn }: SyncSetupStatus): void {
    if (!usesGitHubLogin && !isSignedIn) return;
    const row = createSettingRow(el, {
      name: isSignedIn ? 'Bei GitHub angemeldet' : 'Nicht bei GitHub angemeldet',
      desc: isSignedIn
        ? 'Abmelden gilt für alle Vaults auf diesem Rechner. Notizen bleiben hier und auf GitHub.'
        : 'Dieser Vault synchronisiert sich erst wieder, wenn du dich anmeldest.',
    });
    addButton(row.controlEl, {
      text: isSignedIn ? 'Abmelden' : 'Anmelden …',
      onClick: () => this.refreshAfter(isSignedIn ? this.setup.signOut() : this.setup.signIn()),
    });
  }

  private refreshAfter(action: Promise<unknown>): void {
    const { shown } = this;
    void action.then(() => {
      if (shown === this.shown) this.show();
    });
  }

  private notify(error: unknown): void {
    showNotice(this.containerEl.ownerDocument, describeError(error));
  }

  // --- Statistik und Verlauf -------------------------------------------------------------------

  private renderHistory(el: HTMLElement): void {
    const entries = this.history.entries.slice(0, SHOWN_ENTRIES);
    if (entries.length === 0) return;
    this.renderFacts(
      el,
      'Verlauf',
      entries.map((entry) => [describeMoment(entry.time), describeEntry(entry)]),
      'Die letzten Abgleiche dieses Rechners.',
    );
  }

  private renderFacts(el: HTMLElement, name: string, facts: readonly Fact[], desc = ''): void {
    const { ownerDocument: document } = el;
    el.replaceChildren();
    createSettingRow(el, { name, desc, heading: true });
    if (facts.length === 0) return;
    const listEl = document.createElement('dl');
    listEl.className = 'mycel-facts';
    for (const [label, value] of facts) {
      const labelEl = document.createElement('dt');
      labelEl.textContent = label;
      const valueEl = document.createElement('dd');
      valueEl.textContent = value;
      listEl.append(labelEl, valueEl);
    }
    el.append(listEl);
  }
}

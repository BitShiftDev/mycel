import { describeSystem, PROJECT_URL, type AppInfo } from '../app-info/app-info';
import type { ErrorLogEntry } from './error-log';
import { redactPrivate, type RedactOptions } from './redact';

/** Art der Meldung; jede hat ein eigenes Formular auf GitHub (`.github/ISSUE_TEMPLATE/`). */
export type IssueKind = 'bug' | 'plugin' | 'feature';

export interface IssueKindInfo {
  readonly kind: IssueKind;
  readonly label: string;
  /** Dateiname des Formulars unter `.github/ISSUE_TEMPLATE/`. */
  readonly template: string;
}

export const ISSUE_KINDS: readonly IssueKindInfo[] = [
  { kind: 'bug', label: 'Fehler in Mycel', template: 'bug.yml' },
  { kind: 'plugin', label: 'Ein Community-Plugin läuft nicht', template: 'plugin.yml' },
  { kind: 'feature', label: 'Wunsch oder Vorschlag', template: 'feature.yml' },
];

/** Ein aktiviertes Community-Plugin, wie es im Bericht steht. */
export interface IssueReportPlugin {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly loaded: boolean;
  readonly loading: boolean;
  readonly error: string | null;
}

/**
 * Was ein Teil der App zum Bericht beiträgt; die Kompatibilitätsschicht liefert Plugins, fehlende
 * Symbole und ihre Version.
 */
export interface IssueReportSection {
  /** Version der Plugin-API, mit der Mycel kompatibel ist (`COMPAT_API_VERSION`). */
  readonly compatVersion?: string;
  /** `true` im eingeschränkten Modus: Plugins dieses Vaults laden nicht. */
  readonly pluginsRestricted?: boolean;
  /** Nur die aktivierten Plugins. */
  readonly plugins?: readonly IssueReportPlugin[];
  /** Symbole aus `obsidian`, die Plugins abgefragt haben und die es noch nicht gibt. */
  readonly missingSymbols?: readonly string[];
}

export interface IssueReportData extends IssueReportSection {
  readonly kind: IssueKind;
  /** `null`, wenn der Main-Prozess nicht antwortet (etwa im Browser). */
  readonly app: AppInfo | null;
  /** Zahl der Dateien im offenen Vault; `null` ohne Vault. */
  readonly vaultFiles: number | null;
  readonly errors: readonly ErrorLogEntry[];
  /** Die Meldung, bei der man auf „Fehler melden“ geklickt hat, etwa aus dem Fehlerbanner. */
  readonly message?: string;
  /** Bei „Plugin läuft nicht“: das Plugin, um das es geht; es steht zuerst und ausführlich. */
  readonly pluginId?: string;
}

export function issueKindInfo(kind: IssueKind): IssueKindInfo {
  return ISSUE_KINDS.find((info) => info.kind === kind) ?? ISSUE_KINDS[0]!;
}

/**
 * Seite für ein neues Issue mit dem passenden Formular. Der Bericht steht nie in der Adresse:
 * Mycel legt ihn in die Zwischenablage, und man fügt ihn selbst ein (Bauplan 9.2, Zeile 5:
 * „Mycel sendet nichts selbst“).
 */
export function issueUrl(kind: IssueKind): string {
  return `${PROJECT_URL}/issues/new?template=${issueKindInfo(kind).template}`;
}

function timeOf(entry: ErrorLogEntry): string {
  return new Date(entry.time).toISOString().slice(11, 19);
}

function pluginState(plugin: IssueReportPlugin, restricted: boolean): string {
  if (plugin.error) return 'Fehler';
  if (plugin.loading) return 'startet noch';
  if (plugin.loaded) return 'geladen';
  return restricted ? 'eingeschränkter Modus' : 'nicht geladen';
}

/** Verhindert, dass Text aus Meldungen den Codeblock im Bericht beendet. */
function fenced(text: string): string {
  return ['```text', text.replaceAll('```', "'''"), '```'].join('\n');
}

function tableCell(text: string): string {
  return text.replaceAll('|', '\\|').replace(/\s+/g, ' ');
}

function environment(data: IssueReportData): string[] {
  const { app } = data;
  const lines = ['### Umgebung', ''];
  if (app) {
    lines.push(`- ${app.name} ${app.version}`);
    lines.push(`- Electron ${app.electron} (Chromium ${app.chrome}, Node ${app.node})`);
    lines.push(`- System: ${describeSystem(app)}`);
  } else {
    lines.push('- Version: unbekannt (Main-Prozess antwortet nicht)');
  }
  if (data.compatVersion) lines.push(`- Kompatibel mit der Plugin-API ${data.compatVersion}`);
  if (data.vaultFiles === null) {
    lines.push('- Kein Vault geöffnet');
  } else {
    const plugins =
      data.pluginsRestricted === undefined
        ? ''
        : data.pluginsRestricted
          ? ', Community-Plugins im eingeschränkten Modus'
          : ', Community-Plugins erlaubt';
    const files = data.vaultFiles === 1 ? 'Datei' : 'Dateien';
    lines.push(`- Vault mit ${data.vaultFiles.toLocaleString('de-DE')} ${files}${plugins}`);
  }
  return lines;
}

function pluginLines(data: IssueReportData, redact: (text: string) => string): string[] {
  const plugins = [...(data.plugins ?? [])];
  if (data.pluginsRestricted === undefined && plugins.length === 0) return [];
  const restricted = data.pluginsRestricted ?? false;
  const lines = ['', `### Aktivierte Community-Plugins (${plugins.length})`, ''];
  const focus = plugins.find((plugin) => plugin.id === data.pluginId);
  if (focus) {
    lines.push(
      `Gemeldet wird **${focus.name}** (\`${focus.id}\`, Version ${focus.version}): ${pluginState(focus, restricted)}.`,
    );
    if (focus.error) lines.push('', fenced(redact(focus.error)));
    lines.push('');
  }
  if (plugins.length > 0) {
    lines.push('| Plugin | Version | Zustand |', '| --- | --- | --- |');
    for (const plugin of plugins) {
      lines.push(
        `| ${tableCell(plugin.name)} (\`${plugin.id}\`) | ${tableCell(plugin.version)} | ${pluginState(plugin, restricted)} |`,
      );
    }
    const failing = plugins.filter((plugin) => plugin.error && plugin !== focus);
    for (const plugin of failing) {
      lines.push('', `Fehler von \`${plugin.id}\`:`, '', fenced(redact(plugin.error ?? '')));
    }
  } else {
    lines.push('Keine.');
  }
  const missing = data.missingSymbols ?? [];
  if (missing.length > 0) {
    lines.push('', `Fehlende Teile der API: ${missing.map((name) => `\`${name}\``).join(', ')}`);
  }
  return lines;
}

function errorLines(data: IssueReportData, redact: (text: string) => string): string[] {
  const lines = ['', '### Letzte Fehler (Uhrzeit UTC)', ''];
  if (data.errors.length === 0) return [...lines, 'Keine.'];
  const text = data.errors
    .map((entry) => {
      const repeated = entry.count > 1 ? ` (${entry.count}×)` : '';
      return `${timeOf(entry)}${repeated} ${redact(entry.message)}`;
    })
    .join('\n');
  return [...lines, fenced(text)];
}

/**
 * Der Bericht als Markdown für das Formular auf GitHub (Bauplan 9.2, Zeile 5; Bauplan 11: „Fehler
 * mit einem Klick melden inklusive fehlender Symbole“). Versionen, System und aktivierte Plugins
 * stehen wie geliefert; freier Text aus Meldungen läuft durch {@link redactPrivate}. Ein Wunsch
 * nennt nur die Umgebung.
 */
export function buildIssueReport(data: IssueReportData, redaction: RedactOptions = {}): string {
  const redact = (text: string) => redactPrivate(text, redaction);
  const lines = environment(data);
  if (data.kind !== 'feature') {
    if (data.message) lines.push('', '### Meldung', '', fenced(redact(data.message)));
    lines.push(...pluginLines(data, redact), ...errorLines(data, redact));
  }
  return `${lines.join('\n')}\n`;
}

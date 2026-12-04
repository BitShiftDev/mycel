import moment from 'moment';
import { normalizePath, type Vault, type VaultFile } from '@mycel/core';
import type { TemplateContext } from './template-variables';

/** Einstellungen des Kern-Plugins `templates`, Format von `templates.json`. */
export interface TemplatesSettings {
  /** Ordner der Vorlagen; leer für keinen, dann bietet die Auswahl alle Notizen an. */
  readonly folder: string;
  readonly dateFormat: string;
  readonly timeFormat: string;
}

export const DEFAULT_TEMPLATE_DATE_FORMAT = 'YYYY-MM-DD';
export const DEFAULT_TEMPLATE_TIME_FORMAT = 'HH:mm';

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Liest `templates.json`; leere oder kaputte Werte bekommen die Voreinstellung. */
export function templatesSettingsFromJson(json: Record<string, unknown>): TemplatesSettings {
  const folder = text(json['folder']);
  return {
    folder: folder === '' ? '' : normalizeFolder(folder),
    dateFormat: text(json['dateFormat']) || DEFAULT_TEMPLATE_DATE_FORMAT,
    timeFormat: text(json['timeFormat']) || DEFAULT_TEMPLATE_TIME_FORMAT,
  };
}

/** Ordnerpfad ohne Schrägstriche am Rand; der Stamm wird leer. */
export function normalizeFolder(folder: string): string {
  const path = normalizePath(folder);
  return path === '/' ? '' : path;
}

/** Notizen im Vorlagenordner samt Unterordnern, nach Pfad sortiert. */
export function listTemplateFiles(vault: Vault, folder: string): VaultFile[] {
  const prefix = folder === '' ? '' : `${normalizeFolder(folder)}/`;
  return vault
    .markdownFiles()
    .filter((file) => file.path.startsWith(prefix))
    .sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Die Vorlage zu einem Pfad aus den Einstellungen, etwa `Vorlagen/Tag` oder `Vorlagen/Tag.md`;
 * `null`, wenn der Pfad leer ist oder die Datei fehlt.
 */
export function findTemplateFile(vault: Vault, path: string): VaultFile | null {
  const trimmed = path.trim();
  if (trimmed === '') return null;
  const normalized = normalizePath(trimmed);
  return vault.getFile(`${normalized}.md`) ?? vault.getFile(normalized);
}

/**
 * Variablen beim Einfügen einer Vorlage in eine Notiz: `{{title}}` ist deren Name, `{{date}}`
 * und `{{time}}` sind jetzt in den Formaten der Einstellungen.
 */
export function insertionContext(
  settings: TemplatesSettings,
  title: string,
  now: moment.Moment = moment(),
): TemplateContext {
  return { title, date: now, dateFormat: settings.dateFormat, timeFormat: settings.timeFormat };
}

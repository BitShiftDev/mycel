import moment from 'moment';
import type { Vault, VaultFile } from '@mycel/core';
import { expandTemplate } from './template-variables';
import { findTemplateFile, normalizeFolder } from './templates-settings';

/** Einstellungen des Kern-Plugins `daily-notes`, Format von `daily-notes.json`. */
export interface DailyNoteSettings {
  /** Dateiname als Moment-Format; Schrägstriche legen Unterordner an (`YYYY/MM/YYYY-MM-DD`). */
  readonly format: string;
  /** Ordner der täglichen Notizen; leer für den Stamm. */
  readonly folder: string;
  /** Pfad der Vorlage, mit oder ohne `.md`; leer für keine. */
  readonly template: string;
  /** Beim Öffnen des Vaults die heutige Notiz öffnen. */
  readonly autorun: boolean;
}

export const DEFAULT_DAILY_NOTE_FORMAT = 'YYYY-MM-DD';

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Liest `daily-notes.json`; leere oder kaputte Werte bekommen die Voreinstellung. */
export function dailyNoteSettingsFromJson(json: Record<string, unknown>): DailyNoteSettings {
  return {
    format: text(json['format']) || DEFAULT_DAILY_NOTE_FORMAT,
    folder: normalizeFolder(text(json['folder'])),
    template: text(json['template']),
    autorun: json['autorun'] === true,
  };
}

/** Pfad der täglichen Notiz eines Tages, mit `.md`. */
export function dailyNotePath(settings: DailyNoteSettings, date: moment.Moment): string {
  const name = date.format(settings.format);
  return `${settings.folder === '' ? '' : `${settings.folder}/`}${name}.md`;
}

/**
 * Der Tag, zu dem eine Datei die tägliche Notiz ist, oder `null`. Der Pfad unterhalb des Ordners
 * muss genau dem Format entsprechen (strenges Parsen), damit andere Notizen im selben Ordner nicht
 * als Tage gelten.
 */
export function dailyNoteDate(settings: DailyNoteSettings, path: string): moment.Moment | null {
  const prefix = settings.folder === '' ? '' : `${settings.folder}/`;
  if (!path.startsWith(prefix) || !path.endsWith('.md')) return null;
  const name = path.slice(prefix.length, -'.md'.length);
  const date = moment(name, settings.format, true);
  return date.isValid() ? date.startOf('day') : null;
}

/**
 * Die nächste vorhandene tägliche Notiz vor (`-1`) oder nach (`1`) einem Tag, über Lücken
 * hinweg; `null`, wenn es keine gibt.
 */
export function adjacentDailyNote(
  settings: DailyNoteSettings,
  paths: Iterable<string>,
  date: moment.Moment,
  direction: 1 | -1,
): string | null {
  const day = date.clone().startOf('day').valueOf();
  let best: { path: string; time: number } | null = null;
  for (const path of paths) {
    const time = dailyNoteDate(settings, path)?.valueOf();
    if (time === undefined || Math.sign(time - day) !== direction) continue;
    if (!best || (direction === 1 ? time < best.time : time > best.time)) best = { path, time };
  }
  return best?.path ?? null;
}

/** Die vorhandene tägliche Notiz eines Tages oder `null`. */
export function getDailyNote(
  vault: Vault,
  settings: DailyNoteSettings,
  date: moment.Moment,
): VaultFile | null {
  return vault.getFile(dailyNotePath(settings, date));
}

/**
 * Text einer neuen täglichen Notiz aus der Vorlage: `{{date}}` im Format der täglichen Notizen
 * und mit dem Tag der Notiz, `{{time}}` mit der Uhrzeit von `now`, `{{title}}` als Dateiname.
 */
export function dailyNoteText(
  template: string,
  settings: DailyNoteSettings,
  date: moment.Moment,
  now: moment.Moment = moment(),
): string {
  const title = dailyNotePath(settings, date).split('/').pop()?.slice(0, -'.md'.length) ?? '';
  const reference = date
    .clone()
    .set({ hour: now.hour(), minute: now.minute(), second: now.second(), millisecond: 0 });
  return expandTemplate(template, {
    title,
    date: reference,
    dateFormat: settings.format,
    timeFormat: 'HH:mm',
  });
}

/**
 * Legt die tägliche Notiz eines Tages an, mit der Vorlage aus den Einstellungen (Bauplan 5, P4).
 * Fehlt die Vorlage, entsteht die Notiz leer, wie ohne Vorlage. Fehlende Ordner entstehen mit.
 */
export async function createDailyNote(
  vault: Vault,
  settings: DailyNoteSettings,
  date: moment.Moment,
  now: moment.Moment = moment(),
): Promise<VaultFile> {
  const templateFile = findTemplateFile(vault, settings.template);
  if (settings.template !== '' && !templateFile) {
    console.warn(`Vorlage für tägliche Notizen fehlt: ${settings.template}`);
  }
  const template = templateFile ? await vault.cachedRead(templateFile) : '';
  return vault.create(dailyNotePath(settings, date), dailyNoteText(template, settings, date, now));
}

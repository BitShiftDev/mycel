import { normalizePath, type MetadataCache, type Vault, type VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import { extractMetadata } from '@mycel/markdown';
import moment from 'moment';
import { readCurrent, saveOpenEditors, VaultChanges } from '../editor/vault-changes';
import { findTemplateFile } from '../templates/templates-settings';
import type { Workspace } from '../workspace/workspace';
import {
  applyComposerTemplate,
  mergeNoteText,
  movesWithRange,
  noteNameProblem,
  retargetLinks,
  type Retarget,
} from './composer-text';
import type { NoteComposerSettings } from './note-composer-settings';

export interface NoteComposerHost {
  readonly vault: Vault;
  readonly workspace: Workspace;
  readonly metadataCache: MetadataCache;
}

export interface ComposeResult {
  /** Die Notiz, in der der Text jetzt steht. */
  readonly file: VaultFile;
  /** Weitere Notizen, deren Verweise nachgezogen wurden. */
  readonly relinked: number;
  readonly changes: VaultChanges;
}

/** Führt `work` aus und nimmt bei einem Fehler zurück, was schon geschehen ist. */
async function transaction(
  host: NoteComposerHost,
  work: (changes: VaultChanges) => Promise<Omit<ComposeResult, 'changes'>>,
): Promise<ComposeResult> {
  await saveOpenEditors(host.workspace);
  await host.metadataCache.whenIdle();
  const changes = new VaultChanges(host.vault, host.workspace);
  try {
    return { ...(await work(changes)), changes };
  } catch (error) {
    await changes.undo();
    throw error;
  }
}

/** Zieht Verweise anderer Notizen auf `source` nach; liefert die Zahl geänderter Notizen. */
async function relink(
  host: NoteComposerHost,
  changes: VaultChanges,
  paths: readonly string[],
  retargetFrom: (path: string) => Retarget,
): Promise<number> {
  let count = 0;
  for (const path of paths) {
    const file = host.vault.getFile(path);
    if (!file) continue;
    const text = await readCurrent(host.vault, host.workspace, file);
    const next = retargetLinks(text, retargetFrom(path));
    if (next === text) continue;
    await changes.modify(file, next);
    count++;
  }
  return count;
}

/**
 * Hängt die Notiz `source` an `target` an (oder stellt sie voran), lenkt alle Verweise auf die
 * Quelle um und verschiebt sie in den Papierkorb (Bauplan 5, P4: note-composer). Alles zusammen
 * lässt sich über `changes` zurücknehmen, deshalb fragt niemand vorher nach.
 */
export function mergeNotes(
  host: NoteComposerHost,
  source: VaultFile,
  target: VaultFile,
  options: { readonly prepend?: boolean } = {},
): Promise<ComposeResult> {
  if (source === target) {
    return Promise.reject(new Error(t('noteComposer.mergeWithItself')));
  }
  const { metadataCache, vault, workspace } = host;
  return transaction(host, async (changes) => {
    const resolve = (path: string, from: string) => metadataCache.getFirstLinkpathDest(path, from);
    const linkTo = (file: VaultFile) => metadataCache.fileToLinktext(file, target.path);
    /** Verweise auf die Quelle zeigen danach aufs Ziel, im Ziel selbst auf die eigene Notiz. */
    const toTarget =
      (from: string): Retarget =>
      ({ path, subpath }) => {
        if (path === '' || resolve(path, from) !== source) return null;
        return { path: from === target.path && subpath ? '' : linkTo(target), subpath };
      };

    const sourceText = await readCurrent(vault, workspace, source);
    // Verweise der Quelle ziehen um: Was von ihrem neuen Ort aus woanders landete, wird genau.
    const moved = retargetLinks(sourceText, ({ path, subpath }) => {
      if (path === '') return null;
      const file = resolve(path, source.path);
      if (file === source) return { path: subpath ? '' : linkTo(target), subpath };
      if (!file || resolve(path, target.path) === file) return null;
      return { path: linkTo(file), subpath };
    });
    const referrers = [...metadataCache.getBacklinksForFile(source).keys()].filter(
      (path) => path !== source.path && path !== target.path,
    );

    const targetText = await readCurrent(vault, workspace, target);
    const merged = mergeNoteText(
      retargetLinks(targetText, toTarget(target.path)),
      moved,
      options.prepend,
    );
    // Erst die Verweise, solange sie noch auf die Quelle auflösen.
    const relinked = await relink(host, changes, referrers, toTarget);
    await changes.modify(target, merged);
    await changes.trash(source);
    return { file: target, relinked };
  });
}

/** Wohin eine Auswahl ausgelagert wird: in eine neue Notiz oder ans Ende einer vorhandenen. */
export type ExtractTarget = { readonly name: string } | { readonly file: VaultFile };

export interface ExtractOptions {
  readonly settings: NoteComposerSettings;
  /** Datums- und Zeitformat für die Variablen der Vorlage. */
  readonly formats: { readonly dateFormat: string; readonly timeFormat: string };
}

/** Pfad einer neuen Notiz: ohne `/` im Ordner der Ausgangsnotiz, sonst vom Vault-Stamm aus. */
export function extractedNotePath(name: string, source: VaultFile): string {
  const trimmed = name.trim().replace(/\.md$/i, '');
  const problem = noteNameProblem(trimmed);
  if (problem) throw new Error(problem);
  const folder = source.parent?.path ?? '/';
  const base = trimmed.includes('/') || folder === '/' ? trimmed : `${folder}/${trimmed}`;
  return normalizePath(`${base}.md`);
}

/**
 * Lagert den Bereich `from`–`to` der Notiz `source` aus (Bauplan 5, P4: note-composer) und setzt
 * an seine Stelle einen Link, eine Einbettung oder nichts. Verweise auf Überschriften und Blöcke,
 * die mitwandern, zeigen danach auf die neue Stelle.
 */
export function extractSelection(
  host: NoteComposerHost,
  source: VaultFile,
  range: { readonly from: number; readonly to: number },
  destination: ExtractTarget,
  options: ExtractOptions,
): Promise<ComposeResult> {
  const { metadataCache, vault, workspace } = host;
  return transaction(host, async (changes) => {
    const text = await readCurrent(vault, workspace, source);
    const selected = text.slice(range.from, range.to);
    if (selected.trim() === '') throw new Error(t('noteComposer.nothingSelected'));
    const existing = 'file' in destination ? destination.file : null;
    if (existing === source) throw new Error(t('noteComposer.alreadyInNote'));
    const targetPath =
      existing?.path ?? extractedNotePath((destination as { name: string }).name, source);

    const resolve = (path: string, from: string) => metadataCache.getFirstLinkpathDest(path, from);
    const linkTo = (file: VaultFile) => metadataCache.fileToLinktext(file, targetPath);
    const moves = movesWithRange(extractMetadata(text), range.from, range.to);
    const content = retargetLinks(selected, ({ path, subpath }) => {
      const file = path === '' ? source : resolve(path, source.path);
      if (file === source && subpath) {
        if (moves(subpath)) return path === '' ? null : { path: '', subpath };
        return { path: linkTo(source), subpath };
      }
      if (path === '' || !file || resolve(path, targetPath) === file) return null;
      return { path: linkTo(file), subpath };
    });

    let target: VaultFile;
    if (existing) {
      const current = await readCurrent(vault, workspace, existing);
      await changes.modify(existing, mergeNoteText(current, content));
      target = existing;
    } else {
      const title = targetPath.slice(targetPath.lastIndexOf('/') + 1, -'.md'.length);
      const template = findTemplateFile(vault, options.settings.template);
      if (!template && options.settings.template !== '') {
        throw new Error(t('noteComposer.templateMissing', { template: options.settings.template }));
      }
      const data = template
        ? applyComposerTemplate(await vault.cachedRead(template), content, source.basename, {
            title,
            date: moment(),
            ...options.formats,
          })
        : `${content.replace(/\s+$/, '')}\n`;
      target = await changes.create(targetPath, data);
    }

    const name = metadataCache.fileToLinktext(target, source.path);
    const { replacementText } = options.settings;
    const replacement =
      replacementText === 'none' ? '' : `${replacementText === 'embed' ? '!' : ''}[[${name}]]`;
    /** Verweise auf mitgewanderte Überschriften und Blöcke folgen ihnen. */
    const follow =
      (from: string): Retarget =>
      ({ path, subpath }) => {
        if (!subpath || !moves(subpath)) return null;
        if (path === '' ? from !== source.path : resolve(path, from) !== source) return null;
        return { path: from === target.path ? '' : name, subpath };
      };
    const rest = retargetLinks(
      text.slice(0, range.from) + replacement + text.slice(range.to),
      follow(source.path),
    );
    const referrers = [...metadataCache.getBacklinksForFile(source).keys()].filter(
      (path) => path !== source.path,
    );
    await changes.modify(source, rest);
    const relinked = await relink(host, changes, referrers, follow);
    return { file: target, relinked };
  });
}

import {
  normalizePath,
  parseLinktext,
  type LeafMode,
  type MetadataCache,
  type Vault,
  type VaultFile,
} from '@mycel/core';
import { focusEditor } from '../editor/focus-editor';
import type { Workspace } from '../workspace/workspace';
import type { LinkOpener } from './markdown-render-service';

/** Views, die zu einem Abschnitt oder Block springen können, etwa die `MarkdownView`. */
export interface SubpathTarget {
  revealSubpath(subpath: string): void;
}

function isSubpathTarget(view: unknown): view is SubpathTarget {
  return typeof (view as Partial<SubpathTarget> | null)?.revealSubpath === 'function';
}

export interface LinkOpenerOptions {
  readonly workspace: Workspace;
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  /**
   * Für Klicks des Nutzers: Das Ziel öffnet in der neuen Oberfläche als Spalte daneben
   * (`Workspace.followFile`). Die Plugin-API lässt das weg, `openLinkText` soll überall gleich sein.
   */
  readonly follow?: boolean;
}

/**
 * Öffnet Links wie `Workspace.openLinkText` (Bauplan 6.2, Stufe 1): Ziel über die Link-Auflösung
 * des Index suchen, fehlende Notizen anlegen, danach zum Abschnitt oder Block springen. Links nur
 * mit Unterpfad (`#Abschnitt`) bleiben in der Notiz.
 */
export function createLinkOpener(options: LinkOpenerOptions): LinkOpener {
  const { workspace, vault, metadataCache } = options;
  return async (linktext: string, sourcePath: string, mode: LeafMode) => {
    const { path, subpath } = parseLinktext(linktext);
    const file =
      path === ''
        ? vault.getFile(sourcePath)
        : (metadataCache.getFirstLinkpathDest(path, sourcePath) ?? (await createNote(vault, path)));
    if (!file) return;
    // `[[Bericht.docx]]` öffnet das Standardprogramm des Systems, wenn Mycel keine Ansicht hat.
    const target = path === '' ? false : mode;
    const leaf = await (options.follow
      ? workspace.followFile(file.path, target)
      : workspace.openFileOrSystem(file.path, target));
    if (subpath && isSubpathTarget(leaf?.view)) leaf.view.revealSubpath(subpath);
    if (options.follow) focusEditor(leaf);
  };
}

/**
 * Legt die Notiz zu einem Link ohne Ziel an. Die Endung `.md` kommt immer dazu, außer sie steht
 * schon da: `[[Version 1.2]]` ist eine Notiz, keine Datei mit Endung `.2`.
 */
async function createNote(vault: Vault, linkpath: string): Promise<VaultFile> {
  const base = normalizePath(linkpath);
  const path = base.toLowerCase().endsWith('.md') ? base : `${base}.md`;
  return vault.getFile(path) ?? vault.create(path, '');
}

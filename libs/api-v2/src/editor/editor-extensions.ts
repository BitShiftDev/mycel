import type { Extension } from '@codemirror/state';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import type { MarkdownView } from './markdown-view';

/**
 * Erweiterung für jeden Markdown-Editor: entweder ein festes CodeMirror-`Extension` oder eine
 * Funktion, die je Editor eines baut, etwa um ihm seine View mitzugeben.
 */
export type EditorExtensionSource = Extension | ((view: MarkdownView) => Extension);

/**
 * CodeMirror-Erweiterungen von eigenen Funktionen und Plugins für alle Markdown-Editoren
 * (Bauplan 6.2, Stufe 1: `registerEditorExtension`).
 *
 * Die Registry hält die Quellen als Referenz: Ein Plugin darf sein Array nach dem Anmelden ändern
 * und mit {@link refresh} (in der Plugin-API `workspace.updateOptions()`) übernehmen lassen. Offene
 * Editoren bauen ihre Erweiterungen dann neu, ohne Text, Auswahl oder Verlauf zu verlieren.
 */
export class EditorExtensionRegistry {
  private readonly sources: EditorExtensionSource[] = [];
  private readonly listeners = new Set<() => void>();

  /** Meldet eine Erweiterung an; offene Editoren übernehmen sie sofort. */
  register(source: EditorExtensionSource): Disposable {
    this.sources.push(source);
    this.refresh();
    return toDisposable(() => {
      const index = this.sources.indexOf(source);
      if (index < 0) return;
      this.sources.splice(index, 1);
      this.refresh();
    });
  }

  /** Die Erweiterungen für einen Editor, in der Reihenfolge der Anmeldung. */
  extensionsFor(view: MarkdownView): Extension[] {
    return this.sources.map((source) => (typeof source === 'function' ? source(view) : source));
  }

  /** Lässt alle offenen Editoren ihre Erweiterungen neu bauen. */
  refresh(): void {
    for (const listener of [...this.listeners]) listener();
  }

  /** Für Editoren: `listener` läuft nach jeder Änderung an der Registry. */
  onChange(listener: () => void): Disposable {
    this.listeners.add(listener);
    return toDisposable(() => this.listeners.delete(listener));
  }
}

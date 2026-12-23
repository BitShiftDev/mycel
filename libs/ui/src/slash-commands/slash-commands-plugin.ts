import { t } from '@mycel/i18n';
import {
  EditorSuggest,
  type EditorSuggestContext,
  type EditorSuggestTrigger,
  type MarkdownView,
  type Workbench,
} from '@mycel/api-v2';
import {
  rankCommands,
  renderCommandSuggestion,
  type CommandMatch,
} from '../command-palette/command-palette-plugin';
import type { CorePlugin } from '../session/core-plugin';

/**
 * `/` am Zeilenanfang oder nach Leerraum, danach die Abfrage bis zum Cursor. Die Abfrage beginnt
 * nicht mit Leerraum (`/ ` bleibt Text), darf aber Wörter trennen („/neuer tab“); ein weiterer
 * `/` beendet sie, damit Pfade wie `/usr/bin` keine Liste offen halten.
 */
const SLASH_TRIGGER = /(?:^|\s)\/((?:\S[^/\n]*)?)$/;

/**
 * Findet einen Slash-Befehl im Text vor dem Cursor.
 * @returns Abstand des `/` vom Zeilenanfang und die Abfrage dahinter, sonst `null`.
 */
export function findSlashTrigger(textBefore: string): { offset: number; query: string } | null {
  const match = SLASH_TRIGGER.exec(textBefore);
  if (!match) return null;
  const query = match[1] ?? '';
  return { offset: textBefore.length - query.length - 1, query };
}

/**
 * Befehle aus dem Editor heraus (Bauplan 5, P2: Slash-Befehle): `/` zeigt alle ausführbaren
 * Befehle, unscharf gefiltert wie in der Befehlspalette. Die Auswahl löscht `/abfrage` und führt
 * den Befehl aus; Befehle für den Editor (`editorCallback`) treffen so die Notiz, in der getippt
 * wurde.
 */
export class SlashCommandSuggest extends EditorSuggest<CommandMatch> {
  constructor(private readonly workbench: Workbench) {
    super(workbench);
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('common.run') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  onTrigger(view: MarkdownView, cursor: number): EditorSuggestTrigger | null {
    const line = view.editorView.state.doc.lineAt(cursor);
    const trigger = findSlashTrigger(line.text.slice(0, cursor - line.from));
    if (!trigger) return null;
    return { from: line.from + trigger.offset, to: cursor, query: trigger.query };
  }

  protected getSuggestions({ query }: EditorSuggestContext): CommandMatch[] {
    return rankCommands(this.workbench.commands.listEnabled(), query, []);
  }

  protected renderSuggestion(value: CommandMatch, el: HTMLElement): void {
    const { commands, keymap } = this.workbench;
    renderCommandSuggestion(value, el, keymap.isMac, commands.hotkeysOf(value.command.id));
  }

  protected selectSuggestion(
    { command }: CommandMatch,
    _event: unknown,
    context: EditorSuggestContext,
  ) {
    // Kein Tippen (`input.type`), damit das Löschen keine andere Liste auslöst.
    context.view.editorView.dispatch({
      changes: { from: context.from, to: context.to, insert: '' },
      userEvent: 'input.complete',
    });
    this.workbench.commands.execute(command.id);
  }
}

/** Slash-Befehle als internes Plugin; braucht den Editor aus `markdownEditorPlugin`. */
export const slashCommandsPlugin: CorePlugin = {
  id: 'slash-command',
  load({ workbench, disposables }) {
    const suggest = new SlashCommandSuggest(workbench);
    disposables.add(workbench.editorSuggests.register(suggest));
  },
};

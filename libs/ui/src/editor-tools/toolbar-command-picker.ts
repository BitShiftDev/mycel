import { t } from '@mycel/i18n';
import { PromptModal, type CommandDefinition, type Workbench } from '@mycel/api-v2';
import {
  rankCommands,
  renderCommandSuggestion,
  type CommandMatch,
} from '../command-palette/command-palette-plugin';

/**
 * Wählt einen Befehl für die Leiste. Anders als in der Befehlspalette stehen hier auch Befehle, die
 * gerade nicht gehen: In den Einstellungen ist keine Notiz aktiv.
 */
export class ToolbarCommandPicker extends PromptModal<CommandMatch> {
  constructor(
    private readonly workbench: Workbench,
    /** Was schon in der Leiste steht. */
    private readonly taken: ReadonlySet<string>,
    private readonly onChoice: (command: CommandDefinition) => void,
  ) {
    super(workbench);
    this.limit = 0;
    this.emptyStateText = t('commandPalette.noCommand');
    this.setPlaceholder(t('toolbarSettings.searchCommand'));
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('toolbarSettings.add') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  protected getSuggestions(query: string): CommandMatch[] {
    const commands = this.workbench.commands.list().filter(({ id }) => !this.taken.has(id));
    return rankCommands(commands, query, []);
  }

  protected renderSuggestion(value: CommandMatch, el: HTMLElement): void {
    const { commands, keymap } = this.workbench;
    renderCommandSuggestion(value, el, keymap.isMac, commands.hotkeysOf(value.command.id));
  }

  protected onChooseSuggestion({ command }: CommandMatch): void {
    this.onChoice(command);
  }
}

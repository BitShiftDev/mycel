import { currentLanguage, t } from '@mycel/i18n';
import {
  formatHotkey,
  prepareFuzzySearch,
  PromptModal,
  renderMatches,
  sortSearchResults,
  type CommandDefinition,
  type Hotkey,
  type SearchResult,
  type Workbench,
} from '@mycel/api-v2';
import { RecentChoices } from '../search-field/recent-choices';
import { SearchField } from '../search-field/search-field';
import type { CorePlugin } from '../session/core-plugin';

/** ID wie beim gleichnamigen Core-Plugin, das Plugins per `executeCommandById` aufrufen. */
export const COMMAND_PALETTE_COMMAND = 'command-palette:open';

export interface CommandMatch {
  readonly command: CommandDefinition;
  readonly match: SearchResult;
}

/**
 * Ordnet Befehle für die Befehlspalette. Ohne Anfrage stehen die zuletzt genutzten oben, danach
 * alle übrigen alphabetisch; mit Anfrage entscheidet die unscharfe Suche über den Namen.
 */
export function rankCommands(
  commands: readonly CommandDefinition[],
  query: string,
  recent: readonly string[],
): CommandMatch[] {
  if (query.trim() === '') {
    const byId = new Map(commands.map((command) => [command.id, command]));
    const recentCommands = recent.flatMap((id) => byId.get(id) ?? []);
    const recentIds = new Set(recentCommands.map((command) => command.id));
    const rest = commands
      .filter((command) => !recentIds.has(command.id))
      .sort((a, b) => a.name.localeCompare(b.name, currentLanguage()));
    return [...recentCommands, ...rest].map((command) => ({
      command,
      match: { score: 0, matches: [] },
    }));
  }
  const search = prepareFuzzySearch(query);
  const results = commands.flatMap((command) => {
    const match = search(command.name);
    return match ? [{ command, match }] : [];
  });
  sortSearchResults(results);
  return results;
}

/**
 * Zeichnet einen Befehl als Vorschlag: Name mit hervorgehobenen Treffern, rechts die Kürzel.
 * Befehlspalette und Slash-Befehle teilen diese Darstellung.
 */
export function renderCommandSuggestion(
  { command, match }: CommandMatch,
  el: HTMLElement,
  isMac: boolean,
  hotkeys: readonly Hotkey[] = command.hotkeys ?? [],
): void {
  const document = el.ownerDocument;
  el.classList.add('mod-complex');
  const contentEl = document.createElement('div');
  contentEl.className = 'suggestion-content';
  const titleEl = document.createElement('div');
  titleEl.className = 'suggestion-title';
  renderMatches(titleEl, command.name, match.matches);
  contentEl.append(titleEl);
  el.append(contentEl);

  if (hotkeys.length === 0) return;
  const auxEl = document.createElement('div');
  auxEl.className = 'suggestion-aux';
  for (const hotkey of hotkeys) {
    const kbdEl = document.createElement('kbd');
    kbdEl.className = 'suggestion-hotkey';
    kbdEl.textContent = formatHotkey(hotkey, isMac);
    auxEl.append(kbdEl);
  }
  el.append(auxEl);
}

class CommandPaletteModal extends PromptModal<CommandMatch> {
  constructor(
    private readonly workbench: Workbench,
    private readonly recent: RecentChoices,
  ) {
    super(workbench);
    this.limit = 0;
    this.emptyStateText = t('commandPalette.noCommand');
    this.setPlaceholder(t('commandPalette.placeholder'));
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('common.run') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  protected getSuggestions(query: string): CommandMatch[] {
    const commands = this.workbench.commands
      .listEnabled()
      .filter((command) => command.id !== COMMAND_PALETTE_COMMAND);
    return rankCommands(commands, query, this.recent.commands);
  }

  protected renderSuggestion(value: CommandMatch, el: HTMLElement): void {
    const { commands, keymap } = this.workbench;
    renderCommandSuggestion(value, el, keymap.isMac, commands.hotkeysOf(value.command.id));
  }

  protected onChooseSuggestion({ command }: CommandMatch): void {
    this.recent.addCommand(command.id);
    this.workbench.commands.execute(command.id);
  }
}

/**
 * Befehlspalette als internes Plugin (Bauplan 5, P2): alle ausführbaren Befehle der App und der
 * Plugins, unscharf durchsuchbar, mit ihren Kürzeln. Öffnet mit Strg+P (⌘P unter macOS).
 *
 * Die zuletzt genutzten Befehle merkt sie sich, solange der Vault offen ist. In der neuen
 * Oberfläche öffnet derselbe Befehl das gemeinsame Suchfeld.
 */
export const commandPalettePlugin: CorePlugin = {
  id: 'command-palette',
  load({ workbench, injector, disposables }) {
    disposables.add(
      workbench.commands.register({
        id: COMMAND_PALETTE_COMMAND,
        name: t('commands.openCommandPalette'),
        icon: 'terminal',
        hotkeys: [{ modifiers: ['Mod'], key: 'P' }],
        run: () => {
          // In der neuen Oberfläche ist es das gemeinsame Suchfeld, auf Befehle eingestellt.
          if (workbench.appearance.usesNewDesign) injector.get(SearchField).open('commands');
          else void new CommandPaletteModal(workbench, injector.get(RecentChoices)).open();
        },
      }),
    );
  },
};

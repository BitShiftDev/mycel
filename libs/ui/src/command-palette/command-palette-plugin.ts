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
import type { CorePlugin } from '../session/core-plugin';

/** ID wie beim gleichnamigen Core-Plugin, das Plugins per `executeCommandById` aufrufen. */
export const COMMAND_PALETTE_COMMAND = 'command-palette:open';
/** So viele zuletzt genutzte Befehle stehen bei leerer Eingabe oben. */
const RECENT_LIMIT = 20;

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
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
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
    private readonly recent: string[],
  ) {
    super(workbench);
    this.limit = 0;
    this.emptyStateText = 'Kein Befehl gefunden.';
    this.setPlaceholder('Befehl eingeben …');
    this.setInstructions([
      { command: '↑↓', purpose: 'Auswählen' },
      { command: '↵', purpose: 'Ausführen' },
      { command: 'Esc', purpose: 'Schließen' },
    ]);
  }

  protected getSuggestions(query: string): CommandMatch[] {
    const commands = this.workbench.commands
      .listEnabled()
      .filter((command) => command.id !== COMMAND_PALETTE_COMMAND);
    return rankCommands(commands, query, this.recent);
  }

  protected renderSuggestion(value: CommandMatch, el: HTMLElement): void {
    const { commands, keymap } = this.workbench;
    renderCommandSuggestion(value, el, keymap.isMac, commands.hotkeysOf(value.command.id));
  }

  protected onChooseSuggestion({ command }: CommandMatch): void {
    const index = this.recent.indexOf(command.id);
    if (index >= 0) this.recent.splice(index, 1);
    this.recent.unshift(command.id);
    this.recent.length = Math.min(this.recent.length, RECENT_LIMIT);
    this.workbench.commands.execute(command.id);
  }
}

/**
 * Befehlspalette als internes Plugin (Bauplan 5, P2): alle ausführbaren Befehle der App und der
 * Plugins, unscharf durchsuchbar, mit ihren Kürzeln. Öffnet mit Strg+P (⌘P unter macOS).
 *
 * Die zuletzt genutzten Befehle merkt sie sich, solange der Vault offen ist.
 */
export const commandPalettePlugin: CorePlugin = {
  id: 'command-palette',
  load({ workbench, disposables }) {
    const recent: string[] = [];
    disposables.add(
      workbench.commands.register({
        id: COMMAND_PALETTE_COMMAND,
        name: 'Befehlspalette öffnen',
        icon: 'terminal',
        hotkeys: [{ modifiers: ['Mod'], key: 'P' }],
        run: () => new CommandPaletteModal(workbench, recent).open(),
      }),
    );
  },
};

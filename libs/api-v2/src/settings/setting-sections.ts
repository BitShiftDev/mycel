import { t, textComparer } from '@mycel/i18n';
import type { SettingTabContribution } from '../workbench/workbench';

/** Eine Gruppe der Tab-Liste mit ihren Tabs in der Reihenfolge der Anzeige. */
export interface SettingSection {
  /** Überschrift; `null` bei „Über Mycel“, das ohne Überschrift am Ende steht. */
  readonly title: string | null;
  readonly tabs: readonly SettingTabContribution[];
}

/**
 * Gruppen und Reihenfolge der Tabs von Mycel. Die Tabs melden sich zu verschiedenen Zeiten an, manche
 * erst mit nachgeladenem Code; ihre Position hängt deshalb nie an der Anmeldung. Ein neuer Tab gehört
 * hier eingetragen, sonst steht er am Ende von „Allgemein“.
 */
const LAYOUT = [
  { title: 'settings.groupGeneral', ids: ['appearance', 'profile', 'hotkeys'] },
  { title: 'settings.groupEditor', ids: ['format-toolbar', 'spellcheck'] },
  { title: 'settings.groupFiles', ids: ['file-explorer', 'attachments'] },
  {
    title: 'settings.groupNotes',
    ids: ['daily-notes', 'templates', 'note-composer', 'tasks'],
  },
  { title: 'settings.groupSync', ids: ['sync', 'file-recovery'] },
  { title: 'settings.groupPlugins', ids: ['community-plugins'], withPlugins: true },
  { title: null, ids: ['about'] },
] as const satisfies readonly {
  title: string | null;
  ids: readonly string[];
  withPlugins?: boolean;
}[];

const PLACED = new Set<string>(LAYOUT.flatMap(({ ids }) => ids));

/** Ordnet Tabs in ihre Gruppen, Tabs von Plugins nach Namen; leere Gruppen fehlen. */
export function settingSections(tabs: readonly SettingTabContribution[]): SettingSection[] {
  const own = tabs.filter(({ group }) => group !== 'plugins');
  const compare = textComparer();
  const plugins = tabs
    .filter(({ group }) => group === 'plugins')
    .sort((a, b) => compare(a.name, b.name));
  const unplaced = own.filter(({ id }) => !PLACED.has(id));
  return LAYOUT.map((section, index) => ({
    title: section.title === null ? null : t(section.title),
    tabs: [
      ...section.ids.flatMap((id) => own.find((tab) => tab.id === id) ?? []),
      ...(index === 0 ? unplaced : []),
      ...('withPlugins' in section ? plugins : []),
    ],
  })).filter((section) => section.tabs.length > 0);
}

/** Alle Tabs in der Reihenfolge, in der die Liste sie zeigt. */
export const orderedSettingTabs = (
  tabs: readonly SettingTabContribution[],
): SettingTabContribution[] => settingSections(tabs).flatMap((section) => section.tabs);

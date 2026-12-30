// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { SettingTabContribution, SettingTabGroup } from '../workbench/workbench';
import { orderedSettingTabs, settingSections } from './setting-sections';

const tab = (id: string, group: SettingTabGroup = 'app', name = id): SettingTabContribution => ({
  id,
  name,
  group,
  containerEl: document.createElement('div'),
  display: () => undefined,
  hide: () => undefined,
});
const sections = (...tabs: SettingTabContribution[]) =>
  settingSections(tabs).map(({ title, tabs: items }) => [title, items.map(({ id }) => id)]);

describe('settingSections', () => {
  it('ordnet Tabs unabhängig von der Anmeldung und lässt leere Gruppen weg', () => {
    expect(
      sections(
        tab('about'),
        tab('attachments'),
        tab('hotkeys'),
        tab('file-explorer'),
        tab('appearance'),
      ),
    ).toEqual([
      ['Allgemein', ['appearance', 'hotkeys']],
      ['Dateien', ['file-explorer', 'attachments']],
      [null, ['about']],
    ]);
  });

  it('sortiert Tabs von Plugins nach Namen unter „Community-Plugins“', () => {
    expect(
      sections(
        tab('t', 'plugins', 'Templater'),
        tab('i', 'plugins', 'importer'),
        tab('community-plugins'),
        tab('u', 'plugins', 'Übersicht'),
      ),
    ).toEqual([['Plugins', ['community-plugins', 'i', 't', 'u']]]);
  });

  it('hält ein Plugin mit der ID eines eigenen Tabs bei den Plugins', () => {
    expect(sections(tab('templates', 'plugins'), tab('about'))).toEqual([
      ['Plugins', ['templates']],
      [null, ['about']],
    ]);
  });

  it('zeigt einen Tab ohne feste Stelle am Ende von „Allgemein“', () => {
    expect(
      orderedSettingTabs([tab('neu'), tab('sync'), tab('profile')]).map(({ id }) => id),
    ).toEqual(['profile', 'neu', 'sync']);
  });
});

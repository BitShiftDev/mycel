// @vitest-environment jsdom
import { MemoryVaultAdapter, Vault, VaultConfig } from '@mycel/core';
import { afterEach, describe, expect, it } from 'vitest';
import { ViewRegistry } from '../views/view-registry';
import { FileVisibility } from './file-visibility';
import { FileVisibilitySettingTab } from './file-visibility-tab';

async function setup() {
  const adapter = new MemoryVaultAdapter({
    'a.md': '',
    'Bild.png': '',
    'x.docx': '',
    'y.docx': '',
    'z.csv': '',
    '.mycel/file-explorer.json': JSON.stringify({ shownExtensions: ['csv', 'alt'] }),
  });
  const vault = new Vault(adapter);
  await vault.load();
  const config = new VaultConfig(adapter);
  await config.load();
  const views = new ViewRegistry();
  views.registerExtensions(['md'], 'markdown');
  const visibility = new FileVisibility({ views, config });
  const tab = new FileVisibilitySettingTab(document.createElement('div'), visibility, vault);
  document.body.append(tab.containerEl);
  tab.display();
  return { vault, visibility, tab };
}

function control(tab: FileVisibilitySettingTab, key: string): HTMLElement {
  const el = tab.containerEl.querySelector<HTMLElement>(`[data-setting="${key}"]`);
  if (!el) throw new Error(`Bedienelement ${key} fehlt.`);
  return el;
}

function names(tab: FileVisibilitySettingTab): string[] {
  return [...tab.containerEl.querySelectorAll('.setting-item-name')].map(
    (el) => el.textContent ?? '',
  );
}

afterEach(() => document.body.replaceChildren());

describe('FileVisibilitySettingTab', () => {
  it('lists the formats of the vault with their state', async () => {
    const { tab } = await setup();
    expect(names(tab)).toEqual([
      'Unterstützte Formate',
      'Alle Dateien anzeigen',
      'Weitere Dateiformate',
      '.docx',
      '.csv',
      '.alt',
    ]);
    expect(tab.containerEl.textContent).toContain('.md (1), .png (1)');
    expect(tab.containerEl.textContent).toContain('2 Dateien ausgeblendet.');
    expect(control(tab, 'extension:docx').getAttribute('aria-checked')).toBe('false');
    expect(control(tab, 'extension:csv').getAttribute('aria-checked')).toBe('true');
    expect(tab.containerEl.textContent).toContain('Keine Dateien im Vault.');
  });

  it('applies switches at once and redraws itself', async () => {
    const { vault, visibility, tab } = await setup();
    control(tab, 'extension:docx').focus();
    control(tab, 'extension:docx').click();
    await Promise.resolve();
    expect(visibility.settings.shownExtensions).toEqual(['alt', 'csv', 'docx']);
    expect(control(tab, 'extension:docx').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(control(tab, 'extension:docx'));

    control(tab, 'show-all').click();
    expect(visibility.settings.showAllFiles).toBe(true);
    expect(tab.containerEl.textContent).toContain('stehen sie alle im Dateibaum');

    await vault.create('neu.pptx', '');
    expect(names(tab)).toContain('.pptx');

    tab.hide();
    expect(tab.containerEl.childElementCount).toBe(0);
    await vault.create('noch.key', '');
    expect(tab.containerEl.childElementCount).toBe(0);
  });
});

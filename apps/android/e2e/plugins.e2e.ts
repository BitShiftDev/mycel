import { expect, test } from './phone';

/** Zeigt, was ein Plugin über das Gerät erfährt, und nutzt Fenster, Teilung und einen Hinweis. */
const MOBILE_PLUGIN = `
const { ItemView, Modal, Notice, Platform, Plugin, requestUrl } = require('obsidian');
class View extends ItemView {
  getViewType() { return 'probe'; }
  getDisplayText() { return 'Probe'; }
  async onOpen() {
    this.contentEl.createDiv({ cls: 'probe', text: JSON.stringify({
      mobile: Platform.isMobile && Platform.isMobileApp && Platform.isPhone && this.app.isMobile,
      desktop: Platform.isDesktop || Platform.isDesktopApp,
      android: Platform.isAndroidApp,
      body: document.body.hasClass('is-mobile') && document.body.hasClass('is-phone'),
    }) });
  }
}
module.exports = class extends Plugin {
  async onload() {
    this.registerView('probe', (leaf) => new View(leaf));
    this.addRibbonIcon('dice', 'Probe öffnen', async () => {
      const leaf = this.app.workspace.getLeaf('split');
      await leaf.setViewState({ type: 'probe', active: true });
      new Notice('Offen');
    });
  }
};
`;

const NEEDS_NODE = `
const fs = require('fs');
module.exports = class extends require('obsidian').Plugin { onload() { fs.readFileSync('/'); } };
`;

const plugin = (id: string, main: string, extra: object = {}) => ({
  [`.obsidian/plugins/${id}/manifest.json`]: JSON.stringify({
    id,
    name: id,
    version: '1.0.0',
    minAppVersion: '1.0.0',
    author: 'Mycel',
    description: 'Prüfung',
    ...extra,
  }),
  [`.obsidian/plugins/${id}/main.js`]: main,
});

test.use({
  files: {
    'Start.md': '# Start\n',
    ...plugin('probe', MOBILE_PLUGIN),
    ...plugin('nur-rechner', MOBILE_PLUGIN, { isDesktopOnly: true }),
    ...plugin('braucht-node', NEEDS_NODE),
    '.obsidian/community-plugins.json': '["probe","nur-rechner","braucht-node"]',
  },
});

test('Plugins erkennen das Handy, und die übrigen sagen, warum sie nicht laufen', async ({
  phone,
}) => {
  const { page } = phone;
  await page
    .locator('.mycel-trust-prompt')
    .getByRole('button', { name: 'Vertrauen und aktivieren' })
    .tap();

  await expect(page.locator('.notice', { hasText: 'Ein Community-Plugin' })).toBeVisible();
  await phone.openDrawer('left');
  await page.locator('.side-dock-ribbon-action[aria-label="Probe öffnen"]').tap();
  await expect(page.locator('.mod-root .probe')).toHaveText(
    JSON.stringify({ mobile: true, desktop: false, android: true, body: true }),
  );
  await expect(page.locator('.mod-left-split')).toBeHidden();

  await phone.openDrawer('left');
  await page.getByRole('button', { name: 'Einstellungen' }).first().tap();
  // Hinweise liegen kurz über dem unteren Rand; ein Tipp räumt sie weg.
  await page.locator('.notice', { hasText: 'Ein Community-Plugin' }).tap();
  await page.locator('.notice', { hasText: 'Offen' }).tap();
  await page.locator('.vertical-tab-nav-item', { hasText: 'Community-Plugins' }).tap();
  const entry = (id: string) => page.locator(`[data-plugin-id="${id}"]`);
  await expect(entry('nur-rechner')).toContainText('läuft laut seinem Autor nur am Computer');
  await expect(entry('braucht-node')).toContainText('gibt es nur am Computer');
  await expect(entry('probe')).not.toContainText('Computer');
});

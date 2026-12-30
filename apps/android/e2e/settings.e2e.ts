import { expect, test } from './phone';

test('die Einstellungen stehen in Gruppen, und „Zurück“ führt an dieselbe Stelle der Liste', async ({
  phone,
}) => {
  const { page } = phone;
  await phone.openDrawer('left');
  await page.getByRole('button', { name: 'Einstellungen' }).first().tap();
  const list = page.locator('.modal .vertical-tab-header');
  await expect(list.locator('.vertical-tab-header-group-title')).toHaveText([
    'Allgemein',
    'Editor',
    'Dateien',
    'Notizen und Aufgaben',
    'Sync und Sicherung',
    'Plugins',
  ]);
  const tabs = list.locator('.vertical-tab-nav-item');
  await expect(tabs.first()).toHaveText('Darstellung');
  await expect(tabs.last()).toHaveText('Über Mycel');

  const plugins = tabs.filter({ hasText: 'Community-Plugins' });
  await plugins.scrollIntoViewIfNeeded();
  const scrolled = await list.evaluate((el) => el.scrollTop);
  expect(scrolled).toBeGreaterThan(0);
  await plugins.tap();
  await expect(list).toBeHidden();
  phone.host.tell('back');
  await expect(list).toBeVisible();
  expect(await list.evaluate((el) => el.scrollTop)).toBe(scrolled);

  // Beim Suchen stehen statt der Liste die Treffer da, aus jedem Tab die passenden Zeilen.
  await page.locator('.mycel-settings-search').fill('Ordner für Anhänge');
  await expect(page.locator('.modal')).toContainText('Ordner für Anhänge');
  await expect(list.locator('.vertical-tab-header-group').first()).toBeHidden();
  expect(phone.errors).toEqual([]);
});

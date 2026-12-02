import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 5, P1: Tabs ziehen und teilen, Teilungen in der Größe ändern und einen Tab in ein
 * eigenes Fenster (Popout) verschieben, in dem der Editor weiter speichert.
 */
test('Tabs lassen sich teilen, verschieben und in ein eigenes Fenster holen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-layout-'));
  try {
    await writeFile(path.join(root, 'Alpha.md'), 'Alpha');
    await writeFile(path.join(root, 'Beta.md'), 'Beta');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    await explorer.locator('[data-path="Alpha.md"]').click();
    await explorer.locator('[data-path="Beta.md"]').click({ modifiers: ['Control'] });

    const main = window.locator('.workspace-split.mod-root');
    await expect(main.locator('.workspace-tab-header')).toHaveText(['Alpha', 'Beta']);

    // Beta an den rechten Rand ziehen: Daneben entsteht eine zweite Tab-Gruppe.
    const content = main.locator('.workspace-tab-container').first();
    const box = (await content.boundingBox())!;
    await main
      .locator('.workspace-tab-header', { hasText: 'Beta' })
      .dragTo(content, { targetPosition: { x: box.width - 10, y: box.height / 2 } });
    const groups = main.locator(':scope > .workspace-tabs');
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(1).locator('.workspace-tab-header')).toHaveText(['Beta']);

    // Den Trenngriff ziehen: Die linke Gruppe wird breiter.
    const handle = main.locator(':scope > .workspace-leaf-resize-handle');
    const before = (await groups.nth(0).boundingBox())!.width;
    const handleBox = (await handle.boundingBox())!;
    await window.mouse.move(handleBox.x + 0.5, handleBox.y + handleBox.height / 2);
    await window.mouse.down();
    await window.mouse.move(handleBox.x + 120, handleBox.y + handleBox.height / 2, { steps: 5 });
    await window.mouse.up();
    await expect
      .poll(async () => (await groups.nth(0).boundingBox())!.width)
      .toBeGreaterThan(before + 100);

    // Alpha über das Kontextmenü in ein eigenes Fenster verschieben.
    const popoutPromise = app.waitForEvent('window');
    await main.locator('.workspace-tab-header', { hasText: 'Alpha' }).click({ button: 'right' });
    await window.locator('.menu .menu-item', { hasText: 'In neues Fenster verschieben' }).click();
    const popout = await popoutPromise;
    popout.on('pageerror', (error) => consoleErrors.push(error.message));

    const popoutEditor = popout.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
    await expect(popoutEditor).toHaveText('Alpha');
    await expect(popout.locator('.workspace-tab-header.is-active')).toContainText('Alpha');
    await expect(popout).toHaveTitle('Alpha – Mycel');
    // Styles sind gespiegelt: Die Tab-Leiste ist wie im Hauptfenster eine Flex-Zeile.
    await expect(popout.locator('.workspace-tab-header-container')).toHaveCSS('display', 'flex');
    // Farbschema wie im Hauptfenster; welches, hängt beim Standard „Wie das System“ vom Desktop ab.
    const mainBodyClass = await window.locator('body').getAttribute('class');
    await expect(popout.locator('body')).toHaveClass(mainBodyClass ?? '');
    // Im Hauptfenster bleibt nur Beta; Alphas leere Gruppe ist verschwunden, Beta füllt die Breite.
    await expect(main.locator('.workspace-tab-header')).toHaveText(['Beta']);
    await expect(groups).toHaveCount(1);
    const mainWidth = (await main.boundingBox())!.width;
    expect((await groups.first().boundingBox())!.width).toBeGreaterThan(mainWidth - 2);

    // Der Editor im Popout speichert wie im Hauptfenster.
    await popoutEditor.click();
    await popout.keyboard.press('End');
    await popout.keyboard.type(' im Fenster');
    await expect.poll(() => readFile(path.join(root, 'Alpha.md'), 'utf8')).toBe('Alpha im Fenster');

    await expect
      .poll(async () =>
        readFile(path.join(root, '.mycel', 'workspace.json'), 'utf8').catch(() => ''),
      )
      .toContain('"type": "window"');

    // Schließt der Nutzer das Fenster, schließen seine Tabs mit; das Layout vergisst es.
    await popout.close();
    await expect
      .poll(
        async () =>
          JSON.parse(await readFile(path.join(root, '.mycel', 'workspace.json'), 'utf8')).floating,
      )
      .toEqual([]);
    await expect(main.locator('.workspace-tab-header')).toHaveText(['Beta']);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

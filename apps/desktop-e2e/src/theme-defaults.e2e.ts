import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 9.1, Punkt 3 (Standard-Theme): Der Fokusring ist eine Rolle und gilt für alles, was man
 * per Tastatur erreicht; Bewegung fällt bei `prefers-reduced-motion` weg; ein Titel wird in einer
 * fast leeren Tab-Leiste nicht gekürzt. Ein Fremd-Theme, das nur die Rollen ändert, greift ohne
 * weitere Regeln, und die Klassenstruktur bleibt unberührt.
 */
test('Standard-Theme: Fokusring, Bewegung und Tab-Breite; Fremd-Theme ändert nur Rollen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-theme-defaults-'));
  try {
    const config = path.join(root, '.obsidian');
    await mkdir(path.join(config, 'themes', 'Fremd'), { recursive: true });
    await writeFile(
      path.join(config, 'themes', 'Fremd', 'theme.css'),
      // Ein Theme im Stil der Community: nur Variablen, keine eigenen Selektoren.
      'body { --mycel-focus-ring-width: 3px; --mycel-focus-ring-offset: 0px; }',
    );
    await writeFile(
      path.join(config, 'themes', 'Fremd', 'manifest.json'),
      JSON.stringify({ name: 'Fremd', version: '1.0.0' }),
    );
    await writeFile(path.join(config, 'appearance.json'), JSON.stringify({ cssTheme: 'Fremd' }));
    await writeFile(path.join(root, 'Betriebliche Informationen.md'), 'Inhalt');
    await mkdir(path.join(root, 'Projekte'), { recursive: true });
    await writeFile(path.join(root, 'Projekte', 'Plan.md'), 'Plan');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    const body = window.locator('body');
    await expect
      .poll(() =>
        body.evaluate((el) => getComputedStyle(el).getPropertyValue('--mycel-focus-ring-width')),
      )
      .toBe('3px');

    // Fokusring: eine Probe-Schaltfläche ohne eigene Regel nimmt die Rolle des Fremd-Themes.
    // Nach einer echten Taste gilt der Fokus per Skript als sichtbar (`:focus-visible`).
    await window.keyboard.press('Shift');
    const ring = await window.evaluate(() => {
      const probe = document.createElement('button');
      probe.textContent = 'Probe';
      document.body.append(probe);
      probe.focus();
      const style = getComputedStyle(probe);
      const result = {
        style: style.outlineStyle,
        // Chromium rundet auf Gerätepixel (bei 1,75 facher Skalierung ergibt 3 px 2,857 px).
        width: Math.round(parseFloat(style.outlineWidth)),
        offset: style.outlineOffset,
      };
      probe.remove();
      return result;
    });
    expect(ring).toEqual({ style: 'solid', width: 3, offset: '0px' });

    // Bewegung: ohne Rückfall hielte die Probe eine Sekunde, mit `reduce` praktisch keine Zeit.
    const duration = () =>
      window.evaluate(() => {
        const probe = document.createElement('div');
        probe.style.transition = 'color 1s';
        probe.style.animation = 'none';
        document.body.append(probe);
        const value = getComputedStyle(probe).transitionDuration;
        probe.remove();
        return value;
      });
    await window.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await duration()).toBe('1s');
    await window.emulateMedia({ reducedMotion: 'reduce' });
    // Chromium schreibt 0.01 ms als „1e-05s“.
    expect(parseFloat(await duration())).toBeLessThan(0.001);
    await window.emulateMedia({ reducedMotion: 'no-preference' });

    // Tab-Breite: der Titel eines einzelnen Tabs steht ungekürzt da.
    await window
      .locator('.mod-left-split .nav-files-container [data-path="Betriebliche Informationen.md"]')
      .click();
    const title = window
      .locator('.workspace-tab-header-inner-title', { hasText: 'Betriebliche Informationen' })
      .first();
    await expect(title).toBeVisible();
    const clipped = await title.evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(clipped).toBe(false);

    // Flächen (Befund 3): kein sichtbarer Rand, aber ein Helligkeitsunterschied zum Rahmen.
    const surfaces = await window.evaluate(() => {
      const pane = getComputedStyle(document.querySelector('.mod-root .workspace-tab-container')!);
      return {
        border: pane.borderTopColor,
        pane: pane.backgroundColor,
        frame: getComputedStyle(document.querySelector('.workspace')!).backgroundColor,
      };
    });
    expect(surfaces.border).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    expect(surfaces.pane).not.toBe(surfaces.frame);

    // Brotkrumen (Befund 1): Der Ordner steht in der Kopfzeile, der Titel bleibt.
    await window.locator('.nav-files-container [data-path="Projekte"]').click();
    await window.locator('.nav-files-container [data-path="Projekte/Plan.md"]').click();
    await expect(window.locator('.mod-root .view-header-crumb').first()).toHaveText('Projekte');
    await expect(window.locator('.mod-root .view-header-title').first()).toHaveText('Plan');

    // Knopfleiste im Dateibaum und Seitenleisten-Knöpfe (Befund 2).
    await window.locator('.nav-header button[aria-label="Neue Notiz"]').click();
    await expect(
      window.locator('.nav-files-container [data-path="Projekte/Unbenannt.md"]'),
    ).toBeVisible();
    const rightToggle = window.locator('.mycel-sidebar-toggle.mod-right');
    await expect(rightToggle).toHaveAttribute('aria-pressed', 'false');
    await rightToggle.click();
    await expect(rightToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(rightToggle).toHaveAttribute('aria-label', 'Rechte Seitenleiste ausblenden');

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

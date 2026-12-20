import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const NOTE = `# Formeln

Satz mit $a^2 + b^2 = c^2$ darin. [Link]($x$) kostet 5 $.

$$
\\sum_{i=1}^{n} i \\href{javascript:alert(1)}{x}
$$

\`\`\`mermaid
flowchart LR
  A[Anfang] --> B[Ende]
\`\`\`

\`\`\`ts
const answer: number = 42;
\`\`\`

\`\`\`dataprobe
x
\`\`\`
`;

/** Plugin, das die Bibliotheken über die öffentliche API nutzt (`obsidian.d.ts`). */
const PLUGIN = `
const obsidian = require('obsidian');
module.exports = class extends obsidian.Plugin {
  onload() {
    this.registerMarkdownCodeBlockProcessor('dataprobe', async (source, el) => {
      await obsidian.loadMathJax();
      el.append(obsidian.renderMath('y_1', false));
      await obsidian.finishRenderMath();
      const mermaid = await obsidian.loadMermaid();
      const prism = await obsidian.loadPrism();
      el.createDiv({
        cls: 'probe-result',
        text: [mermaid === window.mermaid, prism === window.Prism, !!window.MathJax].join(' '),
      });
    });
  }
};
`;

/**
 * Bauplan 5, P4: MathJax, Mermaid und Prism laden aus den Dateien der App und laufen im Renderer
 * mit Node-Zugriff, was sich in jsdom nicht prüfen lässt.
 */
test('Formeln, Diagramme und Syntaxfarben in Editor, Leseansicht und Plugin-API', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-rich-'));
  try {
    await writeFile(path.join(root, 'Formeln.md'), NOTE);
    const plugin = path.join(root, '.obsidian/plugins/probe');
    await mkdir(plugin, { recursive: true });
    await writeFile(
      path.join(plugin, 'manifest.json'),
      JSON.stringify({ id: 'probe', name: 'Probe', version: '1.0.0', minAppVersion: '1.0.0' }),
    );
    await writeFile(path.join(plugin, 'main.js'), PLUGIN);
    await writeFile(path.join(root, '.obsidian/community-plugins.json'), '["probe"]');

    await window.evaluate((vaultRoot) => {
      localStorage.setItem('mycel.pluginTrust', JSON.stringify({ [vaultRoot]: true }));
    }, root);
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Formeln.md"]').click();

    const editor = window.locator('.markdown-source-view');
    await expect(editor.locator('.cm-preview-math mjx-container')).toBeVisible();
    await expect(editor.locator('.cm-math-preview mjx-container').first()).toBeVisible();
    await expect(editor.locator('.cm-preview-diagram svg')).toBeVisible({ timeout: 15_000 });
    await expect(editor.locator('.cm-keyword', { hasText: 'const' })).toBeVisible();
    await window.screenshot({ path: 'test-results/rich-editor.png' });

    await window.getByRole('button', { name: 'Leseansicht (Strg+E)' }).click();
    const reading = window.locator('.markdown-reading-view');
    await expect(reading.locator('div.math-block mjx-container')).toBeVisible();
    await expect(reading.locator('.mermaid svg')).toContainText('Anfang', { timeout: 15_000 });
    await expect(reading.locator('.token.keyword', { hasText: 'const' })).toBeVisible();
    await expect(reading.locator('.probe-result')).toHaveText('true true true');
    await expect(reading.locator('a[href^="javascript:"]')).toHaveCount(0);
    await window.screenshot({ path: 'test-results/rich-reading.png' });

    await window.keyboard.press('Control+p');
    await window.keyboard.type('dunkel');
    await window.keyboard.press('Enter');
    await expect(window.locator('body.theme-dark')).toBeVisible();
    await expect(reading.locator('.mermaid svg')).toContainText('Anfang');
    await window.waitForTimeout(500);
    await window.screenshot({ path: 'test-results/rich-dark.png' });

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/**
 * Mit „Bewegung reduzieren“ verkürzte die Regel in `styles.css` jeden Übergang auf 0,01 ms, auch
 * im Inneren von SVGs. Mermaid maß seine Beschriftungen dadurch im ersten Moment eines Übergangs,
 * und der Ausschnitt (`viewBox`) schnitt das Diagramm rechts ab.
 */
test('Diagramm passt bei reduzierter Bewegung in seinen Ausschnitt', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-motion-'));
  try {
    await writeFile(
      path.join(root, 'Diagramm.md'),
      '```mermaid\nflowchart LR\n  Spore --> Keimung --> H[Hyphen]\n  H --> M[Myzel]\n' +
        '  M --> F[Fruchtkörper]\n  F -- gibt ab --> Spore\n```\n',
    );
    await window.emulateMedia({ reducedMotion: 'reduce' });
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Diagramm.md"]').click();
    await window.getByRole('button', { name: 'Leseansicht (Strg+E)' }).click();

    const svg = window.locator('.markdown-reading-view .mermaid svg');
    await expect(svg).toContainText('Fruchtkörper', { timeout: 15_000 });
    const fit = await svg.evaluate((el: SVGSVGElement) => {
      const box = el.getBBox();
      const view = el.viewBox.baseVal;
      return {
        left: view.x <= box.x + 0.5,
        right: view.x + view.width >= box.x + box.width - 0.5,
      };
    });
    expect(fit).toEqual({ left: true, right: true });
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const NOTE = `# Rechtschreibung

Ein Satz mit Prosa, einem \`inlinecode\` und einem [[Zielnotiz]] im Text.

Mit Anzeige: [[Zielnotiz|Anzeigetext]] und ein #markierung hier.

\`\`\`ts
const codezeile = 1;
\`\`\`
`;

/**
 * Rechtschreibung Schritt 2: Der Editor schaltet Chromiums Prüfung ein und nimmt alles aus, was
 * keine Prosa ist. Geprüft werden die DOM-Attribute, nicht die Wellenlinien (die zeichnet
 * Chromium selbst, und Playwright sieht sie nicht zuverlässig).
 */
test('Der Editor prüft Prosa und nimmt Code, Ziele und Tags aus', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spellcheck-editor-'));
  try {
    await writeFile(path.join(root, 'Notiz.md'), NOTE);
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');

    await expect(editor).toHaveAttribute('spellcheck', 'true');
    await expect(editor).toHaveAttribute('autocorrect', 'off');
    await expect(editor.locator('.cm-line').first()).toBeVisible();

    /** Wert von `spellcheck`, der für den Text gilt (nächstes Element mit dem Attribut). */
    const spellcheckOf = (text: string): Promise<string | null> =>
      editor.evaluate((root, needle) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node.textContent?.includes(needle)) {
            return node.parentElement?.closest('[spellcheck]')?.getAttribute('spellcheck') ?? null;
          }
        }
        return 'nicht gefunden';
      }, text);

    expect(await spellcheckOf('einem')).toBe('true');
    expect(await spellcheckOf('inlinecode')).toBe('false');
    // Ohne Anzeigetext steht das Ziel im Text (Live Preview blendet nur die Klammern aus).
    expect(await spellcheckOf('Zielnotiz')).toBe('false');
    expect(await spellcheckOf('Anzeigetext')).toBe('true');
    expect(await spellcheckOf('markierung')).toBe('false');
    expect(await spellcheckOf('codezeile')).toBe('false');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

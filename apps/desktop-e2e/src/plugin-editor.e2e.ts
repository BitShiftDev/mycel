import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Wie Dataview, Tasks und Advanced Tables: rendert Codeblöcke, ändert angeklickte Aufgaben selbst
 * und arbeitet von einem Knopf außerhalb des Editors aus an der Stelle des Cursors.
 */
const PLUGIN = `
const { Plugin } = require('obsidian');
const { ViewPlugin } = require('@codemirror/view');

const finishTasks = ViewPlugin.define((view) => {
  const onClick = (event) => {
    if (!event.target.matches('.cm-line input[type=checkbox]')) return;
    event.preventDefault();
    const line = view.state.doc.lineAt(view.posAtDOM(event.target));
    const insert = line.text.replace('[ ]', '[x]') + ' (vom Plugin)';
    view.dispatch({ changes: { from: line.from, to: line.to, insert } });
  };
  view.dom.addEventListener('click', onClick);
  return { destroy: () => view.dom.removeEventListener('click', onClick) };
});

module.exports = class extends Plugin {
  onload() {
    this.registerEditorExtension(finishTasks);
    this.registerMarkdownCodeBlockProcessor('probe', (source, el) => {
      el.createEl('p', { text: 'Ergebnis für ' + source });
    });
    const button = this.addStatusBarItem();
    button.addClass('mycel-line');
    button.setText('Zeile');
    button.onClickEvent(() => {
      const { editor } = this.app.workspace.getMostRecentLeaf().view;
      const cursor = editor.getCursor();
      button.setText(editor.getLine(cursor.line));
      editor.setCursor({ line: cursor.line - 1, ch: 2 });
      editor.focus();
    });
  }
};
`;

const NOTE = `# Probe

- [ ] Aufgabe

\`\`\`probe
alles
\`\`\`

| Obst | Zahl |
| --- | --- |
| Birne | 1 |
| Kirsche | 2 |

Ende
`;

test('Plugins arbeiten in der Live Preview wie in der Leseansicht', async ({ app, window }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-plugin-editor-'));
  try {
    const dir = path.join(root, '.obsidian', 'plugins', 'probe');
    await mkdir(dir, { recursive: true });
    const manifest = { id: 'probe', name: 'Probe', version: '1.0.0', minAppVersion: '1.0.0' };
    await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
    await writeFile(path.join(dir, 'main.js'), PLUGIN);
    await writeFile(path.join(root, '.obsidian', 'community-plugins.json'), '["probe"]');
    await writeFile(path.join(root, 'Notiz.md'), NOTE);
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window
      .locator('.modal.mycel-trust-prompt')
      .getByRole('button', { name: 'Vertrauen und aktivieren' })
      .click();
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    const editor = window.locator('.markdown-source-view');

    // Der Codeblock steht als Ergebnis da; der Knopf an seiner Ecke führt zum Quelltext.
    const block = editor.locator('.cm-preview-code-block');
    await expect(block).toContainText('Ergebnis für alles');
    await block.hover();
    await block.getByRole('button', { name: 'Diesen Block bearbeiten' }).click();
    await expect(block).toHaveCount(0);
    await editor.locator('.cm-line', { hasText: 'Ende' }).click();
    await expect(block).toContainText('Ergebnis für alles');

    // Das Häkchen setzt das Plugin, nicht zusätzlich Mycel.
    await editor.locator('.cm-line .task-list-item-checkbox').click();
    await expect(editor.locator('.cm-line', { hasText: 'Aufgabe' })).toContainText('(vom Plugin)');
    await expect(editor.locator('.cm-line .task-list-item-checkbox')).toBeChecked();

    // Von der Zelle auf den Knopf: Der Cursor gilt weiter für die Zelle und kehrt in sie zurück.
    await editor.locator('.cm-table-widget td', { hasText: 'Kirsche' }).click();
    const button = window.locator('.status-bar .mycel-line');
    await button.click();
    await expect(button).toContainText('Kirsche');
    await window.keyboard.press('End');
    await window.keyboard.type('nbaum');
    await expect(
      editor.locator('.cm-table-widget textarea[data-row="1"][data-column="0"]'),
    ).toHaveValue('Birnenbaum');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

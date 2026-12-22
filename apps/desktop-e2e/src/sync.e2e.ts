import { execFileSync } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { designOffer, expect, launchMycel, test } from './fixtures';

/**
 * Der Knopf „Synchronisieren“ mit echtem Git (Git-Sync, Phase 2): ein lokales Repository als
 * Server, ein Klon als Vault und einer als anderes Gerät.
 */
test('Synchronisieren überträgt, führt zusammen und bewahrt widersprüchliche Fassungen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-sync-'));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-C', cwd, '-c', 'user.name=Handy', '-c', 'user.email=handy@example.org', ...args],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trimEnd();
  const vault = path.join(folder, 'Notizen');
  const other = path.join(folder, 'anderes');
  const pushFromOther = () => {
    git(other, 'add', '-A');
    git(other, 'commit', '-qm', 'Vom Handy');
    git(other, 'push', '-q', 'origin', 'HEAD:main');
  };
  try {
    git(folder, 'init', '-q', '--bare', '--initial-branch=main', 'server.git');
    git(folder, 'clone', '-q', 'server.git', 'anderes');
    await writeFile(path.join(other, 'Notiz.md'), 'Oben\n\nUnten');
    await writeFile(path.join(other, 'Offen.md'), 'Text');
    pushFromOther();
    git(folder, 'clone', '-q', 'server.git', 'Notizen');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vault);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    if (process.env['MYCEL_SHOT']) {
      await window.removeLocatorHandler(designOffer(window));
      await designOffer(window).getByRole('button').last().click();
    }
    const explorer = window.locator('.mod-left-split .nav-files-container');
    const editor = window.locator('.mod-root .markdown-source-view .cm-content');
    const status = window.locator('.status-bar .plugin-sync');
    await explorer.locator('[data-path="Notiz.md"]').click();
    await editor.locator('.cm-line').last().click();
    await window.keyboard.press('End');
    await window.keyboard.type(' eigen');

    // Gleich nach dem Tippen: Der Sync speichert die offene Notiz selbst.
    await writeFile(path.join(other, 'Notiz.md'), 'Oben fremd\n\nUnten');
    await writeFile(path.join(other, 'Neu.md'), 'neu');
    pushFromOther();
    await window.getByRole('button', { name: 'Synchronisieren', exact: true }).first().click();
    const dialog = window.locator('.modal');
    await expect(dialog).toContainText('server.git');
    if (process.env['MYCEL_SHOT']) {
      await window.screenshot({ path: `${process.env['MYCEL_SHOT']}-frage.png` });
    }
    await dialog.getByRole('button', { name: 'Synchronisieren' }).click();
    await expect(status).toContainText('Synchronisiert um');
    await expect(editor.locator('.cm-line')).toHaveText(['Oben fremd', '', 'Unten eigen']);
    await expect(explorer.locator('[data-path="Neu.md"]')).toBeVisible();
    git(other, 'pull', '-q', '--ff-only', 'origin', 'main');
    expect(await readFile(path.join(other, 'Notiz.md'), 'utf8')).toBe('Oben fremd\n\nUnten eigen');
    await expect(access(path.join(other, '.mycel/workspace.json'))).rejects.toThrow();

    // Dieselbe Zeile auf beiden Geräten. Nach dem Dialog liegt der Fokus auf dem Knopf.
    await editor.locator('.cm-line').last().click();
    await window.keyboard.press('End');
    await window.keyboard.type('!');
    await writeFile(path.join(other, 'Notiz.md'), 'Oben fremd\n\nGanz anders');
    pushFromOther();
    await status.click();
    const notice = window.locator('.notice', { hasText: 'auf einem anderen Gerät geändert' });
    await expect(notice).toContainText('Notiz (Konflikt, Handy, ');
    if (process.env['MYCEL_SHOT']) {
      await window.screenshot({ path: `${process.env['MYCEL_SHOT']}-konflikt.png` });
    }
    await expect(editor.locator('.cm-line').last()).toHaveText('Unten eigen!');
    expect(git(vault, 'status', '--porcelain')).toBe('');
    expect(git(vault, 'rev-parse', 'HEAD')).toBe(
      git(path.join(folder, 'server.git'), 'rev-parse', 'main'),
    );

    // Beide Fassungen nebeneinander; die andere Stelle kommt unter die eigene.
    await notice.getByRole('button', { name: 'Vergleichen' }).click();
    const conflicts = window.locator('.mycel-conflicts');
    await expect(conflicts.locator('.mod-mine')).toHaveText('Unten eigen!');
    await expect(conflicts.locator('.mod-theirs pre')).toHaveText('Ganz anders');
    if (process.env['MYCEL_SHOT']) {
      // Die Hinweise verdeckten sonst die rechte Fassung.
      await window
        .locator('.notice-container')
        .evaluateAll((els) => els.forEach((el) => el.remove()));
      await window.screenshot({ path: `${process.env['MYCEL_SHOT']}-vergleich.png` });
    }
    await conflicts.getByRole('button', { name: 'Unter meine setzen' }).click();
    await expect
      .poll(() => readFile(path.join(vault, 'Notiz.md'), 'utf8'))
      .toBe('Oben fremd\n\nUnten eigen!\nGanz anders');
    const counter = window.locator('.status-bar .plugin-conflicts');
    await expect(counter).toHaveText('1 Konflikt');
    await conflicts.getByRole('button', { name: 'Meine Fassung behalten' }).click();
    await expect(counter).toBeHidden();
    await expect(conflicts).toContainText('Keine offenen Konflikte');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

/** Automatischer Sync (Phase 3): eingeschaltet beim Öffnen und vor dem Beenden, ohne Klick. */
test('Eingeschaltet gleicht Mycel beim Öffnen und vor dem Beenden von selbst ab', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-autosync-'));
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-autosync-profile-'));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-C', cwd, '-c', 'user.name=Handy', '-c', 'user.email=handy@example.org', ...args],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trimEnd();
  const vault = path.join(folder, 'Notizen');
  const other = path.join(folder, 'anderes');
  const pushFromOther = () => {
    git(other, 'add', '-A');
    git(other, 'commit', '-qm', 'Vom Handy');
    git(other, 'push', '-q', 'origin', 'HEAD:main');
  };
  const closeWindow = async (app: Awaited<ReturnType<typeof launchMycel>>) => {
    const exited = new Promise<void>((resolve) => app.process().once('exit', () => resolve()));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    await exited;
  };
  try {
    git(folder, 'init', '-q', '--bare', '--initial-branch=main', 'server.git');
    git(folder, 'clone', '-q', 'server.git', 'anderes');
    await writeFile(path.join(other, 'Notiz.md'), 'Text');
    pushFromOther();
    git(folder, 'clone', '-q', 'server.git', 'Notizen');

    let app = await launchMycel(profile);
    let window = await app.firstWindow();
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vault);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const status = () => window.locator('.status-bar .plugin-sync');
    await expect(status()).toHaveText('Synchronisieren');
    await window.keyboard.press('Control+,');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Synchronisierung' }).click();
    await settings.getByRole('switch', { name: 'Automatisch synchronisieren' }).click();
    await window
      .locator('.modal', { hasText: 'Diesen Vault synchronisieren?' })
      .getByRole('button', { name: 'Synchronisieren', exact: true })
      .last()
      .click();
    await expect(status()).toContainText('Synchronisiert um');
    if (process.env['MYCEL_SHOT']) {
      await window.screenshot({ path: `${process.env['MYCEL_SHOT']}-einstellung.png` });
    }
    await window.keyboard.press('Escape');

    // Tippen und sofort schließen: Der Text ist danach auf dem Server.
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    await window.locator('.mod-root .cm-content').click();
    await window.keyboard.press('End');
    await window.keyboard.type(' vom Laptop');
    await closeWindow(app);
    git(other, 'pull', '-q', '--ff-only', 'origin', 'main');
    expect(await readFile(path.join(other, 'Notiz.md'), 'utf8')).toBe('Text vom Laptop');

    // Der nächste Start holt von selbst, was inzwischen dazukam.
    await writeFile(path.join(other, 'Neu.md'), 'neu');
    pushFromOther();
    app = await launchMycel(profile);
    window = await app.firstWindow();
    await expect(window.locator('.mod-left-split [data-path="Neu.md"]')).toBeVisible();
    await expect(status()).toContainText('Synchronisiert um');
    await expect(window.locator('.notice', { hasText: 'Synchronisiert' })).toHaveCount(0);
    await closeWindow(app);
  } finally {
    await rm(folder, { recursive: true, force: true });
    await rm(profile, { recursive: true, force: true });
  }
});

/** Offen seit Phase 1: Bis dahin schloss sich der Tab, und der letzte Text war weg. */
test('Eine außerhalb gelöschte Notiz bleibt, wenn gerade darin geschrieben wird', async ({
  app,
  window,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-deleted-'));
  const file = path.join(root, 'Notiz.md');
  try {
    await writeFile(file, 'Text');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    const editor = window.locator('.mod-root .markdown-source-view .cm-content');
    await editor.click();
    await window.keyboard.press('End');
    await window.keyboard.type(' mehr');
    await rm(file);
    await expect.poll(() => readFile(file, 'utf8').catch(() => null)).toBe('Text mehr');
    await expect(editor).toHaveText('Text mehr');
    // Ohne Git-Repository gibt es keinen Knopf.
    await expect(window.locator('.plugin-sync')).toHaveCount(0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

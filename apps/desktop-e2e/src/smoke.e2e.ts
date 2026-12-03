import { expect, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const root = path.resolve(__dirname, '../../..');
const SAMPLE_PLUGIN = path.join(root, 'libs/compat-obsidian/test-fixtures/sample-plugin');

const manifest = (id: string) =>
  JSON.stringify({ id, name: id, version: '0.1.0', minAppVersion: '0.15.0', author: 'Mycel' });

/** Registriert eine funktionierende und eine kaputte View und fragt ein fehlendes Symbol ab. */
const VIEWER_MAIN = `
const obsidian = require('obsidian');
class GoodView extends obsidian.ItemView {
  getViewType() { return 'good-view'; }
  getDisplayText() { return 'Gut'; }
}
class BadView extends obsidian.ItemView {
  getViewType() { return 'bad-view'; }
  getDisplayText() { return 'Kaputt'; }
  async onOpen() { throw new Error('View kaputt'); }
}
module.exports = class extends obsidian.Plugin {
  onload() {
    this.addCommand({ id: 'go', name: 'Los', callback() {} });
    this.registerView('good-view', (leaf) => new GoodView(leaf));
    this.registerView('bad-view', (leaf) => new BadView(leaf));
    void obsidian.gibtEsNicht;
  }
};
`;

/**
 * Bauplan 10, Schritt 2: Der Smoke-Test (`tools/smoke`) startet die App je Plugin, erkennt Lade-
 * und View-Fehler und schreibt Quote und fehlende Symbole. Geprüft mit eigenen Test-Plugins, nicht
 * mit dem Korpus; den Lauf über die Top-100 startet `npm run smoke`.
 */
test('Smoke-Test bewertet Plugins und schreibt den Bericht', async () => {
  test.setTimeout(180_000);
  const dir = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-smoke-'));
  try {
    const plugins = path.join(dir, 'plugins');
    await cp(SAMPLE_PLUGIN, path.join(plugins, 'mycel-sample'), { recursive: true });
    const add = async (id: string, main: string) => {
      await mkdir(path.join(plugins, id), { recursive: true });
      await writeFile(path.join(plugins, id, 'manifest.json'), manifest(id));
      await writeFile(path.join(plugins, id, 'main.js'), main);
    };
    await add('broken', 'throw new Error("kaputt beim Laden");');
    await add('viewer', VIEWER_MAIN);
    await mkdir(path.join(plugins, 'no-manifest'));

    const out = path.join(dir, 'out');
    await promisify(execFile)(
      process.execPath,
      ['tools/smoke/run.mjs', '--plugins', plugins, '--out', out, '--settle', '300'],
      { cwd: root, timeout: 170_000 },
    );

    const report = JSON.parse(await readFile(path.join(out, 'report.json'), 'utf8')) as {
      tested: number;
      passRate: number;
      plugins: { id: string; status: string; commands: string[] }[];
      missingSymbols: { name: string; plugins: string[] }[];
    };
    const status = Object.fromEntries(report.plugins.map((p) => [p.id, p.status]));
    expect(status).toEqual({
      broken: 'not-loaded',
      'mycel-sample': 'passed',
      'no-manifest': 'skipped',
      viewer: 'view-errors',
    });
    expect(report.tested).toBe(3);
    expect(report.plugins.find((p) => p.id === 'viewer')?.commands).toEqual(['viewer:go']);
    expect(report.missingSymbols).toEqual([{ name: 'gibtEsNicht', plugins: ['viewer'] }]);
    expect(await readFile(path.join(out, 'report.md'), 'utf8')).toContain('**33 % bestanden**');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

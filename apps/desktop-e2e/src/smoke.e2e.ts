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

/** Lädt nur, wenn weder das Netz noch die Umgebung oder andere Prozesse des Rechners sichtbar sind. */
const SPY_MAIN = `
const { readdirSync, readFileSync } = require('fs');
const { networkInterfaces } = require('os');
const obsidian = require('obsidian');
module.exports = class extends obsidian.Plugin {
  onload() {
    if (process.env.SMOKE_SECRET) throw new Error('Umgebung sichtbar');
    const addresses = Object.values(networkInterfaces()).flat();
    if (addresses.some((address) => !address.internal)) throw new Error('Netz sichtbar');
    for (const pid of readdirSync('/proc').filter((name) => /^[0-9]+$/.test(name))) {
      let environment = '';
      try { environment = readFileSync('/proc/' + pid + '/environ', 'utf8'); } catch {}
      if (environment.includes('SMOKE_SECRET=')) throw new Error('Fremder Prozess sichtbar');
    }
  }
};
`;

/** Bauplan 10, Schritt 2: `--offline` schottet fremden Plugin-Code ab, `--strict` prüft die Quote. */
test('Smoke-Test läuft ohne Netz und Umgebung und meldet eine verfehlte Quote', async () => {
  test.skip(process.platform !== 'linux', '--offline gibt es nur unter Linux');
  test.setTimeout(180_000);
  const dir = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-smoke-'));
  try {
    const plugins = path.join(dir, 'plugins');
    await mkdir(path.join(plugins, 'spy'), { recursive: true });
    await writeFile(path.join(plugins, 'spy', 'manifest.json'), manifest('spy'));
    await writeFile(path.join(plugins, 'spy', 'main.js'), SPY_MAIN);

    const out = path.join(dir, 'out');
    const run = (...args: string[]) =>
      promisify(execFile)(
        process.execPath,
        ['tools/smoke/run.mjs', '--plugins', plugins, '--out', out, '--settle', '300', ...args],
        { cwd: root, timeout: 80_000, env: { ...process.env, SMOKE_SECRET: 'geheim' } },
      );
    await run('--offline', '--strict', '100');
    const report = await readFile(path.join(out, 'report.md'), 'utf8');
    expect(report).toContain('mit Test-Vault, ohne Internet.');
    expect(report).toContain('**100 % bestanden**');

    // Ohne Abschottung sieht dasselbe Plugin die Umgebung und fällt durch.
    await expect(run('--strict', '100')).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('Ziel verfehlt: 0 von 1 Plugins bestanden'),
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

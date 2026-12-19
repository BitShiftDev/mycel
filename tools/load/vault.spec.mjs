/**
 * Bauplan 10, Schritt 5: Der Generator des Lasttest-Vaults muss deterministisch sein und die
 * erwarteten Trefferzahlen stimmen, sonst misst der Test etwas anderes als gedacht.
 */
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BASE_ALL,
  BASE_OPEN,
  createRandom,
  HUB_NOTE,
  planVault,
  TYPING_NOTE,
  writeVault,
} from './vault.mjs';

/** Notizen und Texte ohne die beiden Bases. */
const notesOf = (/** @type {ReturnType<typeof planVault>} */ vault) =>
  vault.files.filter((file) => file.path.endsWith('.md'));

describe('createRandom', () => {
  it('liefert bei gleichem Startwert dieselbe Folge in [0, 1)', () => {
    const a = createRandom(7);
    const b = createRandom(7);
    const values = Array.from({ length: 50 }, () => a());
    expect(values).toEqual(Array.from({ length: 50 }, () => b()));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(createRandom(8)()).not.toBe(values[0]);
  });
});

describe('planVault', () => {
  it('ist bei gleichem Startwert gleich und bei anderem verschieden', () => {
    const first = planVault({ notes: 120, seed: 3 });
    expect(planVault({ notes: 120, seed: 3 })).toEqual(first);
    expect(planVault({ notes: 120, seed: 4 }).files[5]?.content).not.toBe(first.files[5]?.content);
  });

  it('legt die verlangte Zahl Notizen, zwei Bases und die festen Einstiegsnotizen an', () => {
    const vault = planVault({ notes: 200 });
    expect(notesOf(vault)).toHaveLength(200);
    expect(vault.files).toHaveLength(202);
    const paths = vault.files.map((file) => file.path);
    expect(paths).toEqual(expect.arrayContaining([TYPING_NOTE, HUB_NOTE, BASE_ALL, BASE_OPEN]));
    expect(vault.summary).toMatchObject({ notes: 200, files: 202 });
  });

  it('vergibt eindeutige Pfade ohne Rücksicht auf Groß- und Kleinschreibung', () => {
    const paths = planVault({ notes: 1500, seed: 2 }).files.map((file) => file.path.toLowerCase());
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.some((p) => p.startsWith('/') || p.includes('\\') || p.includes('//'))).toBe(
      false,
    );
  });

  it('verteilt die Notizen auf Ordner und lässt einige Namen mehrfach vorkommen', () => {
    const vault = planVault({ notes: 1500, seed: 2 });
    expect(vault.summary.folders).toBeGreaterThan(30);
    const names = notesOf(vault).map((file) => path.posix.basename(file.path));
    expect(new Set(names).size).toBeLessThan(names.length);
  });

  it('schreibt gültige Frontmatter', () => {
    for (const { path: file, content } of notesOf(planVault({ notes: 300 }))) {
      if (!content.startsWith('---\n')) continue;
      const end = content.indexOf('\n---\n', 4);
      expect(end, file).toBeGreaterThan(0);
      const lines = content.slice(4, end).split('\n');
      expect(
        lines.every((line) => /^[a-z]+: .+$/.test(line)),
        file,
      ).toBe(true);
    }
  });

  it('verlinkt Notizen untereinander, davon einen kleinen Teil ins Leere', () => {
    const vault = planVault({ notes: 1000, seed: 5 });
    const known = new Set(
      notesOf(vault).flatMap((file) => [
        file.path.slice(0, -3),
        path.posix.basename(file.path, '.md'),
      ]),
    );
    let unresolved = 0;
    let total = 0;
    for (const { content } of notesOf(vault)) {
      for (const [, inner] of content.matchAll(/(?<!!)\[\[([^\]]+)\]\]/g)) {
        total++;
        const target = /** @type {string} */ (inner).split('|')[0]?.split('#')[0] ?? '';
        if (!known.has(target)) unresolved++;
      }
    }
    expect(total).toBe(vault.summary.links);
    expect(unresolved).toBe(vault.summary.unresolvedLinks);
    expect(total / 1000).toBeGreaterThan(2);
    expect(unresolved / total).toBeGreaterThan(0.02);
    expect(unresolved / total).toBeLessThan(0.1);
  });

  it('streut die Längen: viele kurze und einige sehr lange Notizen', () => {
    const sizes = notesOf(planVault({ notes: 1000, seed: 1 }))
      .map((file) => Buffer.byteLength(file.content))
      .sort((a, b) => a - b);
    const median = /** @type {number} */ (sizes[500]);
    expect(median).toBeGreaterThan(1000);
    expect(median).toBeLessThan(6000);
    expect(/** @type {number} */ (sizes[999])).toBeGreaterThan(median * 5);
  });

  it('nennt die erwarteten Trefferzahlen der Suchproben', () => {
    const vault = planVault({ notes: 1000, seed: 1 });
    const byId = Object.fromEntries(vault.probes.map((probe) => [probe.id, probe]));
    // Jede 400. Notiz ab Nr. 17 (17, 417, 817), jede 20. ab Nr. 3, jede 25. ab Nr. 5.
    expect(byId['selten']?.expectedFiles).toBe(3);
    expect(byId['mittel']?.expectedFiles).toBe(50);
    expect(byId['tag']?.expectedFiles).toBe(40);
    // Das häufige Wort steht in fast jeder Notiz, auch als Teil anderer Wörter.
    expect(byId['haeufig']?.expectedFiles).toBeGreaterThan(900);

    // Gegenprobe ohne den Generator: Text und Name nach dem Begriff durchsuchen.
    for (const id of ['selten', 'mittel', 'haeufig']) {
      const needle = (byId[id]?.query ?? '').toLowerCase();
      const found = notesOf(vault).filter(
        (file) =>
          file.content.toLowerCase().includes(needle) ||
          path.posix.basename(file.path, '.md').toLowerCase().includes(needle),
      ).length;
      expect(found, id).toBe(byId[id]?.expectedFiles);
    }
    const tagged = notesOf(vault).filter(
      (file) =>
        /^tags: \[.*\bqxprobe\b/m.test(file.content) || /(^|\s)#qxprobe(\s|$)/m.test(file.content),
    ).length;
    expect(tagged).toBe(byId['tag']?.expectedFiles);
  });

  it('verlangt mindestens zwei Notizen', () => {
    expect(() => planVault({ notes: 1 })).toThrow(/Mindestens 2/);
  });

  it('erzeugt zehntausend Notizen in unter fünf Sekunden', () => {
    const start = performance.now();
    const vault = planVault({ notes: 10_000 });
    expect(performance.now() - start).toBeLessThan(5_000);
    expect(vault.summary.bytes).toBeGreaterThan(20 * 1024 * 1024);
  });
});

describe('writeVault', () => {
  /** @type {string[]} */
  const dirs = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('schreibt alle Dateien samt .obsidian/app.json', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'mycel-load-spec-'));
    dirs.push(root);
    const vault = planVault({ notes: 250 });
    await writeVault(root, vault);
    expect(await readFile(path.join(root, '.obsidian/app.json'), 'utf8')).toBe('{}\n');
    for (const file of [vault.files[0], vault.files[137], vault.files[249]]) {
      expect(await readFile(path.join(root, file?.path ?? ''), 'utf8')).toBe(file?.content);
    }
    const entries = await readdir(root, { recursive: true });
    expect(entries.filter((entry) => /\.(md|base)$/.test(entry))).toHaveLength(vault.files.length);
  });
});

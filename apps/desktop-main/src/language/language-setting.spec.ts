import { LANGUAGE_CHANNELS } from '@mycel/core';
import type { Language } from '@mycel/i18n';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerLanguageIpc } from './language-ipc';
import { LanguageSetting } from './language-setting';

let dir: string;
let filePath: string;
let recentVaultsPath: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mycel-language-'));
  filePath = path.join(dir, 'language.json');
  recentVaultsPath = path.join(dir, 'vaults.json');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

const setting = (system: readonly string[], override: Language | null = null) =>
  new LanguageSetting({ filePath, recentVaultsPath, systemLanguages: () => system, override });

describe('LanguageSetting', () => {
  it('follows the system in new installations', async () => {
    expect(await setting(['de-AT', 'en-US']).load()).toEqual({ choice: 'system', next: 'de' });
    expect(await setting(['en-GB']).load()).toEqual({ choice: 'system', next: 'en' });
    expect(await setting(['fr-FR']).load()).toEqual({ choice: 'system', next: 'en' });
  });

  it('keeps German for people who already use Mycel', async () => {
    await writeFile(recentVaultsPath, '{"version":1,"vaults":[]}');
    expect(await setting(['en-US']).load()).toEqual({ choice: 'de', next: 'de' });
  });

  it('does not take a new installation for an old one at its second start', async () => {
    await setting(['en-US']).load();
    await writeFile(recentVaultsPath, '{"version":1,"vaults":[]}');
    expect(await setting(['en-US']).load()).toEqual({ choice: 'system', next: 'en' });
  });

  it('remembers the choice', async () => {
    const first = setting(['de-DE']);
    await first.load();
    expect(await first.choose('en')).toEqual({ choice: 'en', next: 'en' });
    expect(await setting(['de-DE']).load()).toEqual({ choice: 'en', next: 'en' });
  });

  it('reads a damaged file and unknown languages as the system’s choice', async () => {
    await writeFile(recentVaultsPath, '{}');
    for (const text of ['{ "langu', 'null', '{"language":"tlh"}']) {
      await writeFile(filePath, text);
      expect(await setting(['en-US']).load()).toEqual({ choice: 'system', next: 'en' });
    }
  });

  it('lets the override win without touching the choice', async () => {
    const sut = setting(['en-US'], 'de');
    expect(await sut.load()).toEqual({ choice: 'system', next: 'de' });
    expect(JSON.parse(await readFile(filePath, 'utf8'))).toMatchObject({ language: 'system' });
  });

  it('starts even if the profile is not writable, and keeps the old choice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await writeFile(path.join(dir, 'blocked'), '');
    filePath = path.join(dir, 'blocked', 'language.json');
    const sut = setting(['en-US']);
    expect(await sut.load()).toEqual({ choice: 'system', next: 'en' });
    await expect(sut.choose('de')).rejects.toThrow();
    expect(sut.state().choice).toBe('system');
  });
});

describe('registerLanguageIpc', () => {
  it('answers status, choice and restart, and refuses anything else', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const restart = vi.fn(async () => undefined);
    const sut = setting(['de-DE']);
    await sut.load();
    registerLanguageIpc({
      ipcMain: { handle: (channel, listener) => void handlers.set(channel, listener) },
      setting: sut,
      restart,
    });
    const call = (channel: string, ...args: unknown[]) => handlers.get(channel)?.(null, ...args);

    expect(call(LANGUAGE_CHANNELS.status)).toEqual({ choice: 'system', next: 'de' });
    expect(await call(LANGUAGE_CHANNELS.choose, 'en')).toEqual({ choice: 'en', next: 'en' });
    expect(() => call(LANGUAGE_CHANNELS.choose, '../x')).toThrow('Unbekannte Sprachwahl');
    await call(LANGUAGE_CHANNELS.restart);
    expect(restart).toHaveBeenCalledOnce();
  });
});

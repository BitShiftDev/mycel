import { syncVault, Vault, type VaultSyncTransport } from '@mycel/core';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { FsVaultAdapter } from '../../vault/fs-vault-adapter';
import { GitSync } from '../git-sync';

/** Zwei Geräte mit je einem Klon und ein lokales Repository als Server. */
export let folder: string;
export let server: string;
export let laptop: Device;
export let desktop: Device;

export class Device {
  readonly sync: GitSync;

  constructor(
    readonly root: string,
    readonly name: string,
    maxFileBytes?: number,
  ) {
    this.sync = new GitSync({
      root,
      device: name,
      ...(maxFileBytes === undefined ? {} : { maxFileBytes }),
    });
  }

  git(...args: string[]): string {
    return execFileSync('git', ['-C', this.root, ...args], { encoding: 'utf8' }).trimEnd();
  }

  file(name: string): string {
    return path.join(this.root, name);
  }

  async write(name: string, data: string | Uint8Array): Promise<void> {
    await mkdir(path.dirname(this.file(name)), { recursive: true });
    await writeFile(this.file(name), data);
  }

  read(name: string): Promise<string> {
    return readFile(this.file(name), 'utf8');
  }

  async run(transport: VaultSyncTransport = this.sync) {
    const vault = new Vault(
      new FsVaultAdapter(this.root, { trash: async () => expect.fail('Kein Papierkorb') }),
    );
    await vault.load();
    return (await syncVault(vault, transport))!;
  }

  /** Alles außer `.git`, mit `/` als Trenner. */
  async files(): Promise<string[]> {
    const entries = await readdir(this.root, { recursive: true, withFileTypes: true });
    return entries
      .filter((entry) => !entry.isDirectory())
      .map((entry) => path.relative(this.root, path.join(entry.parentPath, entry.name)))
      .filter((name) => !name.startsWith(`.git${path.sep}`))
      .map((name) => name.split(path.sep).join('/'))
      .sort();
  }
}

/** Beide Geräte stehen auf demselben Stand, und Git sieht nichts Offenes. */
export async function expectSame(): Promise<void> {
  expect(await desktop.files()).toEqual(await laptop.files());
  for (const name of await laptop.files()) {
    expect(await readFile(desktop.file(name)), name).toEqual(await readFile(laptop.file(name)));
  }
  expect(desktop.git('rev-parse', 'HEAD')).toBe(laptop.git('rev-parse', 'HEAD'));
  expect(laptop.git('status', '--porcelain')).toBe('');
  expect(desktop.git('status', '--porcelain')).toBe('');
}

export const lines = (count: number) => Array.from({ length: count }, (_, i) => `Zeile ${i + 1}`);
const today = new Date();
export const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
  .map((part) => String(part).padStart(2, '0'))
  .join('-');

/** Legt vor jedem Test die Geräte an und räumt danach auf. */
export function useDevices(): void {
  beforeEach(async () => {
    // Unabhängig von den Git-Einstellungen des Rechners, auf dem die Tests laufen.
    vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
    vi.stubEnv('GIT_CONFIG_SYSTEM', '/dev/null');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    folder = await mkdtemp(path.join(tmpdir(), 'mycel-sync-'));
    server = path.join(folder, 'server.git');
    execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', server]);
    for (const name of ['Laptop', 'Desktop']) {
      execFileSync('git', ['clone', '--quiet', server, path.join(folder, name)], {
        stdio: 'ignore',
      });
    }
    laptop = new Device(path.join(folder, 'Laptop'), 'Laptop');
    desktop = new Device(path.join(folder, 'Desktop'), 'Desktop');
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(folder, { recursive: true, force: true });
  });
}

/** Gemeinsamer Ausgangsstand auf beiden Geräten. */
export async function start(files: Record<string, string | Uint8Array>): Promise<void> {
  for (const [name, data] of Object.entries(files)) await laptop.write(name, data);
  await laptop.run();
  await desktop.run();
}

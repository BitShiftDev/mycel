import { describe, expect, it } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import { Vault } from '../vault/vault';
import { LinkResolver } from './link-resolver';

async function setup(paths: string[]) {
  const vault = new Vault(new MemoryVaultAdapter(Object.fromEntries(paths.map((p) => [p, '']))));
  await vault.load();
  const resolver = new LinkResolver(vault);
  return {
    vault,
    resolver,
    resolve: (linkpath: string, source = 'Quelle.md') =>
      resolver.resolve(linkpath, source)?.path ?? null,
  };
}

describe('LinkResolver', () => {
  it('findet Notizen ohne Endung und andere Dateien mit Endung', async () => {
    const { resolve } = await setup(['Notiz.md', 'Bilder/Foto.png', 'Ohne']);
    expect(resolve('Notiz')).toBe('Notiz.md');
    expect(resolve('Notiz.md')).toBe('Notiz.md');
    expect(resolve('Foto.png')).toBe('Bilder/Foto.png');
    expect(resolve('Ohne')).toBe('Ohne');
    expect(resolve('Foto')).toBeNull();
    expect(resolve('Fehlt')).toBeNull();
  });

  it('bevorzugt die Notiz vor einer gleichnamigen Datei ohne Endung', async () => {
    const { resolve } = await setup(['Plan', 'Plan.md']);
    expect(resolve('Plan')).toBe('Plan.md');
  });

  it('nimmt den Pfad vom Stamm vor dem relativ zur Quelle', async () => {
    const { resolve } = await setup(['a/b.md', 'x/a/b.md']);
    expect(resolve('a/b', 'x/Quelle.md')).toBe('a/b.md');
  });

  it('löst relativ zum Ordner der Quelle auf, wie im Beispiel der Plugin-API', async () => {
    const { resolve } = await setup(['baz/foo/bar.md', 'some/other/path/foo/bar.md']);
    expect(resolve('foo/bar', 'baz/qux.md')).toBe('baz/foo/bar.md');
    expect(resolve('foo/bar', 'some/other/path/qux.md')).toBe('some/other/path/foo/bar.md');
  });

  it('wählt bei gleichem Namen die Datei mit den wenigsten Ordnern', async () => {
    const { resolve } = await setup(['tief/tiefer/Name.md', 'b/Name.md', 'a/Name.md']);
    expect(resolve('Name', 'c/Quelle.md')).toBe('a/Name.md');
  });

  it('passt Pfadteile nur an Ordnergrenzen an', async () => {
    const { resolve } = await setup(['Projekte/Alt/Notiz.md', 'Projekte/AltNotiz.md']);
    expect(resolve('Alt/Notiz')).toBe('Projekte/Alt/Notiz.md');
    expect(resolve('tNotiz')).toBeNull();
  });

  it('ignoriert Groß- und Kleinschreibung', async () => {
    const { resolve } = await setup(['Ordner/Große Notiz.md']);
    expect(resolve('große notiz')).toBe('Ordner/Große Notiz.md');
    expect(resolve('ordner/GROSSE NOTIZ')).toBeNull();
    expect(resolve('ordner/große notiz')).toBe('Ordner/Große Notiz.md');
  });

  it('löst ./ und ../ nur relativ zur Quelle auf', async () => {
    const { resolve } = await setup(['a/b/c.md', 'a/d.md', 'c.md']);
    expect(resolve('./c', 'a/b/Quelle.md')).toBe('a/b/c.md');
    expect(resolve('../d', 'a/b/Quelle.md')).toBe('a/d.md');
    expect(resolve('./d', 'a/b/Quelle.md')).toBeNull();
    expect(resolve('../../../c', 'a/Quelle.md')).toBeNull();
  });

  it('löst einen leeren Pfad zur Quelle selbst auf', async () => {
    const { resolve } = await setup(['Quelle.md']);
    expect(resolve('')).toBe('Quelle.md');
  });

  it('sieht neue Dateien erst nach invalidate', async () => {
    const { vault, resolver, resolve } = await setup(['a.md']);
    expect(resolve('Neu')).toBeNull();
    await vault.create('Ordner/Neu.md', '');
    resolver.invalidate();
    expect(resolve('Neu')).toBe('Ordner/Neu.md');
  });

  it('zählt gleichnamige Dateien', async () => {
    const { vault, resolver } = await setup(['a/Name.md', 'b/Name.md', 'Einzeln.md', 'Name.png']);
    expect(resolver.sameNameCount(vault.getFile('a/Name.md')!)).toBe(2);
    expect(resolver.sameNameCount(vault.getFile('Einzeln.md')!)).toBe(1);
  });
});

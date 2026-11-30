import { describe, expect, it } from 'vitest';
import { MemoryVaultAdapter } from './memory-vault-adapter';

describe('MemoryVaultAdapter', () => {
  it('reads, writes and creates parent folders', async () => {
    let time = 1;
    const vault = new MemoryVaultAdapter({}, () => time++);
    await vault.write('/Ordner/Unter/Notiz.md', '# Hallo');

    expect(await vault.read('Ordner/Unter/Notiz.md')).toBe('# Hallo');
    expect(await vault.stat('Ordner/Unter')).toMatchObject({ type: 'folder' });
    expect(await vault.list('/')).toEqual({ files: [], folders: ['Ordner'] });

    await vault.write('Ordner/Unter/Notiz.md', 'Neu');
    expect(await vault.stat('Ordner/Unter/Notiz.md')).toEqual({
      type: 'file',
      size: 3,
      ctime: 1,
      mtime: 2,
    });
  });

  it('round-trips binary data', async () => {
    const vault = new MemoryVaultAdapter();
    await vault.writeBinary('bild.png', new Uint8Array([1, 2, 3]).buffer);
    expect(new Uint8Array(await vault.readBinary('bild.png'))).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('renames folders with their content', async () => {
    const vault = new MemoryVaultAdapter({ 'a/b/c.md': 'x', 'a/d.md': 'y' });
    await vault.rename('a', 'z/a');

    expect(await vault.read('z/a/b/c.md')).toBe('x');
    expect(await vault.list('z/a')).toEqual({ files: ['z/a/d.md'], folders: ['z/a/b'] });
    expect(await vault.stat('a')).toBeNull();
  });

  it('refuses to overwrite on rename', async () => {
    const vault = new MemoryVaultAdapter({ 'a.md': '', 'b.md': '' });
    await expect(vault.rename('a.md', 'b.md')).rejects.toThrow(/existiert/);
  });

  it('moves entries to the trash', async () => {
    const vault = new MemoryVaultAdapter({ 'a/b.md': '' });
    await vault.trash('a');
    expect(await vault.stat('a/b.md')).toBeNull();
    expect(vault.trashed).toEqual(['a']);
  });
});

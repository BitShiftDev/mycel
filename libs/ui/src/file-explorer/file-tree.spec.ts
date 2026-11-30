import { MemoryVaultAdapter, Vault } from '@mycel/core';
import { toFileTree } from './file-tree';

describe('toFileTree', () => {
  it('lists folders first and sorts names naturally', async () => {
    const vault = new Vault(
      new MemoryVaultAdapter({
        'Notiz 10.md': '',
        'notiz 2.md': '',
        'Bild.png': '',
        'Zettel/a.md': '',
        'archiv/b.md': '',
      }),
    );
    await vault.load();

    const tree = toFileTree(vault.root);

    expect(tree.map((node) => node.name)).toEqual([
      'archiv',
      'Zettel',
      'Bild.png',
      'notiz 2',
      'Notiz 10',
    ]);
    expect(tree[0]).toEqual({
      kind: 'folder',
      path: 'archiv',
      name: 'archiv',
      children: [{ kind: 'file', path: 'archiv/b.md', name: 'b', extension: 'md' }],
    });
  });
});

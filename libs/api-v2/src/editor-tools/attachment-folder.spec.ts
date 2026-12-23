import { MemoryVaultAdapter, Vault } from '@mycel/core';
import { describe, expect, it } from 'vitest';
import { attachmentFolder, availableAttachmentPath } from './attachment-folder';

const NOTE = '1. Semester/Mathe/Vorlesungen/Notiz.md';

describe('attachmentFolder', () => {
  it('versteht dieselbe Schreibweise wie app.json', () => {
    expect(attachmentFolder('/', NOTE)).toBe('');
    expect(attachmentFolder('./', NOTE)).toBe('1. Semester/Mathe/Vorlesungen');
    expect(attachmentFolder('./Bilder', NOTE)).toBe('1. Semester/Mathe/Vorlesungen/Bilder');
    expect(attachmentFolder('Bilder/', NOTE)).toBe('Bilder');
    expect(attachmentFolder('./', 'Notiz.md')).toBe('');
  });

  it('setzt die Ordner der Notiz ein und lässt fehlende Stufen weg', () => {
    expect(attachmentFolder('images/{1}/{2}', NOTE)).toBe('images/1. Semester/Mathe');
    expect(attachmentFolder('images/{1}/{2}', '1. Semester/Notiz.md')).toBe('images/1. Semester');
    expect(attachmentFolder('images/{1}/{2}', 'Notiz.md')).toBe('images');
  });

  it('führt nicht aus dem Vault hinaus', () => {
    expect(attachmentFolder('../../geheim', NOTE)).toBe('geheim');
  });
});

describe('availableAttachmentPath', () => {
  it('vergibt Namen, die es im ganzen Vault noch nicht gibt', async () => {
    const vault = new Vault(new MemoryVaultAdapter({ 'a/Bild.png': '', 'b/bild 1.png': '' }));
    await vault.load();
    expect(availableAttachmentPath(vault, 'c', 'Bild', '.png')).toBe('c/Bild 2.png');
    expect(availableAttachmentPath(vault, '', 'Neu', '.png')).toBe('Neu.png');
  });
});

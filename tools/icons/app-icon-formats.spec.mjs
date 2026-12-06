import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildIco,
  buildIcns,
  ICNS_ENTRIES,
  ICO_SIZES,
  REQUIRED_SIZES,
} from './app-icon-formats.mjs';

/** Je Größe ein Platzhalter, dessen Länge die Größe verrät (kein echtes PNG nötig). */
function fakePngs() {
  return new Map(REQUIRED_SIZES.map((size) => [size, Buffer.alloc(10 + size, size % 251)]));
}

describe('buildIco', () => {
  it('writes the directory with offsets that point at each image', () => {
    const pngs = fakePngs();
    const ico = buildIco(pngs);

    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(ICO_SIZES.length);
    ICO_SIZES.forEach((size, index) => {
      const at = 6 + index * 16;
      expect(ico.readUInt8(at)).toBe(size === 256 ? 0 : size);
      expect(ico.readUInt16LE(at + 6)).toBe(32);
      const length = ico.readUInt32LE(at + 8);
      const offset = ico.readUInt32LE(at + 12);
      expect(ico.subarray(offset, offset + length)).toEqual(pngs.get(size));
    });
  });

  it('fails clearly when a size is missing', () => {
    const pngs = fakePngs();
    pngs.delete(48);
    expect(() => buildIco(pngs)).toThrow('48 px');
  });
});

describe('buildIcns', () => {
  it('writes the total length and every entry with its type and length', () => {
    const pngs = fakePngs();
    const icns = buildIcns(pngs);

    expect(icns.toString('ascii', 0, 4)).toBe('icns');
    expect(icns.readUInt32BE(4)).toBe(icns.length);

    let offset = 8;
    for (const { type, size } of ICNS_ENTRIES) {
      expect(icns.toString('ascii', offset, offset + 4)).toBe(type);
      const length = icns.readUInt32BE(offset + 4);
      expect(icns.subarray(offset + 8, offset + length)).toEqual(pngs.get(size));
      offset += length;
    }
    expect(offset).toBe(icns.length);
  });

  it('fails clearly when a size is missing', () => {
    const pngs = fakePngs();
    pngs.delete(1024);
    expect(() => buildIcns(pngs)).toThrow('1024 px');
  });
});

describe('eingecheckte Icon-Dateien in build/', () => {
  const read = (name) => readFileSync(new URL(`../../build/${name}`, import.meta.url));

  it('hold a 1024 px PNG for Linux and electron-builder', () => {
    const png = read('icon.png');
    expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1024, 1024]);
  });

  it('hold an .ico and an .icns with all sizes', () => {
    expect(read('icon.ico').readUInt16LE(4)).toBe(ICO_SIZES.length);
    const icns = read('icon.icns');
    expect(icns.toString('ascii', 0, 4)).toBe('icns');
    expect(icns.readUInt32BE(4)).toBe(icns.length);
  });
});

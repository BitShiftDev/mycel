// Containerformate für das App-Icon (Bauplan 9.1, Punkt 5): Windows-`.ico` und macOS-`.icns`.
// Beide nehmen PNG-Daten unverändert auf, deshalb genügt das Zusammensetzen der Kopfdaten und
// es braucht weder ImageMagick noch ein npm-Paket.

/** Größen im `.ico`: Windows wählt je nach Ort (Taskleiste, Explorer, Alt+Tab) die passende. */
export const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

/**
 * Einträge des `.icns`: Typkennung und Kantenlänge in Pixeln. Die Typen `ic11` bis `ic14` sind
 * die doppelt aufgelösten Varianten von 16, 32, 128 und 256 Punkten (Retina).
 */
export const ICNS_ENTRIES = [
  { type: 'icp4', size: 16 },
  { type: 'icp5', size: 32 },
  { type: 'icp6', size: 64 },
  { type: 'ic07', size: 128 },
  { type: 'ic08', size: 256 },
  { type: 'ic09', size: 512 },
  { type: 'ic10', size: 1024 },
  { type: 'ic11', size: 32 },
  { type: 'ic12', size: 64 },
  { type: 'ic13', size: 256 },
  { type: 'ic14', size: 512 },
];

/** Größen, die als PNG vorliegen müssen. */
export const REQUIRED_SIZES = [
  ...new Set([...ICO_SIZES, ...ICNS_ENTRIES.map((entry) => entry.size)]),
].sort((a, b) => a - b);

/**
 * @param {Map<number, Buffer>} pngs PNG-Daten je Kantenlänge
 * @param {number} size
 */
function png(pngs, size) {
  const data = pngs.get(size);
  if (!data) throw new Error(`PNG mit ${size} px fehlt.`);
  return data;
}

/**
 * Baut ein `.ico` aus PNGs (Vista-Format: je Bild ein Verzeichniseintrag, die Daten sind PNG).
 * @param {Map<number, Buffer>} pngs
 * @returns {Buffer}
 */
export function buildIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserviert
  header.writeUInt16LE(1, 2); // Typ 1 = Icon
  header.writeUInt16LE(ICO_SIZES.length, 4);

  const directory = Buffer.alloc(16 * ICO_SIZES.length);
  const images = [];
  let offset = header.length + directory.length;
  ICO_SIZES.forEach((size, index) => {
    const data = png(pngs, size);
    const at = index * 16;
    // 0 steht für 256, weil das Feld nur ein Byte hat.
    directory.writeUInt8(size === 256 ? 0 : size, at);
    directory.writeUInt8(size === 256 ? 0 : size, at + 1);
    directory.writeUInt8(0, at + 2); // keine Palette
    directory.writeUInt8(0, at + 3);
    directory.writeUInt16LE(1, at + 4); // Farbebenen
    directory.writeUInt16LE(32, at + 6); // Bit je Pixel
    directory.writeUInt32LE(data.length, at + 8);
    directory.writeUInt32LE(offset, at + 12);
    images.push(data);
    offset += data.length;
  });
  return Buffer.concat([header, directory, ...images]);
}

/**
 * Baut ein `.icns`: Kennung `icns`, Gesamtlänge, dann je Eintrag Typ, Länge (mit Kopf) und PNG.
 * Zahlen stehen in Big-Endian.
 * @param {Map<number, Buffer>} pngs
 * @returns {Buffer}
 */
export function buildIcns(pngs) {
  const chunks = ICNS_ENTRIES.map(({ type, size }) => {
    const data = png(pngs, size);
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([head, data]);
  });
  const total = 8 + chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'ascii');
  head.writeUInt32BE(total, 4);
  return Buffer.concat([head, ...chunks]);
}

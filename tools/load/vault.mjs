// Generator für den Lasttest-Vault (Bauplan 10, Schritt 5): einige Tausend Notizen mit Ordnern,
// Links, Tags, Eigenschaften, Aufgaben, Codeblöcken, Callouts und Tabellen, damit Index, Suche,
// Graph und Bases etwas zu tun haben.
//
// Alles ist deterministisch (gleicher Startwert, gleiche Dateien), damit zwei Läufe vergleichbar
// sind und eine Auffälligkeit sich nachstellen lässt. Der Text ist erfundenes Deutsch aus
// Silben; er enthält nichts von echten Vaults.
//
// Dazu liefert der Generator die erwarteten Trefferzahlen der Suchabfragen, gezählt direkt im
// Text und unabhängig von der Suchmaschine der App. So ist der Lasttest zugleich eine
// Gegenprobe: Eine Suche, die schnell das Falsche findet, fällt auf.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * @typedef {{ path: string, content: string }} LoadFile
 * @typedef {{ id: string, label: string, query: string, expectedFiles: number }} SearchProbe
 * @typedef {{
 *   notes: number,
 *   files: number,
 *   folders: number,
 *   bytes: number,
 *   links: number,
 *   unresolvedLinks: number,
 *   largestNote: { path: string, bytes: number },
 * }} VaultSummary
 * @typedef {{ files: LoadFile[], summary: VaultSummary, probes: SearchProbe[] }} LoadVault
 */

/** Notiz, in der der Lasttest tippt: eine mittlere Notiz im Stamm. */
export const TYPING_NOTE = 'Schreibtest.md';
/** Notiz mit sehr vielen Links, im Stamm; sie liegt an erster Stelle der Linkziele. */
export const HUB_NOTE = 'Start.md';
/** Bases im Stamm: eine über alle Notizen, eine mit Filter und Gruppierung. */
export const BASE_ALL = 'Alle Notizen.base';
export const BASE_OPEN = 'Offene Aufgaben.base';

/** Eigene Wörter für die Suchproben; die Silben des Generators erzeugen kein `q` vor `x`. */
const RARE_TERM = 'Qxseltenwort';
const MID_TERM = 'Qxmittelwort';
const COMMON_TERM = 'und';
const PROBE_TAG = 'qxprobe';

/** Jede n-te Notiz trägt den jeweiligen Begriff bzw. Tag (Rest `offset`). */
const RARE_EVERY = [400, 17];
const MID_EVERY = [20, 3];
const TAG_EVERY = [25, 5];

const AREAS = [
  'Projekte',
  'Wissen',
  'Journal',
  'Lesenotizen',
  'Rezepte',
  'Meetings',
  'Ideen',
  'Archiv',
  'Forschung',
  'Kunden',
  'Haushalt',
  'Reisen',
];
/** Namen, die mehrfach in verschiedenen Ordnern vorkommen (mehrdeutige Links). */
const SHARED_NAMES = ['Aufgaben', 'Ideen', 'Protokoll', 'Zusammenfassung', 'Offene Punkte'];
const FUNCTION_WORDS = [
  'der',
  'die',
  'das',
  'und',
  'mit',
  'für',
  'ein',
  'eine',
  'ist',
  'nicht',
  'auch',
  'von',
  'zu',
  'im',
  'auf',
  'wenn',
];
const TAGS = [
  'projekt',
  'projekt/alpha',
  'projekt/beta',
  'idee',
  'lesen',
  'meeting',
  'todo',
  'wissen',
  'wissen/biologie',
  'wissen/technik',
  'journal',
  'rezept',
  'reise',
  'kunde',
  'archiv',
  'wichtig',
  'entwurf',
  'forschung',
  'haushalt',
  'finanzen',
];
const STATUS = ['offen', 'aktiv', 'erledigt', 'wartet'];
const AUTHORS = ['Anna', 'Ben', 'Carla', 'David', 'Elif', 'Felix'];
const ONSETS = [
  'b',
  'd',
  'f',
  'g',
  'h',
  'k',
  'l',
  'm',
  'n',
  'p',
  'r',
  's',
  't',
  'w',
  'sch',
  'st',
  'pr',
  'tr',
  'gr',
  'kl',
  'z',
];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'ei', 'au', 'ie', 'ö', 'ä'];
const CODAS = ['', '', 'n', 'r', 's', 't', 'ch', 'ng', 'l', 'm', 'ck'];

/**
 * Pseudozufall mit festem Startwert (mulberry32); liefert Zahlen in [0, 1).
 * @param {number} seed
 */
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {string} word */
const capitalize = (word) => word.charAt(0).toUpperCase() + word.slice(1);
/** @param {number} n @param {number} width */
const pad = (n, width) => String(n).padStart(width, '0');

/**
 * Ob Notiz `index` zu einer Folge „jede n-te“ gehört.
 * @param {number} index @param {readonly number[]} every `[n, rest]`
 */
const hits = (index, every) => index % /** @type {number} */ (every[0]) === every[1];

/**
 * Erzeugt den Vault im Speicher.
 * @param {{ notes?: number, seed?: number }} [options]
 * @returns {LoadVault}
 */
export function planVault({ notes: count = 10_000, seed = 1 } = {}) {
  if (!Number.isInteger(count) || count < 2) throw new Error('Mindestens 2 Notizen nötig.');
  const random = createRandom(seed);
  /** @param {number} n */
  const int = (n) => Math.floor(random() * n);
  /** @template T @param {readonly T[]} items @returns {T} */
  const pick = (items) => /** @type {T} */ (items[int(items.length)]);
  /** Näherung einer Normalverteilung (Summe dreier Gleichverteilungen), Mittel 0, Streuung ≈ 1. */
  const gauss = () => (random() + random() + random() - 1.5) * 2;

  // Wortschatz: wenige häufige und viele seltene Wörter, wie in echtem Text.
  const vocabulary = Array.from({ length: 4_000 }, () => {
    let word = '';
    for (let syllables = 1 + int(3); syllables > 0; syllables--) {
      word += pick(ONSETS) + pick(VOWELS) + pick(CODAS);
    }
    return word;
  });
  const word = () => vocabulary[Math.floor(vocabulary.length * random() ** 3)] ?? 'wort';

  // Ordner: ein Vorrat an Blättern mit rund 25 Notizen je Ordner.
  const leaves = /** @type {string[]} */ ([]);
  const leafSet = new Set();
  for (let k = 0; k < Math.max(1, Math.ceil(count / 25)); k++) {
    const area = AREAS[k % AREAS.length] ?? 'Projekte';
    const depth = random();
    const parts =
      depth < 0.1
        ? [area]
        : depth < 0.7
          ? [area, capitalize(word())]
          : [area, capitalize(word()), capitalize(word())];
    let folder = parts.join('/');
    if (leafSet.has(folder)) folder += ` ${k}`;
    leafSet.add(folder);
    leaves.push(folder);
  }

  // Erste Runde: Pfade und Titel, damit Links auf jede Notiz zeigen können.
  /** @type {{ path: string, title: string, folder: string }[]} */
  const metas = [];
  const taken = new Set();
  for (let i = 0; i < count; i++) {
    let folder = '';
    let title = i === 0 ? TYPING_NOTE.slice(0, -3) : i === 1 ? HUB_NOTE.slice(0, -3) : '';
    if (i > 1) {
      folder = leaves[Math.floor(leaves.length * random() ** 1.3)] ?? '';
      title =
        random() < 0.01
          ? pick(SHARED_NAMES)
          : `${capitalize(word())} ${word()}${random() < 0.4 ? ` ${word()}` : ''}`;
    }
    let notePath = `${folder ? `${folder}/` : ''}${title}.md`;
    for (let n = 2; taken.has(notePath.toLowerCase()); n++) {
      notePath = `${folder ? `${folder}/` : ''}${title} ${n}.md`;
    }
    taken.add(notePath.toLowerCase());
    metas.push({
      path: notePath,
      title: notePath.slice(notePath.lastIndexOf('/') + 1, -3),
      folder,
    });
  }
  // Namen für Links ohne Ziel; kein Name darf zufällig zu einer echten Notiz gehören.
  const basenames = new Set(metas.map((meta) => meta.title.toLowerCase()));
  /** @type {string[]} */
  const phantoms = [];
  while (phantoms.length < 300) {
    const name = `${capitalize(word())} ${word()}`;
    if (!basenames.has(name.toLowerCase())) phantoms.push(name);
  }

  let linkTotal = 0;
  let unresolvedTotal = 0;
  /** Ein Wiki-Link auf eine andere Notiz; Hubs (kleine Indizes) werden öfter getroffen. */
  const link = (/** @type {number} */ from) => {
    linkTotal++;
    if (random() < 0.05) {
      unresolvedTotal++;
      return `[[${pick(phantoms)}]]`;
    }
    let target = Math.floor(count * random() ** 2.5);
    if (target === from) target = (target + 1) % count;
    const { title, path: targetPath } = /** @type {{ title: string, path: string }} */ (
      metas[target]
    );
    const form = random();
    if (form < 0.7) return `[[${title}]]`;
    if (form < 0.8) return `[[${title}|${word()}]]`;
    if (form < 0.88) return `[[${title}#${capitalize(word())}]]`;
    return `[[${targetPath.slice(0, -3)}]]`;
  };

  /** @param {number} from @param {boolean} withLink */
  const sentence = (from, withLink) => {
    const words = [];
    for (let n = 6 + int(9); n > 0; n--) {
      words.push(
        random() < 0.3 ? pick(FUNCTION_WORDS) : random() < 0.2 ? capitalize(word()) : word(),
      );
    }
    if (withLink) words.splice(1 + int(words.length - 1), 0, link(from));
    words[0] = capitalize(/** @type {string} */ (words[0]));
    return `${words.join(' ')}.`;
  };
  /** @param {number} from @param {number} sentences */
  const paragraph = (from, sentences) =>
    Array.from({ length: sentences }, () => sentence(from, random() < 0.08)).join(' ');

  /** @type {LoadFile[]} */
  const files = [];
  /** Je Notiz Text und Tags für die erwarteten Treffer. */
  const searchable = /** @type {{ lower: string, name: string, tags: string[] }[]} */ ([]);
  let bytes = 0;
  let largest = { path: '', bytes: 0 };

  for (let i = 0; i < count; i++) {
    const meta = /** @type {{ path: string, title: string }} */ (metas[i]);
    const tags = new Set();
    const tagCount = 1 + int(3);
    for (let t = 0; t < tagCount && random() < 0.8; t++)
      tags.add(TAGS[Math.floor(TAGS.length * random() ** 2)] ?? 'idee');
    const probeTag = hits(i, TAG_EVERY);
    if (probeTag) tags.add(PROBE_TAG);
    const tagList = [...tags];
    // Hälfte der Tags in der Frontmatter, der Rest im Text; Probe-Tags wechseln je nach Nummer.
    const inFrontmatter = tagList.filter((_, n) => (n + i) % 2 === 0);
    const inline = tagList.filter((tag) => !inFrontmatter.includes(tag));

    const blocks = [];
    if (i === 1) {
      blocks.push('# Start', 'Einstieg in den Lasttest-Vault.');
      blocks.push(Array.from({ length: 60 }, () => `- ${link(i)}`).join('\n'));
    } else {
      blocks.push(`# ${meta.title}`);
      blocks.push(paragraph(i, 1 + int(3)));
    }

    // Länge: Log-Normalverteilung, damit es viele kurze und einige sehr lange Notizen gibt.
    const scale = i === 0 ? 1.5 : Math.min(12, Math.max(0.3, Math.exp(gauss() * 0.8)));
    const sections = Math.max(1, Math.round(3 * scale));
    for (let s = 0; s < sections; s++) {
      blocks.push(`## ${capitalize(word())} ${word()}`);
      for (let p = 1 + int(3); p > 0; p--) blocks.push(paragraph(i, 3 + int(4)));
      const extra = random();
      if (extra < 0.12) {
        const items = Array.from({ length: 3 + int(6) }, (_, n) => {
          const nested = n > 0 && random() < 0.25 ? '  ' : '';
          return `${nested}- ${sentence(i, random() < 0.2)}`;
        });
        blocks.push(items.join('\n'));
      } else if (extra < 0.22) {
        const tasks = Array.from({ length: 2 + int(5) }, () => {
          const done = random() < 0.4 ? 'x' : ' ';
          return `- [${done}] ${sentence(i, false)}`;
        });
        blocks.push(tasks.join('\n'));
      } else if (extra < 0.26) {
        blocks.push(
          `\`\`\`js\nconst ${word()} = ${int(1000)};\nconsole.log(${word()}, ${int(100)});\n\`\`\``,
        );
      } else if (extra < 0.3) {
        blocks.push(
          `> [!${pick(['note', 'tip', 'warning'])}] ${capitalize(word())}\n> ${sentence(i, true)}`,
        );
      } else if (extra < 0.32) {
        const rows = Array.from({ length: 3 }, () => `| ${word()} | ${int(100)} | ${word()} |`);
        blocks.push(`| Name | Wert | Notiz |\n| --- | --- | --- |\n${rows.join('\n')}`);
      } else if (extra < 0.34) {
        blocks.push(
          `Die Formel $a^2 + b^2 = c^2$ gilt hier.\n\n$$\n\\int_0^${1 + int(9)} x^2 \\, dx\n$$`,
        );
      } else if (extra < 0.36) {
        blocks.push(`${sentence(i, false)} ^${word()}${int(1000)}`);
      }
    }
    if (inline.length > 0) blocks.push(inline.map((tag) => `#${tag}`).join(' '));
    if (hits(i, RARE_EVERY)) blocks.push(`Hier steht ${RARE_TERM} genau einmal.`);
    if (hits(i, MID_EVERY)) {
      blocks.push(`Der Begriff ${MID_TERM} taucht zweimal auf, hier und ${MID_TERM}-Folge.`);
    }
    if (random() < 0.04)
      blocks.push(`![[${/** @type {{ title: string }} */ (metas[int(count)]).title}]]`);
    if (random() < 0.05) {
      blocks.push(`Eine Fußnote steht hier.[^1]\n\n[^1]: ${sentence(i, false)}`);
    }

    let frontmatter = '';
    if (inFrontmatter.length > 0 || random() < 0.7) {
      const lines = ['---'];
      if (inFrontmatter.length > 0) lines.push(`tags: [${inFrontmatter.join(', ')}]`);
      lines.push(`status: ${pick(STATUS)}`, `prio: ${1 + int(5)}`);
      const day = new Date(Date.UTC(2022, 0, 1) + int(1800) * 86_400_000);
      lines.push(`erstellt: ${day.toISOString().slice(0, 10)}`, `autor: ${pick(AUTHORS)}`);
      if (random() < 0.08) lines.push(`aliases: [${capitalize(word())}]`);
      lines.push('---', '');
      frontmatter = lines.join('\n');
    }

    const content = `${frontmatter}${blocks.join('\n\n')}\n`;
    files.push({ path: meta.path, content });
    searchable.push({
      lower: content.toLowerCase(),
      name: meta.title.toLowerCase(),
      tags: tagList,
    });
    const size = Buffer.byteLength(content);
    bytes += size;
    if (size > largest.bytes) largest = { path: meta.path, bytes: size };
  }

  files.push({
    path: BASE_ALL,
    content: `# Alle Notizen
filters: file.ext == "md"
formulas:
  groesse: (file.size / 1000).toFixed(1) + " kB"
properties:
  formula.groesse:
    displayName: Größe
views:
  - type: table
    name: Tabelle
    order:
      - file.name
      - status
      - prio
      - autor
      - formula.groesse
      - file.tags
`,
  });
  files.push({
    path: BASE_OPEN,
    content: `# Offene Aufgaben
filters: status == "offen"
views:
  - type: table
    name: Nach Priorität
    order:
      - file.name
      - prio
      - autor
    groupBy:
      property: prio
      direction: ASC
`,
  });

  /** Notizen, in denen `term` im Text oder Namen vorkommt (ohne Rücksicht auf Groß-/Kleinschreibung). */
  const containing = (/** @type {string} */ term) => {
    const needle = term.toLowerCase();
    return searchable.filter((note) => note.lower.includes(needle) || note.name.includes(needle))
      .length;
  };
  /** @type {SearchProbe[]} */
  const probes = [
    {
      id: 'selten',
      label: 'seltener Begriff',
      query: RARE_TERM,
      expectedFiles: containing(RARE_TERM),
    },
    {
      id: 'mittel',
      label: 'Begriff in jeder 20. Notiz',
      query: MID_TERM,
      expectedFiles: containing(MID_TERM),
    },
    {
      id: 'haeufig',
      label: 'Wort in fast jeder Notiz',
      query: COMMON_TERM,
      expectedFiles: containing(COMMON_TERM),
    },
    {
      id: 'tag',
      label: 'Tag-Operator',
      query: `tag:#${PROBE_TAG}`,
      expectedFiles: searchable.filter((note) => note.tags.includes(PROBE_TAG)).length,
    },
  ];

  const folders = new Set();
  for (const { path: filePath } of files) {
    for (let dir = path.posix.dirname(filePath); dir !== '.'; dir = path.posix.dirname(dir)) {
      folders.add(dir);
    }
  }
  return {
    files,
    probes,
    summary: {
      notes: count,
      files: files.length,
      folders: folders.size,
      bytes,
      links: linkTotal,
      unresolvedLinks: unresolvedTotal,
      largestNote: largest,
    },
  };
}

/**
 * Schreibt den Vault nach `root` (samt leerer `.obsidian/app.json`, die jeder Vault hat) und legt
 * Ordner an. Schreibt in Gruppen, damit nicht zehntausend Dateien gleichzeitig offen sind.
 * @param {string} root
 * @param {LoadVault} vault
 */
export async function writeVault(root, vault) {
  await mkdir(path.join(root, '.obsidian'), { recursive: true });
  await writeFile(path.join(root, '.obsidian', 'app.json'), '{}\n');
  const folders = new Set(vault.files.map((file) => path.dirname(path.join(root, file.path))));
  for (const folder of folders) await mkdir(folder, { recursive: true });
  const GROUP = 200;
  for (let start = 0; start < vault.files.length; start += GROUP) {
    await Promise.all(
      vault.files
        .slice(start, start + GROUP)
        .map((file) => writeFile(path.join(root, file.path), file.content)),
    );
  }
}

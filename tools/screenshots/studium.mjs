// Ein Fach für die Bilder von „Heute“, Ordnerseite, Karte und Pfad: Folien als PDF, Mitschriften und
// Termine. Es entsteht erst beim Aufnehmen, weil sich die Termine nach dem heutigen Tag richten.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const MODULE = 'Studium/Pilzkunde';

/** Thema je Termin und Tage bis dahin; der sechste ist heute. */
const LESSONS = [
  ['Was ein Pilz ist', -35],
  ['Hyphen und Myzel', -28],
  ['Fruchtkörper', -21],
  ['Sporen', -14],
  ['Lebenszyklus', -7],
  ['Mykorrhiza', 0],
  ['Pilze im Wald', 14],
  ['Zucht auf Stroh', 21],
];
const EXAM_IN_DAYS = 37;

/** Folien je Skript: Überschrift und Stichpunkte. */
const SLIDES = [
  [
    'Lernziele',
    ['Begriffe sicher verwenden', 'Aufbau zeichnen und beschriften', 'Beispiele nennen'],
  ],
  [
    'Aufbau',
    ['Hyphen wachsen an der Spitze', 'Viele Hyphen bilden ein Myzel', 'Zellwände aus Chitin'],
  ],
  ['Zusammenfassung', ['Der Pilz lebt verborgen', 'Der Fruchtkörper dient den Sporen']],
];

const NOTES = {
  1: 'Pilze sind weder Pflanzen noch Tiere. Sie bauen keine Nährstoffe auf, sondern schließen vorhandene auf, siehe [[Substrat]].',
  2: 'Eine [[Hyphen|Hyphe]] ist ein einzelner Faden. Viele zusammen heißen Myzel.\n\n- [ ] Zeichnung aus Folie 2 nachholen',
  3: 'Der [[Fruchtkörper]] ist nur der sichtbare Teil. Er entsteht, wenn Temperatur, Licht und Luft passen.',
  4: [
    'Skript: [[Pilzkunde_04_Sporen.pdf]]',
    '',
    '## Wie Sporen entstehen',
    '',
    'An den Lamellen sitzen Ständerzellen mit je vier Sporen. Ein [[Fruchtkörper]] gibt davon Milliarden ab, die meisten keimen nie.',
    '',
    '| Farbe | Beispiel |',
    '| --- | --- |',
    '| weiß | [[Austernseitling]] |',
    '| braun | Champignon |',
    '| rosa | Dachpilz |',
    '',
    '## Verbreitung',
    '',
    '- Wind trägt sie am weitesten',
    '- Tiere fressen Fruchtkörper und tragen Sporen fort',
    '- Regen spritzt sie aus Bovisten',
    '',
    '> [!tip] Für die Klausur',
    '> Sporenabdruck erklären können: Hut mit den Lamellen nach unten auf Papier legen, über Nacht warten.',
    '',
    '- [ ] Sporenabdruck selbst ausprobieren',
    '',
    'Weiter mit dem [[Lebenszyklus der Pilze]].',
  ].join('\n'),
};

/** @param {number} offset @returns {string} Tag als `JJJJ-MM-TT` in Ortszeit */
function day(offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (/** @type {number} */ value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Ein kleines PDF im Querformat, je Folie eine Überschrift und Stichpunkte.
 * @param {string} title @param {number} lesson @returns {Buffer}
 */
function slidesPdf(title, lesson) {
  const escape = (/** @type {string} */ text) => text.replace(/[\\()]/g, '\\$&');
  const pages = [[title, [`Pilzkunde, Termin ${lesson}`]], ...SLIDES];
  const fonts = ['Helvetica-Bold', 'Helvetica'].map(
    (name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`,
  );
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', ...fonts];
  const kids = pages.map(([heading, points], index) => {
    const lines = /** @type {string[]} */ (points).map(
      (point, row) =>
        `BT /F2 22 Tf 60 ${250 - row * 44} Td (${index === 0 ? '' : '\x95  '}${escape(point)}) Tj ET`,
    );
    const content = [
      '0.11 0.23 0.17 rg 0 0 24 405 re f',
      '0.9 0.65 0.24 rg 60 296 90 5 re f',
      '0.09 0.15 0.12 rg',
      `BT /F1 34 Tf 60 316 Td (${escape(String(heading))}) Tj ET`,
      ...lines,
      `0.4 0.46 0.43 rg BT /F2 12 Tf 670 24 Td (${index + 1}) Tj ET`,
    ].join('\n');
    const id = objects.length + 1;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 720 405] /Contents ${id + 1} 0 R ` +
        '/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>',
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    );
    return `${id} 0 R`;
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let text = '%PDF-1.7\n';
  const offsets = objects.map((body, index) => {
    const offset = text.length;
    text += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = text.length;
  text +=
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(text, 'latin1');
}

/** Schreibt das Fach in die Kopie des Beispiel-Vaults. @param {string} vault */
export async function writeStudyModule(vault) {
  /** @type {Record<string, string | Buffer>} */
  const files = {
    'Termine.md': [
      '---',
      `klausur: ${day(EXAM_IN_DAYS)}`,
      '---',
      '| Termin | Datum | Thema |',
      '| --- | --- | --- |',
      ...LESSONS.map(
        ([topic, offset], index) => `| ${index + 1} | ${day(Number(offset))} | ${topic} |`,
      ),
      '',
    ].join('\n'),
    'Klausur/Lernzettel.md':
      '# Lernzettel\n\n- [ ] Begriffe aus Termin 1 bis 3 wiederholen\n- Verbreitung aus [[4. Vorlesung Sporen]]\n',
  };
  LESSONS.forEach(([topic], index) => {
    const lesson = index + 1;
    const number = String(lesson).padStart(2, '0');
    const name = `Pilzkunde_${number}_${String(topic).replaceAll(' ', '_')}`;
    // Die letzten beiden Skripte gibt es noch nicht, und zu Termin 5 fehlt die Mitschrift.
    if (lesson <= 6) files[`Skripte/${name}.pdf`] = slidesPdf(String(topic), lesson);
    if (lesson <= 4) {
      const note = NOTES[/** @type {1 | 2 | 3 | 4} */ (lesson)];
      files[`Vorlesungen/${lesson}. Vorlesung ${topic}.md`] = `# ${topic}\n\n${note}\n`;
    }
    if (lesson <= 3) {
      files[`Zusammenfassungen/${name}_zusammenfassung.md`] =
        `# ${topic}\n\nZur Mitschrift: [[${lesson}. Vorlesung ${topic}]]\n`;
    }
    if (lesson % 2 === 0 && lesson <= 4) {
      files[`Übungen/Übung_${number}.pdf`] = slidesPdf(`Übung zu ${topic}`, lesson);
    }
  });
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(vault, MODULE, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}

// Ein Fach für die Bilder von „Heute“, Ordnerseite, Karte und Pfad: Folien als PDF, Mitschriften und
// Termine. Es entsteht erst beim Aufnehmen, weil sich die Termine nach dem heutigen Tag richten.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const EXAM_IN_DAYS = 37;

/** Tage bis zu jedem Termin; der sechste ist heute. */
const OFFSETS = [-35, -28, -21, -14, -7, 0, 14, 21];

/**
 * @typedef {object} StudyModule
 * @property {string} folder
 * @property {string} subject
 * @property {readonly string[]} topics Thema je Termin
 * @property {readonly (readonly [heading: string, points: readonly string[]])[]} slides
 * @property {readonly string[]} notes Text der Mitschriften ab dem ersten Termin
 * @property {string} lessonNote Name der Notiz mit den Terminen
 * @property {string} exam Eigenschaft mit dem Tag der Prüfung
 * @property {string} columns Kopf der Tabelle darin
 * @property {readonly [file: string, content: string]} cheatSheet
 * @property {string} lesson Zeile auf der ersten Folie, vor der Nummer
 * @property {string} linkToNotes
 * @property {string} exerciseOn
 * @property {(lesson: number, topic: string) => string} lecture Name der Mitschrift
 * @property {(name: string) => string} script
 * @property {(name: string) => string} summary
 * @property {(number: string) => string} exercise
 */

/** @type {Readonly<Record<'de' | 'en', StudyModule>>} */
const MODULES = {
  de: {
    folder: 'Studium/Pilzkunde',
    subject: 'Pilzkunde',
    topics: [
      'Was ein Pilz ist',
      'Hyphen und Myzel',
      'Fruchtkörper',
      'Sporen',
      'Lebenszyklus',
      'Mykorrhiza',
      'Pilze im Wald',
      'Zucht auf Stroh',
    ],
    slides: [
      [
        'Lernziele',
        ['Begriffe sicher verwenden', 'Aufbau zeichnen und beschriften', 'Beispiele nennen'],
      ],
      [
        'Aufbau',
        ['Hyphen wachsen an der Spitze', 'Viele Hyphen bilden ein Myzel', 'Zellwände aus Chitin'],
      ],
      ['Zusammenfassung', ['Der Pilz lebt verborgen', 'Der Fruchtkörper dient den Sporen']],
    ],
    notes: [
      'Pilze sind weder Pflanzen noch Tiere. Sie bauen keine Nährstoffe auf, sondern schließen vorhandene auf, siehe [[Substrat]].',
      'Eine [[Hyphen|Hyphe]] ist ein einzelner Faden. Viele zusammen heißen Myzel.\n\n- [ ] Zeichnung aus Folie 2 nachholen',
      'Der [[Fruchtkörper]] ist nur der sichtbare Teil. Er entsteht, wenn Temperatur, Licht und Luft passen.',
      [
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
    ],
    lessonNote: 'Termine.md',
    exam: 'klausur',
    columns: '| Termin | Datum | Thema |',
    cheatSheet: [
      'Klausur/Lernzettel.md',
      '# Lernzettel\n\n- [ ] Begriffe aus Termin 1 bis 3 wiederholen\n- Verbreitung aus [[4. Vorlesung Sporen]]\n',
    ],
    lesson: 'Pilzkunde, Termin',
    linkToNotes: 'Zur Mitschrift:',
    exerciseOn: 'Übung zu',
    lecture: (lesson, topic) => `Vorlesungen/${lesson}. Vorlesung ${topic}`,
    script: (name) => `Skripte/${name}.pdf`,
    summary: (name) => `Zusammenfassungen/${name}_zusammenfassung.md`,
    exercise: (number) => `Übungen/Übung_${number}.pdf`,
  },
  en: {
    folder: 'Studies/Mycology',
    subject: 'Mycology',
    topics: [
      'What a fungus is',
      'Hyphae and mycelium',
      'Fruiting bodies',
      'Spores',
      'Life cycle',
      'Mycorrhiza',
      'Fungi in the forest',
      'Growing on straw',
    ],
    slides: [
      [
        'Learning goals',
        ['Use the terms with confidence', 'Draw and label the structure', 'Give examples'],
      ],
      [
        'Structure',
        ['Hyphae grow at the tip', 'Many hyphae form a mycelium', 'Cell walls made of chitin'],
      ],
      ['Summary', ['The fungus lives out of sight', 'The fruiting body serves the spores']],
    ],
    notes: [
      'Fungi are neither plants nor animals. They do not build up nutrients but break down existing ones, see [[Substrate]].',
      'A [[Hyphae|hypha]] is a single thread. Many of them together are called mycelium.\n\n- [ ] Redraw the figure from slide 2',
      'The [[Fruiting bodies|fruiting body]] is only the visible part. It forms when temperature, light and air are right.',
      [
        'Slides: [[Mycology_04_Spores.pdf]]',
        '',
        '## How spores form',
        '',
        'The gills carry cells with four spores each. One of the [[Fruiting bodies]] releases billions of them, and most never germinate.',
        '',
        '| Color | Example |',
        '| --- | --- |',
        '| white | [[Oyster mushroom]] |',
        '| brown | Button mushroom |',
        '| pink | Deer mushroom |',
        '',
        '## Dispersal',
        '',
        '- Wind carries them the farthest',
        '- Animals eat fruiting bodies and carry spores away',
        '- Rain splashes them out of puffballs',
        '',
        '> [!tip] For the exam',
        '> Be able to explain a spore print: put the cap on paper with the gills facing down and wait overnight.',
        '',
        '- [ ] Try making a spore print',
        '',
        'Continue with the [[Life cycle of fungi]].',
      ].join('\n'),
    ],
    lessonNote: 'Sessions.md',
    exam: 'exam',
    columns: '| Session | Date | Topic |',
    cheatSheet: [
      'Exam/Cheat sheet.md',
      '# Cheat sheet\n\n- [ ] Review the terms from sessions 1 to 3\n- Dispersal from [[Lecture 4 Spores]]\n',
    ],
    lesson: 'Mycology, session',
    linkToNotes: 'Lecture notes:',
    exerciseOn: 'Exercise on',
    lecture: (lesson, topic) => `Lectures/Lecture ${lesson} ${topic}`,
    script: (name) => `Slides/${name}.pdf`,
    summary: (name) => `Summaries/${name}_summary.md`,
    exercise: (number) => `Exercises/Exercise_${number}.pdf`,
  },
};

/** Ordner des Fachs im Vault. @param {'de' | 'en'} language */
export const moduleFolder = (language) => MODULES[language].folder;

/** @param {number} offset @returns {string} Tag als `JJJJ-MM-TT` in Ortszeit */
export function day(offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (/** @type {number} */ value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Ein kleines PDF im Querformat, je Folie eine Überschrift und Stichpunkte.
 * @param {Pick<StudyModule, 'lesson' | 'slides'>} study @param {string} title @param {number} lesson
 * @returns {Buffer}
 */
export function slidesPdf(study, title, lesson) {
  const escape = (/** @type {string} */ text) => text.replace(/[\\()]/g, '\\$&');
  const pages = [[title, [`${study.lesson} ${lesson}`]], ...study.slides];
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

/**
 * Schreibt das Fach in die Kopie des Beispiel-Vaults.
 * @param {string} vault @param {'de' | 'en'} language
 */
export async function writeStudyModule(vault, language) {
  const study = MODULES[language];
  const [cheatSheet, cheatSheetText] = study.cheatSheet;
  /** @type {Record<string, string | Buffer>} */
  const files = {
    [study.lessonNote]: [
      '---',
      `${study.exam}: ${day(EXAM_IN_DAYS)}`,
      '---',
      study.columns,
      '| --- | --- | --- |',
      ...study.topics.map(
        (topic, index) => `| ${index + 1} | ${day(Number(OFFSETS[index]))} | ${topic} |`,
      ),
      '',
    ].join('\n'),
    [cheatSheet]: cheatSheetText,
  };
  study.topics.forEach((topic, index) => {
    const lesson = index + 1;
    const number = String(lesson).padStart(2, '0');
    const name = `${study.subject}_${number}_${topic.replaceAll(' ', '_')}`;
    const lecture = study.lecture(lesson, topic);
    // Die letzten beiden Skripte gibt es noch nicht, und zu Termin 5 fehlt die Mitschrift.
    if (lesson <= 6) files[study.script(name)] = slidesPdf(study, topic, lesson);
    if (lesson <= 4) files[`${lecture}.md`] = `# ${topic}\n\n${study.notes[index]}\n`;
    if (lesson <= 3) {
      files[study.summary(name)] =
        `# ${topic}\n\n${study.linkToNotes} [[${path.basename(lecture)}]]\n`;
    }
    if (lesson % 2 === 0 && lesson <= 4) {
      files[study.exercise(number)] = slidesPdf(study, `${study.exerciseOn} ${topic}`, lesson);
    }
  });
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(vault, study.folder, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}

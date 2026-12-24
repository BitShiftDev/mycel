// Titel, Untertitel (`captions`) und Abspann des Demo-Videos, dazu die Texte der Oberfläche (`ui`),
// die nur seine Szenen brauchen. Alles Übrige steht in `../screenshots/texts.mjs`.

/** @typedef {typeof de} VideoTexts */

const de = {
  title: ['Die quelloffene Notizen-App,', 'die deinen Obsidian-Vault öffnet.'],
  end: ['Lokal. Ohne Konto. Quelloffen.', 'Für Windows, macOS und Linux'],
  address: 'bitshiftdev.de/mycel',

  captions: {
    open: 'Öffne deinen Obsidian-Vault, so wie er ist.',
    plugins: 'Viele Community-Plugins laufen weiter, sobald du zustimmst.',
    design: 'Erst klassisch, mit einem Klick in der neuen Oberfläche.',
    today: 'Im Studium: Vorlesungen, Aufgaben und Klausuren auf einen Blick.',
    subject: 'Jedes Fach hat eine Seite und zeigt, was noch fehlt.',
    sideBySide: 'Mitschrift und Folien liegen nebeneinander.',
    quote: 'Zitate landen mit Seitenzahl in der Notiz.',
    work: 'Bei der Arbeit: Termine, Fristen und Aufgaben je Projekt.',
    minutes: 'Protokolle beginnen mit einer Vorlage.',
    people: 'Aufgaben gehen mit @ an die richtige Person.',
    table: 'Tabellen bearbeitest du direkt in der Notiz.',
    toolbar: 'Formatieren geht per Klick, auch ohne Markdown zu kennen.',
    search: 'Eine Suche für Dateien, Notizen und PDFs.',
    map: 'Die Karte zeigt, was zusammengehört.',
    dark: 'Hell oder dunkel, wie du magst.',
  },

  ui: {
    quoteLine: 'Viele Hyphen bilden ein Myzel',
    quoteButton: 'Zitieren',
    quoted: 'zitiert',
    beginMinutes: 'Protokoll beginnen',
    minutesTask: 'Testbestellung aufgeben @Ja',
    mapRow: 'Karte',
    species: 'Austernseitling',
  },
};

/** @type {VideoTexts} */
const en = {
  title: ['The open-source notes app', 'that opens your Obsidian vault.'],
  end: ['Local. No account. Open source.', 'For Windows, macOS and Linux'],
  address: 'bitshiftdev.de/en/mycel',

  captions: {
    open: 'Open your Obsidian vault just as it is.',
    plugins: 'Many community plugins keep working once you agree.',
    design: 'Classic at first, one click to the new interface.',
    today: 'For your studies: lectures, tasks and exams at a glance.',
    subject: 'Every subject has a page that shows what is missing.',
    sideBySide: 'Lecture notes and slides sit side by side.',
    quote: 'Quotes land in your note with their page number.',
    work: 'At work: meetings, deadlines and tasks by project.',
    minutes: 'Minutes start from a template.',
    people: 'Assign tasks to the right person with @.',
    table: 'Edit tables right inside the note.',
    toolbar: 'Format with a click, no Markdown needed.',
    search: 'One search for files, notes and PDFs.',
    map: 'The map shows what belongs together.',
    dark: 'Light or dark, as you like.',
  },

  ui: {
    quoteLine: 'Many hyphae form a mycelium',
    quoteButton: 'Quote',
    quoted: 'Quoted',
    beginMinutes: 'Start minutes',
    minutesTask: 'Place a test order @Ja',
    mapRow: 'Map',
    species: 'Oyster mushroom',
  },
};

export const VIDEO_TEXTS = { de, en };

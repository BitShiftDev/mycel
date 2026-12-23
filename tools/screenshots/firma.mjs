// Der Vault einer kleinen Firma für die Bilder zum Profil „Arbeit“: zwei Projekte mit Besprechungen,
// Protokollen und Fristen. Er entsteht wie das Fach in `studium.mjs` erst beim Aufnehmen, weil sich
// die Termine nach dem heutigen Tag richten.
import { mkdir, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { day, slidesPdf } from './studium.mjs';

/**
 * @typedef {object} Company
 * @property {string} name Name des Vaults
 * @property {string} projects Ordner der Projekte
 * @property {string} website
 * @property {string} server
 * @property {string} lessonNote Name der Notiz mit den Terminen
 * @property {string} deadline Eigenschaft mit der Frist
 * @property {string} columns Kopf der Tabelle darin
 * @property {string} minutes Ordner und Anfang des Namens der Protokolle
 * @property {string} presentations Ordner der Präsentationen
 * @property {string} meeting Zeile auf der ersten Folie, vor der Nummer
 * @property {readonly string[]} websiteTopics
 * @property {readonly string[]} serverTopics
 * @property {readonly (readonly [heading: string, points: readonly string[]])[]} slides
 * @property {readonly string[]} websiteMinutes
 * @property {(offset: (days: number) => string) => string} serverPlan Aufgaben zum Umzug
 * @property {string} calendar Kalender mit Terminen ohne Projekt
 * @property {readonly (readonly [title: string, start: string, end: string, place: string])[]} events
 * @property {(offset: (days: number) => string) => Readonly<Record<string, string>>} notes
 */

/** @type {Readonly<Record<'de' | 'en', Company>>} */
const COMPANIES = {
  de: {
    name: 'Nordlicht IT',
    projects: 'Projekte',
    website: 'Website Bäckerei Lindner',
    server: 'Serverumzug',
    lessonNote: 'Termine.md',
    deadline: 'frist',
    columns: '| Termin | Datum | Thema |',
    minutes: 'Protokolle/Protokoll',
    presentations: 'Präsentationen',
    meeting: 'Website Bäckerei Lindner, Termin',
    websiteTopics: ['Auftakt', 'Seitenstruktur', 'Entwurf', 'Bestellformular', 'Abnahme'],
    serverTopics: ['Bestandsaufnahme', 'Umzugsplan', 'Probelauf'],
    slides: [
      ['Ziele', ['Vorbestellung über die Website', 'Öffnungszeiten je Filiale', 'Pflege im Haus']],
      ['Nächste Schritte', ['Entwurf abstimmen', 'Texte und Fotos sammeln']],
    ],
    websiteMinutes: [
      'Die neue Seite soll Vorbestellungen annehmen. Ansprechpartnerin ist Frau Lindner.\n\n- [x] Zugang zum alten Server anfordern',
      'Fünf Seiten reichen: Start, Sortiment, Filialen, Vorbestellen, Kontakt.\n\n- [ ] Texte der Filialen anfragen @Jana',
      'Der zweite Entwurf gefällt, das Grün wird dunkler.\n\n- [ ] Fotos der Backstube einplanen @Malik',
    ],
    serverPlan: (inDays) =>
      `# Umzugsplan\n\n- [ ] ${inDays(-1)} Zweite Festplatte bestellen @Malik\n- [ ] ${inDays(5)} Probelauf ankündigen @Jana\n`,
    calendar: 'Kalender/Team.ics',
    events: [
      ['Teamrunde', '0900', '0930', 'Küche'],
      ['Telefonat Praxis Dr. Ohm', '1530', '1600', ''],
    ],
    notes: (inDays) => ({
      'Angebote.md': `# Angebote\n\n- [ ] ${inDays(0)} Angebot an Tischlerei Brandt senden @Jana\n- [ ] ${inDays(2)} Wartungsvertrag Praxis Dr. Ohm verlängern\n`,
      'Wissen/Einarbeitung.md':
        '# Einarbeitung\n\nZugänge, Geräte und die ersten zwei Wochen. Danach weiter mit [[Datensicherung]].\n',
      'Wissen/Datensicherung.md':
        '# Datensicherung\n\nJede Nacht, zusätzlich vor jedem [[Einarbeitung|Wechsel]] am Server.\n',
    }),
  },
  en: {
    name: 'Northlight IT',
    projects: 'Projects',
    website: 'Website Linden Bakery',
    server: 'Server move',
    lessonNote: 'Sessions.md',
    deadline: 'deadline',
    columns: '| Session | Date | Topic |',
    minutes: 'Minutes/Minutes',
    presentations: 'Presentations',
    meeting: 'Website Linden Bakery, session',
    websiteTopics: ['Kickoff', 'Site structure', 'Design', 'Order form', 'Sign-off'],
    serverTopics: ['Inventory', 'Moving plan', 'Test run'],
    slides: [
      ['Goals', ['Preorders on the website', 'Opening hours per shop', 'Upkeep in-house']],
      ['Next steps', ['Agree on the design', 'Collect texts and photos']],
    ],
    websiteMinutes: [
      'The new site should take preorders. Our contact is Ms. Linden.\n\n- [x] Request access to the old server',
      'Five pages are enough: home, products, shops, preorder, contact.\n\n- [ ] Ask for the texts about the shops @Jana',
      'They like the second design, the green gets darker.\n\n- [ ] Plan photos of the bakery @Malik',
    ],
    serverPlan: (inDays) =>
      `# Moving plan\n\n- [ ] ${inDays(-1)} Order a second disk @Malik\n- [ ] ${inDays(5)} Announce the test run @Jana\n`,
    calendar: 'Calendar/Team.ics',
    events: [
      ['Team meeting', '0900', '0930', 'Kitchen'],
      ['Call with Dr. Ohm', '1530', '1600', ''],
    ],
    notes: (inDays) => ({
      'Quotes.md': `# Quotes\n\n- [ ] ${inDays(0)} Send the quote to Brandt Joinery @Jana\n- [ ] ${inDays(2)} Renew the maintenance contract with Dr. Ohm\n`,
      'Knowledge/Onboarding.md':
        '# Onboarding\n\nAccounts, devices and the first two weeks. Then continue with [[Backups]].\n',
      'Knowledge/Backups.md':
        '# Backups\n\nEvery night, and before every change on the server, see [[Onboarding]].\n',
    }),
  },
};

/** Ordner des gezeigten Projekts. @param {'de' | 'en'} language */
export function companyProject(language) {
  const { projects, website } = COMPANIES[language];
  return { projects, folder: `${projects}/${website}` };
}

/** Name des Vaults. @param {'de' | 'en'} language */
export const companyName = (language) => COMPANIES[language].name;

/** @param {Company} company @param {readonly string[]} topics @param {readonly number[]} offsets @param {number} deadline */
function sessions(company, topics, offsets, deadline) {
  return [
    '---',
    `${company.deadline}: ${day(deadline)}`,
    '---',
    company.columns,
    '| --- | --- | --- |',
    ...topics.map((topic, index) => `| ${index + 1} | ${day(Number(offsets[index]))} | ${topic} |`),
    '',
  ].join('\n');
}

/** Termine von heute, die zu keinem Projekt gehören. @param {Company} company */
function teamCalendar({ events }) {
  const today = day(0).replaceAll('-', '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    ...events.flatMap(([title, start, end, place]) => [
      'BEGIN:VEVENT',
      `UID:${start}@beispiel`,
      `DTSTART:${today}T${start}00`,
      `DTEND:${today}T${end}00`,
      `SUMMARY:${title}`,
      ...(place ? [`LOCATION:${place}`] : []),
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/**
 * Schreibt den Vault der Firma.
 * @param {string} vault @param {'de' | 'en'} language
 */
export async function writeCompany(vault, language) {
  const company = COMPANIES[language];
  const website = `${company.projects}/${company.website}`;
  const server = `${company.projects}/${company.server}`;
  /** @type {Record<string, string | Buffer>} */
  const files = {
    '.mycel/appearance.json': '{ "mycelDesign": "mycel" }\n',
    '.mycel/profile.json': '{ "profile": "work" }\n',
    ...company.notes(day),
    [company.calendar]: teamCalendar(company),
    [`${server}/${company.serverTopics[1]}.md`]: company.serverPlan(day),
    [`${server}/${company.lessonNote}`]: sessions(company, company.serverTopics, [-9, 5, 19], 26),
    [`${website}/${company.lessonNote}`]: sessions(
      company,
      company.websiteTopics,
      [-21, -14, -7, 0, 14],
      16,
    ),
  };
  company.websiteTopics.forEach((topic, index) => {
    const number = index + 1;
    const text = company.websiteMinutes[index];
    if (text)
      files[`${website}/${company.minutes} ${number} ${topic}.md`] = `# ${topic}\n\n${text}\n`;
    // Zur zweiten Besprechung fehlt die Präsentation, für die letzte gibt es noch keine.
    if (number !== 2 && number <= 4) {
      files[`${website}/${company.presentations}/${number}_${topic}.pdf`] = slidesPdf(
        { lesson: company.meeting, slides: company.slides },
        topic,
        number,
      );
    }
  });
  let hours = 1;
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(vault, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
    // „Zuletzt bearbeitet“ soll nach ein paar Tagen Arbeit aussehen.
    const time = new Date(Date.now() - (hours += 7) * 60 * 60 * 1000);
    await utimes(target, time, time);
  }
}

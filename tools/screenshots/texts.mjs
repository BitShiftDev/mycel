// Was sich an den Bildern je Sprache unterscheidet: der Beispiel-Vault, seine Namen und die Wörter
// der Oberfläche, über die `run.mjs` Knöpfe und Einträge findet.

/** @typedef {typeof de} Texts */

const de = {
  vault: 'vault',
  vaultName: 'Pilzgarten',
  outDir: 'docs/images',
  locale: 'de_DE',

  // Der Vault
  studyFolder: 'Studium',
  lecture: 'Vorlesungen/4. Vorlesung Sporen.md',
  slides: 'Skripte/Pilzkunde_06_Mykorrhiza.pdf',
  linkedSlides: 'Pilzkunde_04_Sporen',
  currentTopic: 'Mykorrhiza',
  cheatSheet: 'Klausur/Lernzettel.md',
  folders: ['Projekte', 'Wissen'],
  project: 'Projekte/Pilzzucht auf dem Balkon.md',
  substrate: 'Wissen/Substrat.md',
  lifeCycle: 'Wissen/Lebenszyklus der Pilze.md',
  canvas: 'Pilzzucht.canvas',
  base: 'Arten.base',
  renamed: 'Wissen/Myzel.md',
  newName: 'Pilzgeflecht',
  pluginStatus: 'Letzte Ernte',

  // Startseite: Ordner unter dem Heimatordner und ein fehlender
  recent: [
    ['Notizen', 'Pilzzucht'],
    ['Dokumente', 'Studium'],
    ['Notizen', 'Reisen'],
  ],
  missing: '/mnt/extern/Archiv',

  // Suchbegriffe
  search: 'myzel',
  commandSearch: 'öffnen',
  settingsSearch: 'schrift',

  // Oberfläche
  openVault: 'Vault öffnen …',
  trust: 'Vertrauen und aktivieren',
  zoomOut: 'Einen Schritt weiter',
  graphBusy: 'ordnet an',
  communityPlugins: 'Community-Plugins',
  spellcheck: 'Rechtschreibung',
  ready: 'Bereit',
  rename: 'Umbenennen',
  renamedNotice: 'umbenannt',
  undo: 'Rückgängig',

  // Eigene Profile
  profileTab: 'Profil',
  ownProfile: {
    name: 'Baustellen',
    template: 'work',
    terms: {
      area: ['Baustelle', 'Baustellen'],
      meeting: ['Begehung', 'Begehungen'],
      deadline: ['Abnahme', 'Abnahmen'],
      notes: 'Bericht',
    },
  },
  editProfile: 'Profil Baustellen bearbeiten',
};

/** @type {Texts} */
const en = {
  vault: 'vault-en',
  vaultName: 'Mushroom garden',
  outDir: 'docs/images/en',
  locale: 'en_US',

  studyFolder: 'Studies',
  lecture: 'Lectures/Lecture 4 Spores.md',
  slides: 'Slides/Mycology_06_Mycorrhiza.pdf',
  linkedSlides: 'Mycology_04_Spores',
  currentTopic: 'Mycorrhiza',
  cheatSheet: 'Exam/Cheat sheet.md',
  folders: ['Projects', 'Knowledge'],
  project: 'Projects/Growing mushrooms on the balcony.md',
  substrate: 'Knowledge/Substrate.md',
  lifeCycle: 'Knowledge/Life cycle of fungi.md',
  canvas: 'Growing mushrooms.canvas',
  base: 'Species.base',
  renamed: 'Knowledge/Mycelium.md',
  newName: 'Fungal network',
  pluginStatus: 'Last harvest',

  recent: [
    ['Notes', 'Mushrooms'],
    ['Documents', 'Studies'],
    ['Notes', 'Travel'],
  ],
  missing: '/mnt/external/Archive',

  search: 'mycelium',
  commandSearch: 'open',
  settingsSearch: 'font',

  openVault: 'Open vault …',
  trust: 'Trust and enable',
  zoomOut: 'One step further',
  graphBusy: 'arranging',
  communityPlugins: 'Community plugins',
  spellcheck: 'Spelling',
  ready: 'Ready',
  rename: 'Rename',
  renamedNotice: 'Renamed',
  undo: 'Undo',

  // Eigene Profile
  profileTab: 'Profile',
  ownProfile: {
    name: 'Building sites',
    template: 'work',
    terms: {
      area: ['Site', 'Sites'],
      meeting: ['Inspection', 'Inspections'],
      deadline: ['Handover', 'Handovers'],
      notes: 'Report',
    },
  },
  editProfile: 'Edit profile Building sites',
};

export const TEXTS = { de, en };

// Was nur die GIFs brauchen (`gifs.mjs`): eigene kurze Notizen und die Knöpfe, die sie anklicken.

/** @typedef {typeof gifDe} GifTexts */

const gifDe = {
  tryDesign: 'Ansehen',
  today: 'Heute',

  tableNote: 'Erntetabelle.md',
  tableContent: [
    '# Erntetabelle',
    '',
    'Was jeder Durchgang gebracht hat, frisch gewogen.',
    '',
    '| Art | Substrat | Gewicht |',
    '| --- | --- | ---: |',
    '| Austernseitling | Kaffeesatz | 420 g |',
    '| Limonenseitling | Stroh |  |',
    '| Shiitake | Buchenholz | 530 g |',
    '',
    'Der nächste Durchgang beginnt im Januar.',
    '',
  ].join('\n'),
  tableRow: ['Igelstachelbart', 'Hartholz', '380 g'],
  tableEnd: 'Der nächste Durchgang',
  sort: 'A → Z sortieren',

  toolbarNote: 'Ernte im Dezember.md',
  toolbarContent: [
    '# Ernte im Dezember',
    '',
    'Die Austernseitlinge sind heute reif.',
    '',
    'Vor der Ernte',
    '',
    'Messer schärfen',
    'Korb bereitstellen',
    'Waage holen',
    '',
  ].join('\n'),
  toolbar: 'Formatierung',
  boldLine: 'heute reif',
  bold: 'Fett',
  headingLine: 'Vor der Ernte',
  heading: 'Überschrift',
  heading2: 'Überschrift 2',
  tasks: ['Messer', 'Korb', 'Waage'],
  taskList: 'Aufgabenliste',
};

/** @type {GifTexts} */
const gifEn = {
  tryDesign: 'Take a look',
  today: 'Today',

  tableNote: 'Harvest log.md',
  tableContent: [
    '# Harvest log',
    '',
    'What each batch yielded, weighed fresh.',
    '',
    '| Species | Substrate | Weight |',
    '| --- | --- | ---: |',
    '| Oyster mushroom | Coffee grounds | 420 g |',
    '| Golden oyster | Straw |  |',
    '| Shiitake | Beech wood | 530 g |',
    '',
    'The next batch starts in January.',
    '',
  ].join('\n'),
  tableRow: ["Lion's mane", 'Hardwood', '380 g'],
  tableEnd: 'The next batch',
  sort: 'Sort A → Z',

  toolbarNote: 'December harvest.md',
  toolbarContent: [
    '# December harvest',
    '',
    'The oyster mushrooms are ready today.',
    '',
    'Before the harvest',
    '',
    'Sharpen the knife',
    'Set out the basket',
    'Get the scale',
    '',
  ].join('\n'),
  toolbar: 'Formatting',
  boldLine: 'ready today',
  bold: 'Bold',
  headingLine: 'Before the harvest',
  heading: 'Heading',
  heading2: 'Heading 2',
  tasks: ['Sharpen', 'Set out', 'Get the'],
  taskList: 'Task list',
};

export const GIF_TEXTS = { de: gifDe, en: gifEn };

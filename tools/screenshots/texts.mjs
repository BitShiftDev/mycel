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
};

export const TEXTS = { de, en };

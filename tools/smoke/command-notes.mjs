// Notizen für Befehle, die im Tiefentest (`npm run smoke -- --deep`) nicht in der Startnotiz laufen
// können: Ein Tabellenbefehl braucht den Cursor in einer Tabelle, ein Befehl von Excalidraw eine
// offene Zeichnung. Ohne sie lehnt das Plugin den Befehl ab, wie es soll, und der Test misst nichts.
//
// Regeln für einen Eintrag, damit der Test nicht beliebig nachgiebig wird:
// - Er stellt nur her, was ein Nutzer vor dem Befehl auch täte: Notiz öffnen, Cursor setzen, etwas
//   auswählen, vorher einen anderen Befehl ausführen. Befehle ohne Eintrag laufen in `Start.md`.
// - `source` nennt die Bedingung in `main.js`, an der der Befehl sonst scheitert, `version` die
//   Fassung, in der sie gelesen wurde.
// - `exempt` steht nur bei Befehlen, die auch in der passenden Notiz nicht anlaufen, mit dem Grund.
//   Der Test führt sie trotzdem aus; laufen sie doch an, zeigt der Bericht die Ausnahme als überholt.

/**
 * @typedef {{
 *   commands: readonly string[],
 *   source: string,
 *   file: string,
 *   view: string,
 *   ready?: string,
 *   beside?: string,
 *   cursor?: { line: string, ch: number },
 *   elements?: readonly string[],
 *   before?: { commands: readonly string[], view: string },
 *   undo?: readonly string[],
 *   exempt?: string,
 * }} CommandSituation
 *   `commands`: Befehle ohne die ID des Plugins davor, `file`: Notiz, die der Test öffnet, `view`:
 *   View-Typ, in dem sie dann erscheinen muss, `ready`: Selektor in der View, auf den der Test
 *   wartet, `beside`: Datei, die vorher in einem eigenen Tab offen ist, `cursor`: Anfang der Zeile und Spalte für den Cursor,
 *   `elements`: IDs der ausgewählten Elemente einer Zeichnung, `before`: Befehle, die vorher laufen,
 *   und die View, die der Tab danach zeigt, `undo`: Befehle danach, die eine Umstellung für die ganze
 *   Sitzung zurücknehmen, damit sie die folgenden Befehle nicht betrifft
 * @typedef {{
 *   version: string,
 *   files: Record<string, string>,
 *   situations: readonly CommandSituation[],
 * }} CommandNotes
 *   `files`: Dateien, die nur der Vault dieses Plugins bekommt, vor jedem Befehl wiederhergestellt
 */

const TABLE_NOTE = `# Tabelle

| Obst  | Anzahl | Preis |
| ----- | ------ | ----- |
| Apfel | 3      | 2     |
| Birne | 1      | 4     |
| Kirsche | 2    | 3     |
| Summe |        |       |
<!-- TBLFM: @>$2=sum(@I..@-1) -->
`;

const BOARD = `---

kanban-plugin: board

---

## Offen

- [ ] Erste Karte
- [ ] Zweite Karte mit [[Start]]


## Erledigt

**Complete**
- [x] Fertige Karte




%% kanban:settings
\`\`\`
{"kanban-plugin":"board"}
\`\`\`
%%
`;

/**
 * Ein Element einer Zeichnung mit den Feldern, die Excalidraw selbst speichert.
 * @param {string} id @param {string} type @param {number} x @param {Record<string, unknown>} [extra]
 */
const element = (id, type, x, extra = {}) => ({
  id,
  type,
  x,
  y: 0,
  width: 160,
  height: 120,
  angle: 0,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'solid',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  opacity: 100,
  groupIds: [],
  frameId: null,
  roundness: null,
  seed: 1,
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  boundElements: null,
  updated: 1,
  link: null,
  locked: false,
  ...extra,
});

/** @param {string} id @param {string} fileId @param {number} x */
const image = (id, fileId, x) =>
  element(id, 'image', x, { fileId, status: 'saved', scale: [1, 1], crop: null });

/** @param {readonly object[]} elements */
const scene = (elements) =>
  JSON.stringify({
    type: 'excalidraw',
    version: 2,
    source: 'https://github.com/zsviczian/obsidian-excalidraw-plugin',
    elements,
    appState: { gridSize: null, viewBackgroundColor: '#ffffff' },
    files: {},
  });

/**
 * Eine Zeichnung als Notiz, wie Excalidraw sie speichert.
 * @param {{
 *   mode: 'parsed' | 'raw',
 *   elements: readonly object[],
 *   text?: string,
 *   embedded?: Record<string, string>,
 * }} drawing `text`: Text des Elements `text0001`, `embedded`: Datei-ID → Link oder Adresse
 */
function drawing({ mode, elements, text, embedded = {} }) {
  const files = Object.entries(embedded).map(([id, target]) => `${id}: ${target}\n\n`);
  return [
    `---\n\nexcalidraw-plugin: ${mode}\ntags: [excalidraw]\n\n---\n`,
    '# Rückseite\n\nEin Absatz auf der Rückseite der Zeichnung.\n\n',
    '# Excalidraw Data\n\n## Text Elements\n',
    ...(text === undefined ? [] : [`${text} ^text0001\n\n`]),
    ...(files.length > 0 ? ['## Embedded Files\n', ...files] : []),
    `%%\n## Drawing\n\`\`\`json\n${scene(elements)}\n\`\`\`\n%%\n`,
  ].join('');
}

const TEXT = 'Ein Text';

const DRAWING = drawing({
  mode: 'parsed',
  text: TEXT,
  elements: [
    element('form0001', 'rectangle', 0),
    element('text0001', 'text', 200, {
      height: 25,
      text: TEXT,
      rawText: TEXT,
      originalText: TEXT,
      fontSize: 20,
      fontFamily: 5,
      textAlign: 'left',
      verticalAlign: 'top',
      containerId: null,
      autoResize: true,
      lineHeight: 1.25,
    }),
    element('rahmen01', 'frame', 400, { name: 'Rahmen' }),
    image('bild0001', 'dateibild', 600),
    image('bild0002', 'dateizeichnung', 800),
    image('bild0003', 'dateinotiz', 1000),
  ],
  embedded: {
    dateibild: '[[Bild.svg]]',
    dateizeichnung: '[[Rohtext.excalidraw]]',
    dateinotiz: '[[Zweite Notiz.md]]',
  },
});

/** Eigene Zeichnung: Excalidraw lädt Einbettungen erst, wenn sie im Bild sind. */
const EMBEDS_FILE = 'Einbettungen.excalidraw.md';
const EMBEDS = drawing({
  mode: 'parsed',
  elements: [
    element('einbett1', 'embeddable', 0, { link: '[[Zweite Notiz]]', scale: [1, 1] }),
    element('einbett2', 'embeddable', 200, {
      link: '[[Einbettungen.excalidraw#Rückseite]]',
      scale: [1, 1],
    }),
    element('einbett3', 'embeddable', 400, { link: '[[Seite.pdf]]', scale: [1, 1] }),
  ],
});

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60" viewBox="0 0 80 60">' +
  '<rect width="80" height="60" fill="#4a7c59"/></svg>\n';

/** Eine leere Seite; PDF.js baut die fehlende Querverweistabelle selbst auf. */
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj
trailer<</Root 1 0 R>>
%%EOF
`;

const DRAWING_FILE = 'Zeichnung.excalidraw.md';
const IN_DRAWING = { file: DRAWING_FILE, view: 'excalidraw' };
const IN_EMBEDS = { file: EMBEDS_FILE, view: 'excalidraw' };

/** @type {Record<string, CommandNotes>} Plugin-ID → Notizen und Lagen für seine Befehle */
export const COMMAND_NOTES = {
  'table-editor-obsidian': {
    version: '0.23.2',
    files: { 'Tabelle.md': TABLE_NOTE },
    situations: [
      {
        // Mittlere Zelle: Von dort lässt sich in jede Richtung verschieben und springen.
        commands: [
          'next-row',
          'next-cell',
          'previous-cell',
          'format-table',
          'format-all-tables',
          'insert-column',
          'insert-row',
          'escape-table',
          'left-align-column',
          'center-align-column',
          'right-align-column',
          'move-column-left',
          'move-column-right',
          'move-row-up',
          'move-row-down',
          'delete-column',
          'delete-row',
          'sort-rows-ascending',
          'sort-rows-descending',
          'transpose',
          'evaluate-formulas',
        ],
        source: '`if(c)return _.cursorIsInTable()`',
        file: 'Tabelle.md',
        view: 'markdown',
        cursor: { line: '| Birne', ch: 11 },
      },
    ],
  },
  'obsidian-kanban': {
    version: '2.0.51',
    files: { 'Board.md': BOARD, 'Leer.md': '' },
    situations: [
      {
        commands: [
          'archive-completed-cards',
          'toggle-kanban-view',
          'add-kanban-lane',
          'view-board',
          'view-table',
          'view-list',
          'open-board-settings',
        ],
        source: '`getActiveViewOfType(…)` mit der View des Boards',
        file: 'Board.md',
        view: 'kanban',
        ready: '.kanban-plugin__lane',
      },
      {
        commands: ['convert-to-kanban'],
        source: '`n.file.stat.size===0`',
        file: 'Leer.md',
        view: 'markdown',
      },
    ],
  },
  'obsidian-excalidraw-plugin': {
    version: '2.30.1',
    files: {
      [DRAWING_FILE]: DRAWING,
      [EMBEDS_FILE]: EMBEDS,
      'Rohtext.excalidraw.md': drawing({
        mode: 'raw',
        elements: [element('form0002', 'ellipse', 0)],
      }),
      // Eigene Zeichnung, damit nur ihr Befehl nach dem Bild im Netz fragt.
      'Netzbild.excalidraw.md': drawing({
        mode: 'parsed',
        elements: [image('bild0004', 'dateinetz', 0)],
        embedded: { dateinetz: 'https://example.invalid/bild.png' },
      }),
      'Alt.excalidraw': `${scene([element('form0003', 'diamond', 0)])}\n`,
      'Bild.svg': SVG,
      // Das exportierte Bild der Zeichnung, wie Excalidraw es neben ihr ablegt.
      'Zeichnung.excalidraw.svg': SVG,
      'Bildnotiz.md': '# Bilder\n\n![[Zeichnung.excalidraw.svg]]\n',
      'Seite.pdf': PDF,
    },
    situations: [
      {
        commands: [
          'run-ocr',
          'rerun-ocr',
          'run-ocr-selectedelements',
          'search-text',
          'navigate-to-frame',
          'fullscreen',
          'disable-binding',
          'disable-framerendering',
          'frame-settings',
          'copy-link-to-drawing',
          'copy-selection-for-agent',
          'disable-frameclipping',
          'export-image',
          'save',
          'scriptengine-store',
          'insert-link',
          'insert-cmd',
          'insert-link-to-element',
          'insert-link-to-element-group',
          'insert-link-to-element-frame',
          'insert-link-to-element-frame-clipped',
          'insert-link-to-element-area',
          'toggle-lefthanded-mode',
          'toggle-enable-context-menu',
          'insert-editable-markdown-image',
          'refresh-scene-images',
          'insert-image',
          'import-svg',
          'release-notes',
          'tray-mode',
          'insert-md',
          'universal-add-file',
          'universal-card',
          'insert-LaTeX-symbol',
          'toggle-excalidraw-view',
        ],
        source: '`getActiveViewOfType(…)` mit der View der Zeichnung, teils mit Auswahl',
        ...IN_DRAWING,
        elements: ['form0001'],
      },
      {
        commands: ['excalidraw-toggle-session-view-mode'],
        source: '`forceExcalidrawViewMode` gilt für alle Zeichnungen, bis der Befehl wieder läuft',
        ...IN_DRAWING,
        elements: ['form0001'],
        undo: ['excalidraw-toggle-session-view-mode'],
      },
      {
        // Das Plugin vergibt die ID zweimal; es gilt der zweite Befehl.
        commands: ['insert-pdf'],
        source: '`this.plugin.getLastActivePDFPageLink(t.file)`',
        ...IN_DRAWING,
        elements: ['form0001'],
        beside: 'Seite.pdf',
        exempt:
          'Lücke in Mycel: Der PDF-Ansicht fehlt `viewer.child.pdfViewer.page`, an der Excalidraw ' +
          'die zuletzt gezeigte Seite abliest.',
      },
      {
        commands: ['convert-text2MD'],
        source: '`getViewSelectedElements().filter(e=>"text"===e.type)`',
        ...IN_DRAWING,
        elements: ['text0001'],
      },
      {
        commands: [
          'duplicate-image',
          'reset-image-to-100',
          'reset-image-ar',
          'open-link-props',
          'crop-image',
          'delete-file',
        ],
        source: '`getViewSelectedElements().filter(e=>"image"===e.type)`',
        ...IN_DRAWING,
        elements: ['bild0001'],
      },
      {
        commands: ['flip-image'],
        source: '`!!i&&this.isExcalidrawFile(i.file)`, `i` die Datei des Bildes',
        ...IN_DRAWING,
        elements: ['bild0002'],
      },
      {
        commands: ['edit-selected-markdown-image'],
        source: '`"md"===i?.file?.extension.toLowerCase()`, `i` die Datei des Bildes',
        ...IN_DRAWING,
        elements: ['bild0003'],
      },
      {
        commands: ['excalidraw-embeddable-poroperties', 'excalidraw-embeddables-relative-scale'],
        source: '`getViewSelectedElements().filter(e=>"embeddable"===e.type)`',
        ...IN_EMBEDS,
        elements: ['einbett1'],
      },
      {
        commands: ['excalidraw-convert-image-from-url-to-local-file'],
        source: '`!i.embeddedFile?.isHyperLink`',
        file: 'Netzbild.excalidraw.md',
        view: 'excalidraw',
        elements: ['bild0004'],
      },
      {
        commands: ['toggle-lock'],
        source: '`t.textMode===Wh.raw`',
        file: 'Rohtext.excalidraw.md',
        view: 'excalidraw',
        elements: ['form0002'],
      },
      {
        // Speichern packt die Daten, danach zeigt der Wechsel der Ansicht die Notiz als Markdown.
        commands: ['excalidraw-unzip-file'],
        source: '`this.isExcalidrawFile(i)&&!…getActiveViewOfType(…)`',
        ...IN_DRAWING,
        elements: ['form0001'],
        before: { commands: ['save', 'toggle-excalidraw-view'], view: 'markdown' },
      },
      {
        commands: ['open-image-excalidraw-source', 'annotate-image'],
        source: '`n.getLine(a.line)` mit dem Link auf ein Bild',
        file: 'Bildnotiz.md',
        view: 'markdown',
        cursor: { line: '![[Zeichnung', ch: 5 },
      },
      {
        commands: ['convert-excalidraw'],
        source: '`getFiles().filter(e=>"excalidraw"==e.extension)`',
        file: 'Start.md',
        view: 'markdown',
      },
      {
        commands: ['convert-card-to-file'],
        source: '`a?.node?.child`, dessen `file` die Zeichnung selbst ist',
        ...IN_EMBEDS,
        elements: ['einbett2'],
        exempt:
          'Lücke in Mycel: Der eingebetteten Karte fehlen `child.file`, `child.subpath` und ' +
          '`child.lastSavedData`, an denen Excalidraw die Rückseite der Zeichnung erkennt.',
      },
      {
        commands: ['insert-active-pdfpage'],
        source: '`"pdf"!==i.getEmbeddableLeafElementById(n[0].id)?.leaf?.view?.getViewType()`',
        ...IN_EMBEDS,
        elements: ['einbett3'],
        exempt:
          'Liegt am Plugin: Es verlangt für das PDF einen eigenen Tab (`leaf`), bettet PDFs aber ' +
          'als Canvas-Karte ohne Tab ein, solange das Kern-Plugin Canvas läuft.',
      },
    ],
  },
};

/** @param {string} pluginId @returns {CommandNotes | null} */
export function commandNotes(pluginId) {
  return Object.hasOwn(COMMAND_NOTES, pluginId)
    ? /** @type {CommandNotes} */ (COMMAND_NOTES[pluginId])
    : null;
}

/**
 * Die Lage, in der der Befehl `commandId` (mit der ID des Plugins davor) läuft, oder `null` für die
 * Startnotiz.
 * @param {string} pluginId @param {string} commandId @returns {CommandSituation | null}
 */
export function commandSituation(pluginId, commandId) {
  const prefix = `${pluginId}:`;
  if (!commandId.startsWith(prefix)) return null;
  const name = commandId.slice(prefix.length);
  return commandNotes(pluginId)?.situations.find((s) => s.commands.includes(name)) ?? null;
}

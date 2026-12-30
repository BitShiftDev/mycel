// Findet deutsche Texte, die fest im Code stehen statt in `libs/i18n`. Keiner ist erlaubt.
//
// Manches sieht nur so aus: Wörter, an denen Mycel Dateien im Vault erkennt, oder Zeichentabellen.
// Vor einer solchen Anweisung steht ein Kommentar mit `check:texts Daten:` und dem Grund.
// Aufruf: node tools/check-texts.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const SCAN_ROOTS = [
  'apps/android/src',
  'apps/desktop-main/src',
  'apps/desktop-renderer/src',
  'libs',
];
/** Hilfen und erwartete Ergebnisse von Tests. */
const SKIPPED_FOLDERS = ['golden', 'testing'];
/** Hier gehören die Texte hin. */
const TEXTS_FOLDER = 'libs/i18n/';
/** Steht im Kommentar vor Anweisungen, deren deutsche Wörter Daten sind. */
const DATA_MARKER = 'check:texts Daten:';

/** Häufige Wörter, an denen ein deutscher Text ohne Umlaut zu erkennen ist. */
const WORDS = [
  // Funktionswörter; solche, die es auch im Englischen gibt („in“, „die“ allein), fehlen.
  'aber alle allen aller als am an auch auf aus bei beim bis bitte da dann das dein deine deinen',
  'deiner dem den der des diese diesem diesen dieser dieses dort durch ein eine einem einen einer',
  'eines erst es hier ihn ihr im ist jede jeden jeder jedes jetzt kann kein keine keinen',
  'mehr mit nach neu neue neuen neuer neues nicht nichts noch nur oder ohne schon sich sie sind',
  'und unter vom von vor wenn werden wie wieder wird zu zum zur zwei',
  // Beschriftungen aus einem Wort.
  'abbrechen abgleich abschnitt allgemein anhang anlegen anmelden ansicht anzeigen aufgabe aufgaben',
  'ausblenden ausschneiden auswahl bearbeiten beenden befehl befehle bild bilder blatt breite',
  'darstellung datei dateien datum dunkel eigenschaft eigenschaften einblenden einbetten einheiten',
  'einstellung einstellungen eingang entfernen ergebnis ergebnisse ersetzen erstellen fach farbe',
  'farben fehler fenster fertig formel gestern gliederung gruppe gruppen heute hell hinweis inhalt',
  'kalender karte karten klausur kopieren leer lernen lesezeichen liste minute minuten morgen name',
  'namen notiz notizen ordner papierkorb rechts links oben unten schrift schriftart seite seiten',
  'sortieren spalte spalten speichern sprache stunde stunden suche suchen symbol tabelle tage tagen',
  'teilen termin termine text tastenkombination treffer umbenennen unbenannt verbinden vergleichen',
  'verlauf verschieben verweis verweise vorlage vorlagen vorschau weiter wert werte woche wort zeile',
  'abgabe abgleiche abmelden abstand adresse aktuell alles anfang anfrage angabe angehalten angehakt',
  'angeheftet anheften anpassen ansehen ansichten akzent akzentfarbe arbeitsbereich',
  'arbeitsbereiche argumente aufbewahren aufklappen ausgehende ausgeblendetes auslagern automatik',
  'automatisch autor befehlspalette bereit bericht beschriften blasser blau dateibaum dateinamen',
  'diagramm doppelt drucken eigene eigenes eingebaut eingehende eingrenzen einpassen',
  'eingepasst einschalten einsetzen eintrag empfangen entf erneut erstellt erwartet farbgruppe',
  'farbrollen farbschema farbthemes fehlen fehlende fehlgeschlagen fehlt fett freigeben ganze gelb',
  'gesichert gescheitert herunterladen hintergrund hochgeladen hochladen installierte ja jahr jahre',
  'karteikarten keines klassisch klausuren knoten konflikt konflikte kopiert kursiv laden laut',
  'leertaste leseansicht linien linke lokaler mitschrift mittelwert monat monate nebentext nein',
  'optionen pfad pfeile quelle quelltext rahmen rechte rot schnellwechsler seitenleiste seitenvorschau',
  'sekunde sekunden sprachen stamm statistik strg sucht summe synchronisiert tagesnotizen',
  'tiefe umfeld umschalten umschalt unbekannt verkleinern verlinken verschiedene verwalten verwenden',
  'violett vollbild voriger vorheriges wechseln weitere widerrufen wiederholen zahl zeichen',
  'zentriert zoomen zugriff zuletzt beachten dienste endung festgelegt geht neuem nie rosa',
  'seitenbreite skript thema weblink',
  'dupliziert existiert',
  'aktiviert aktivierte aktualisiert beide beides deaktiviert geladen gespeichert herkunft',
  'installiert',
  'kompatibel konstruktor meldet umgebung vorabversion warf zustand',
  'zeilen zeit ziel zitat zitieren synchronisieren synchronisierung trennen wiederherstellen',
]
  .join(' ')
  .split(' ');
/** Gibt es auch als englische Wörter oder Bezeichner; allein sagen sie nichts. */
const AMBIGUOUS = new Set('am an da es links minute name symbol text'.split(' '));
const KNOWN = new Set(WORDS.filter((word) => !AMBIGUOUS.has(word)));

/**
 * Ob ein Text deutsch aussieht: an Umlauten, deutschen Anführungszeichen oder typischen Wörtern.
 * Kleingeschriebene Einzelwörter ohne Umlaut sind Bezeichner, keine Beschriftung.
 *
 * @param {string} text
 */
export function looksGerman(text) {
  if (/[äöüÄÖÜß„]/.test(text)) return true;
  const trimmed = text.trim();
  if (/^[^A-Z\s]*$/.test(trimmed)) return false;
  // Nur ganze Wörter: Pfade, Klassen und Schlüssel wie `mod-karte` zählen nicht.
  const words = trimmed.match(/(?<![\w./#-])[A-Za-z]{2,}(?![\w/#-]|\.\w)/g) ?? [];
  return words.some(
    (word) =>
      KNOWN.has(word.toLowerCase()) || /^[A-Z][a-z]{3,}(?:ung|ungen|heit|keit|ieren)$/.test(word),
  );
}

/** Eine feste Sprache in `Intl` und `toLocale…`; die Helfer aus `@mycel/i18n` ersetzen sie. */
const isFixedLocale = (/** @type {string} */ text) => /^de(?:-DE)?$/.test(text);

/** @typedef {{ line: number, text: string }} Finding */

/** @param {string} source @param {number} index */
const lineAt = (source, index) => source.slice(0, index).split('\n').length;

/** @param {string} html @param {number} [firstLine] @returns {Finding[]} */
function textsInHtml(html, firstLine = 1) {
  const source = html.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));
  // Attributwerte und Texte zwischen Tags; `>` in Bindungen trennt einen Text höchstens auf.
  return [...source.matchAll(/"([^"]*)"|(?<=>)([^<>]+)(?=<)/g)]
    .map((match) => ({
      line: firstLine - 1 + lineAt(source, match.index + match[0].search(/\S|$/)),
      text: (match[1] ?? match[2] ?? '').trim(),
    }))
    .filter(({ text }) => looksGerman(text));
}

/** @param {ts.Node} node */
function isConsoleCall(node) {
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.expression.getText() === 'console'
  );
}

/** Ein Vergleich wie `language === 'de'` legt keine Sprache fest. @param {ts.Node} node */
function isCompared(node) {
  return (
    ts.isBinaryExpression(node.parent) &&
    [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(
      node.parent.operatorToken.kind,
    )
  );
}

/** @param {ts.Node} node @param {string} source */
function isMarkedAsData(node, source) {
  if (!ts.isStatement(node)) return false;
  const comments = ts.getLeadingCommentRanges(source, node.getFullStart()) ?? [];
  return comments.some(({ pos, end }) => source.slice(pos, end).includes(DATA_MARKER));
}

/** Der Name der Eigenschaft, zu der ein Text gehört, etwa `template`. @param {ts.Node} node */
const propertyOf = (node) =>
  ts.isPropertyAssignment(node.parent) ? node.parent.name.getText() : null;

/** @param {string} source @returns {Finding[]} */
function textsInTypeScript(source) {
  const file = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest, true);
  /** @type {Finding[]} */
  const findings = [];
  /** @param {ts.Node} node */
  const visit = (node) => {
    // Meldungen für die Konsole bleiben deutsch; Typen und Importe sind keine Texte.
    if (isConsoleCall(node) || ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
    if (isMarkedAsData(node, source)) return;
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    if (ts.isTemplateExpression(node)) {
      const text = [node.head, ...node.templateSpans.map((span) => span.literal)]
        .map((part) => part.text)
        .join('…');
      if (looksGerman(text)) findings.push({ line, text });
      node.templateSpans.forEach((span) => visit(span.expression));
      return;
    }
    if (ts.isStringLiteralLike(node)) {
      const property = propertyOf(node);
      if (property === 'styles') return;
      if (property === 'template') findings.push(...textsInHtml(node.text, line));
      else if (looksGerman(node.text) || (isFixedLocale(node.text) && !isCompared(node))) {
        findings.push({ line, text: node.text });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return findings;
}

/** Feste deutsche Texte einer Datei. @param {string} file @param {string} source */
export function findTexts(file, source) {
  return file.endsWith('.html') ? textsInHtml(source) : textsInTypeScript(source);
}

/** @param {string} dir @returns {string[]} */
function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED_FOLDERS.includes(entry.name) ? [] : sourceFiles(path);
    return /\.(?:ts|html)$/.test(entry.name) && !/\.(?:spec|testing|d)\.ts$/.test(entry.name)
      ? [path]
      : [];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lines = SCAN_ROOTS.flatMap((dir) => sourceFiles(join(root, dir))).flatMap((path) => {
    const file = relative(root, path).split(sep).join('/');
    if (file.startsWith(TEXTS_FOLDER)) return [];
    return findTexts(file, readFileSync(path, 'utf8')).map(
      ({ line, text }) => `  ${file}:${line} ${text}`,
    );
  });
  if (lines.length > 0) {
    console.error(
      `${lines.length} feste deutsche Texte im Code:\n${lines.join('\n')}\n` +
        'Texte gehören nach `libs/i18n/src/de` und `en`, der Code holt sie mit `t()`. Sind es ' +
        `Daten, etwa Wörter zum Erkennen, davor kommentieren: \`// ${DATA_MARKER} <Grund>\`.`,
    );
    process.exitCode = 1;
  } else {
    console.log('Keine festen deutschen Texte im Code.');
  }
}

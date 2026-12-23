// Zählt je Datei die deutschen Texte, die noch fest im Code stehen statt in `libs/i18n`, und
// vergleicht mit `tools/texts-baseline.json`. Die Zahl darf nur sinken, neue Dateien beginnen bei
// null; so wächst der Rückstand nicht, während die Oberfläche nach und nach übersetzt wird.
// Aufruf: node tools/check-texts.mjs [--update]
//   --update senkt die gemerkten Zahlen auf den heutigen Stand, erhöht sie aber nie.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const BASELINE = join(root, 'tools/texts-baseline.json');
const SCAN_ROOTS = ['apps/desktop-main/src', 'apps/desktop-renderer/src', 'libs'];
/** Hier gehören die Texte hin. */
const TEXTS_FOLDER = 'libs/i18n/';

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
  'zeilen zeit ziel zitat zitieren synchronisieren synchronisierung trennen wiederherstellen',
]
  .join(' ')
  .split(' ');
/** Gibt es auch als englische Wörter oder Bezeichner; allein sagen sie nichts. */
const AMBIGUOUS = new Set('am an da es links name symbol text'.split(' '));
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

/** @param {string} source @returns {Finding[]} */
function textsInTypeScript(source) {
  const file = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest, true);
  /** @type {Finding[]} */
  const findings = [];
  /** @param {ts.Node} node */
  const visit = (node) => {
    // Meldungen für die Konsole bleiben deutsch; Typen und Importe sind keine Texte.
    if (isConsoleCall(node) || ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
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
      const inTemplate =
        ts.isPropertyAssignment(node.parent) && node.parent.name.getText() === 'template';
      if (inTemplate) findings.push(...textsInHtml(node.text, line));
      else if (looksGerman(node.text) || isFixedLocale(node.text)) {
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

/**
 * Vergleicht mit den gemerkten Zahlen.
 *
 * @param {Readonly<Record<string, number>>} baseline
 * @param {Readonly<Record<string, number>>} counts Nur Dateien mit mindestens einem Text.
 */
export function compareCounts(baseline, counts) {
  const files = [...new Set([...Object.keys(baseline), ...Object.keys(counts)])].sort();
  const allowed = (/** @type {string} */ file) => baseline[file] ?? 0;
  const found = (/** @type {string} */ file) => counts[file] ?? 0;
  return {
    grown: files.filter((file) => found(file) > allowed(file)),
    shrunk: files.filter((file) => found(file) < allowed(file)),
    /** Neue Zahlen für `--update`: gesenkt, wo weniger da ist, sonst wie bisher. */
    lowered: Object.fromEntries(
      files
        .map((file) => /** @type {const} */ ([file, Math.min(allowed(file), found(file))]))
        .filter(([, count]) => count > 0),
    ),
  };
}

/** @param {string} dir @returns {string[]} */
function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'testing' ? [] : sourceFiles(path);
    return /\.(?:ts|html)$/.test(entry.name) && !/\.(?:spec|testing|d)\.ts$/.test(entry.name)
      ? [path]
      : [];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  /** @type {Map<string, Finding[]>} */
  const texts = new Map();
  for (const path of SCAN_ROOTS.flatMap((dir) => sourceFiles(join(root, dir)))) {
    const file = relative(root, path).split(sep).join('/');
    if (file.startsWith(TEXTS_FOLDER)) continue;
    const findings = findTexts(file, readFileSync(path, 'utf8'));
    if (findings.length > 0) texts.set(file, findings);
  }
  const counts = Object.fromEntries([...texts].map(([file, found]) => [file, found.length]));
  /** @type {Record<string, number>} */
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
  const { grown, shrunk, lowered } = compareCounts(baseline, counts);

  if (process.argv.includes('--update')) {
    writeFileSync(BASELINE, `${JSON.stringify(lowered, null, 2)}\n`);
  } else if (shrunk.length > 0) {
    console.error(
      `Weniger feste deutsche Texte als gemerkt in:\n${shrunk.map((file) => `  ${file}`).join('\n')}\n` +
        'Gut so. Mit `npm run texts:update` den neuen Stand festhalten.',
    );
    process.exitCode = 1;
  }
  for (const file of grown) {
    const lines = (texts.get(file) ?? []).map(({ line, text }) => `  ${file}:${line} ${text}`);
    console.error(
      `${file}: ${counts[file]} feste deutsche Texte, erlaubt sind ${baseline[file] ?? 0}.\n` +
        `${lines.join('\n')}\n` +
        'Neue Texte gehören nach `libs/i18n/src/de` und `en`, der Code holt sie mit `t()`. ' +
        'Ist die Datei nur umgezogen, in tools/texts-baseline.json ihren Pfad anpassen.',
    );
    process.exitCode = 1;
  }
  if (!process.exitCode) {
    const total = Object.values(lowered).reduce((sum, count) => sum + count, 0);
    console.log(`Noch ${total} feste deutsche Texte in ${Object.keys(lowered).length} Dateien.`);
  }
}

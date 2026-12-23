import { parse, parseDocument, stringify } from 'yaml';
import { t } from '@mycel/i18n';

/** Lage der Frontmatter in einer Notiz, Form wie `FrontMatterInfo` in `obsidian.d.ts`. */
export interface FrontMatterInfo {
  /** Ob die Notiz einen geschlossenen Frontmatter-Block hat. */
  readonly exists: boolean;
  /** YAML-Text zwischen den Zäunen, ohne die `---`-Zeilen. */
  readonly frontmatter: string;
  /** Beginn des YAML-Texts. */
  readonly from: number;
  /** Ende des YAML-Texts, vor der schließenden Zaunzeile. */
  readonly to: number;
  /** Erstes Zeichen nach dem Block samt schließender Zaunzeile; ohne Block `0`. */
  readonly contentStart: number;
}

const OPENING_FENCE = /^---[ \t]*(\r?\n)/;
const CLOSING_FENCE = /^(?:---|\.\.\.)[ \t]*$/;

const NO_FRONTMATTER: FrontMatterInfo = {
  exists: false,
  frontmatter: '',
  from: 0,
  to: 0,
  contentStart: 0,
};

/**
 * Sucht den Frontmatter-Block am Anfang einer Notiz (Bauplan 7, Vault-Format).
 *
 * Anders als die Grammatik, die einen offenen Block bis zum Dateiende liest, zählt hier nur ein
 * geschlossener Block: Wer Frontmatter umschreibt, darf nicht versehentlich die ganze Notiz als
 * YAML behandeln.
 */
export function getFrontMatterInfo(content: string): FrontMatterInfo {
  const opening = OPENING_FENCE.exec(content);
  if (!opening) return NO_FRONTMATTER;
  const from = opening[0].length;
  let lineStart = from;
  while (lineStart <= content.length) {
    const newline = content.indexOf('\n', lineStart);
    const lineEnd = newline < 0 ? content.length : newline;
    const line = content.slice(lineStart, lineEnd).replace(/\r$/, '');
    if (CLOSING_FENCE.test(line)) {
      // Leerer Block `---\n---`: YAML-Text beginnt und endet an derselben Stelle.
      const to = Math.max(from, lineStart - (content[lineStart - 2] === '\r' ? 2 : 1));
      return {
        exists: true,
        frontmatter: content.slice(from, to),
        from,
        to,
        contentStart: newline < 0 ? content.length : newline + 1,
      };
    }
    if (newline < 0) break;
    lineStart = newline + 1;
  }
  return NO_FRONTMATTER;
}

/** Liest YAML wie `parseYaml` der Plugin-API; leerer Text ergibt `null`. Wirft bei Syntaxfehlern. */
export function parseYaml(yaml: string): unknown {
  return parse(yaml) as unknown;
}

/**
 * Schreibt YAML wie `stringifyYaml` der Plugin-API: Listen als Blöcke, keine Zeilenumbrüche in
 * langen Werten, damit Frontmatter nach dem Umschreiben noch wie von Hand geschrieben aussieht.
 */
export function stringifyYaml(value: unknown): string {
  return stringify(value, { lineWidth: 0 });
}

/**
 * Setzt einen Wert an einer Stelle in YAML, oder entfernt ihn mit `undefined`, und lässt alles
 * andere samt Kommentaren stehen; etwa für die Sortierung in einer `.base`-Datei.
 * @throws bei Syntaxfehlern, damit eine unlesbare Datei nicht überschrieben wird
 */
export function updateYamlValue(
  yaml: string,
  path: readonly (string | number)[],
  value: unknown,
): string {
  const document = parseDocument(yaml);
  const [error] = document.errors;
  if (error) throw error;
  if (value === undefined) document.deleteIn(path);
  else document.setIn(path, document.createNode(value));
  return document.toString({ lineWidth: 0 });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Liest die Frontmatter einer Notiz als Objekt, lässt `fn` es verändern und schreibt sie zurück
 * (Grundlage von `FileManager.processFrontMatter`, Bauplan 6.2, Stufe 1). Der Text nach dem
 * Block bleibt unverändert, ebenso die Zeilenenden der Notiz.
 *
 * Ohne Frontmatter beginnt `fn` mit einem leeren Objekt; bleibt es leer, ändert sich nichts.
 * Wirft, wenn die vorhandene Frontmatter kein gültiges YAML ist oder keine Zuordnung enthält.
 */
export function updateFrontMatter(
  content: string,
  fn: (frontmatter: Record<string, unknown>) => void,
): string {
  const info = getFrontMatterInfo(content);
  const parsed = info.exists ? parseYaml(info.frontmatter) : null;
  if (parsed !== null && parsed !== undefined && !isPlainObject(parsed)) {
    throw new Error(t('properties.frontmatterInvalid'));
  }
  const frontmatter: Record<string, unknown> = parsed ?? {};
  fn(frontmatter);

  if (!info.exists && Object.keys(frontmatter).length === 0) return content;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  // Leere Werte als `name:` wie von Hand geschrieben, nicht als `name: null`.
  const yaml =
    Object.keys(frontmatter).length === 0
      ? ''
      : stringify(frontmatter, { lineWidth: 0, nullStr: '' });
  const block = `---${eol}${yaml.replace(/\n/g, eol)}---${eol}`;
  return block + content.slice(info.contentStart);
}

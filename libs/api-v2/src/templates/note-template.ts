import { getFrontMatterInfo, parseYaml } from '@mycel/markdown';
import type { MarkdownView } from '../editor/markdown-view';

/** Eine Vorlage mit eingesetzten Variablen, getrennt in Eigenschaften und Text. */
export interface PreparedTemplate {
  /** Eigenschaften aus der Frontmatter der Vorlage; `null` ohne (gültige) Frontmatter. */
  readonly properties: Record<string, unknown> | null;
  /** Text nach der Frontmatter. */
  readonly body: string;
}

/** Ein Platzhalter in doppelten geschweiften Klammern, für den Ersatz in Anführung. */
const PLACEHOLDER = /\{\{[^{}]*\}\}/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseProperties(yaml: string): Record<string, unknown> | null {
  try {
    const parsed = parseYaml(yaml);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Setzt Variablen in allen Texten eines geparsten YAML-Werts ein. */
function expandValues(value: unknown, expand: (text: string) => string): unknown {
  if (typeof value === 'string') return expand(value);
  if (Array.isArray(value)) return value.map((item) => expandValues(item, expand));
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expandValues(v, expand)]));
  }
  return value;
}

/**
 * Teilt eine Vorlage in Eigenschaften und Text und setzt mit `expand` die Variablen ein
 * (Bauplan 5, P4: Vorlagen).
 *
 * Die Frontmatter wird zuerst als Text ersetzt und dann gelesen, damit ungequotete Variablen wie
 * `datum: {{date}}` zu Werten werden statt zu YAML-Zuordnungen. Ergibt das kein gültiges YAML,
 * etwa weil ein Titel einen Doppelpunkt enthält, kommt jede Variable als YAML-String in Anführung
 * hinein; hilft auch das nicht, wird erst gelesen und dann je Wert ersetzt.
 */
export function prepareTemplate(text: string, expand: (text: string) => string): PreparedTemplate {
  const info = getFrontMatterInfo(text);
  const body = expand(text.slice(info.contentStart));
  if (!info.exists) return { properties: null, body };
  const yaml = info.frontmatter;
  const properties =
    parseProperties(expand(yaml)) ??
    parseProperties(yaml.replace(PLACEHOLDER, (match) => JSON.stringify(expand(match)))) ??
    (expandValues(parseProperties(yaml), expand) as Record<string, unknown> | null);
  return { properties, body };
}

/**
 * Führt Eigenschaften einer Vorlage mit denen der Notiz zusammen: Fehlende kommen dazu, Listen
 * werden vereinigt, vorhandene Einzelwerte der Notiz bleiben stehen.
 */
export function mergeTemplateProperties(
  target: Record<string, unknown>,
  properties: Readonly<Record<string, unknown>>,
): void {
  for (const [key, value] of Object.entries(properties)) {
    const current = target[key];
    if (current === undefined || current === null || current === '') {
      target[key] = value;
    } else if (Array.isArray(current) || Array.isArray(value)) {
      const merged = [...(Array.isArray(current) ? current : [current])];
      for (const item of Array.isArray(value) ? value : [value]) {
        if (!merged.some((existing) => JSON.stringify(existing) === JSON.stringify(item))) {
          merged.push(item);
        }
      }
      target[key] = merged;
    }
  }
}

/**
 * Fügt eine vorbereitete Vorlage in den Editor ein: Eigenschaften in die Frontmatter der Notiz,
 * den Text an die Auswahl. Beides ist eine Editor-Änderung, also mit Rückgängig und dem üblichen
 * Speichern. Liefert `false`, wenn die View keine Datei hat oder in der Leseansicht steht.
 */
export function insertTemplate(view: MarkdownView, template: PreparedTemplate): boolean {
  if (!view.file || view.getMode() !== 'source') return false;
  const { properties } = template;
  if (properties && Object.keys(properties).length > 0) {
    view.applyFrontmatter((frontmatter) => mergeTemplateProperties(frontmatter, properties));
  }
  const editor = view.editorView;
  editor.dispatch(editor.state.replaceSelection(template.body), {
    scrollIntoView: true,
    userEvent: 'input.paste',
  });
  editor.focus();
  return true;
}

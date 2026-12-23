import { t } from '@mycel/i18n';

/** Ein Ausschnitt der CSSOM-Regeln, so viel wie die Suche nach Rollen braucht (und testbar ohne DOM). */
export interface RuleLike {
  readonly selectorText?: string;
  readonly style?: ArrayLike<string>;
  readonly cssRules?: ArrayLike<RuleLike>;
}

/** `CSSStyleSheet` passt hierher; die Regeln gelten als `object`, weil `CSSRule` keine Felder von `RuleLike` teilt. */
export interface SheetLike {
  readonly cssRules: ArrayLike<object>;
}

export interface ColorRoleGroup {
  readonly id: string;
  readonly title: string;
  readonly roles: readonly string[];
}

/** Rollen stehen an `body`, `html` oder `:root`; Regeln an einzelnen Bauteilen zählen nicht. */
const ROLE_SCOPE = /(^|[\s,])(body|html|:root)(?![\w-])/;

function collect(rules: ArrayLike<object>, names: Set<string>): void {
  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index] as RuleLike | undefined;
    if (!rule) continue;
    if (rule.cssRules) collect(rule.cssRules, names);
    if (rule.selectorText === undefined || !rule.style) continue;
    if (!ROLE_SCOPE.test(rule.selectorText)) continue;
    for (let at = 0; at < rule.style.length; at += 1) {
      const name = rule.style[at];
      if (name?.startsWith('--')) names.add(name);
    }
  }
}

/**
 * Namen aller Eigenschaften `--…`, die die Stylesheets an `body` setzen: die Rollen der App, die
 * Basispalette, Rollen von Themes und Snippets. Stylesheets, die der Browser nicht preisgibt
 * (fremde Herkunft), fehlen still.
 */
export function roleNamesFromSheets(
  sheets: Iterable<SheetLike | (() => ArrayLike<object>)>,
): string[] {
  const names = new Set<string>();
  for (const sheet of sheets) {
    try {
      collect(typeof sheet === 'function' ? sheet() : sheet.cssRules, names);
    } catch {
      // Zugriff verweigert: Stylesheet überspringen.
    }
  }
  return [...names];
}

const GROUPS: readonly { id: string; title: string; prefixes: readonly string[] }[] = [
  { id: 'background', title: t('colorRoles.surfaces'), prefixes: ['--background-'] },
  { id: 'text', title: t('colorRoles.text'), prefixes: ['--text-'] },
  { id: 'interactive', title: t('colorRoles.controls'), prefixes: ['--interactive-'] },
  {
    id: 'editor',
    title: t('colorRoles.editorAndCode'),
    prefixes: ['--code-', '--tag-', '--callout-', '--link-'],
  },
  {
    id: 'views',
    title: t('colorRoles.views'),
    prefixes: ['--graph-', '--canvas-', '--pdf-', '--scrollbar-', '--bases-'],
  },
  { id: 'mycel', title: t('colorRoles.own'), prefixes: ['--mycel-'] },
  { id: 'palette', title: t('colorRoles.palette'), prefixes: ['--color-'] },
];

/**
 * Sortiert Rollen nach Gruppen für die Vorschauseite; Namen ohne Gruppe landen unter „Weitere“.
 * Leere Gruppen fehlen, die Reihenfolge innerhalb einer Gruppe bleibt wie im Stylesheet.
 */
export function groupColorRoles(names: readonly string[]): ColorRoleGroup[] {
  const groups = new Map<string, string[]>();
  const other: string[] = [];
  for (const name of names) {
    const group = GROUPS.find((candidate) => candidate.prefixes.some((p) => name.startsWith(p)));
    if (!group) {
      other.push(name);
      continue;
    }
    const roles = groups.get(group.id) ?? [];
    roles.push(name);
    groups.set(group.id, roles);
  }
  const result: ColorRoleGroup[] = GROUPS.flatMap((group) => {
    const roles = groups.get(group.id);
    return roles ? [{ id: group.id, title: group.title, roles }] : [];
  });
  if (other.length > 0) result.push({ id: 'other', title: t('colorRoles.other'), roles: other });
  return result;
}

/** Ob ein berechneter Wert eine Farbe ist; Zahlen, Längen und RGB-Tripel fallen heraus. */
export function isColorValue(value: string, supports: (value: string) => boolean): boolean {
  return value.length > 0 && supports(value);
}

// Liest die Plugin-API aus `obsidian.d.ts` (MIT), der Spezifikation für Mycel (CONTRIBUTING.md).
// Grundlage für die Korpus-Analyse (Bauplan 10, Schritt 1): Welche Namen gehören zur offiziellen
// API, welche Eigenschaften hat welcher Typ, und welche globalen Helfer gibt es (Bauplan 6.3)?
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

/**
 * Konstruktor-Interfaces aus `declare global`, deren Erweiterungen Plugins über einen festen,
 * nie minifizierten Bezeichner aufrufen, etwa `Object.isEmpty`.
 */
const STATIC_RECEIVERS = {
  ObjectConstructor: 'Object',
  ArrayConstructor: 'Array',
  StringConstructor: 'String',
  NumberConstructor: 'Number',
  Math: 'Math',
};

/**
 * Eigenschaftsnamen, die in Plugins meist zu CodeMirror (`view.state`, `keymap.of`,
 * `selection.main`) oder React (`ref.current`) gehören und deshalb nicht als Hinweis auf einen
 * API-Typ taugen.
 */
const AMBIGUOUS_RECEIVERS = new Set(['view', 'keymap', 'state', 'config', 'selection', 'current']);

/**
 * @typedef {object} ApiIndex
 * @property {Map<string, 'class' | 'function' | 'const' | 'enum'>} exports
 *   Laufzeitwerte, die `require('obsidian')` liefern muss; reine Typen fehlen.
 * @property {Map<string, Set<string>>} members Eigene Eigenschaften je Klasse oder Interface.
 * @property {Map<string, string[]>} heritage Direkte Basistypen je Klasse oder Interface.
 * @property {Map<string, string>} propertyTypes Eigenschaftsname → Typ, wo eindeutig
 *   (`vault` → `Vault`); erlaubt, `app.vault.read` als `Vault.read` zu erkennen.
 * @property {Set<string>} globalFunctions Globale Funktionen und Variablen wie `createDiv`.
 * @property {Map<string, Set<string>>} globalMembers Erweiterungen von Browser-Objekten
 *   (`addClass` → `Element`), ohne die statischen aus {@link STATIC_RECEIVERS}.
 * @property {Map<string, Set<string>>} staticMembers `Object` → `isEmpty`, …
 * @property {Set<string>} nativeNames Eigenschaftsnamen, die es in Browser und ES schon gibt; bei
 *   minifiziertem Code ist dort nicht erkennbar, ob die Erweiterung gemeint ist.
 */

/** @param {ts.Node} node */
function nameOf(node) {
  const name = /** @type {{ name?: ts.Node }} */ (node).name;
  if (!name) return undefined;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  return undefined;
}

/** @param {ts.Node} node */
function isExported(node) {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
  );
}

/** @param {ts.ClassDeclaration | ts.InterfaceDeclaration} node */
function heritageOf(node) {
  return (node.heritageClauses ?? []).flatMap((clause) =>
    clause.types.map((t) => t.expression.getText()),
  );
}

/**
 * Eigenschaften und Methoden eines Typs. `type` gibt es nur bei Eigenschaften; bei Methoden wäre
 * es der Rückgabetyp und würde `propertyTypes` verfälschen.
 * @param {ts.ClassDeclaration | ts.InterfaceDeclaration} node
 */
function membersOf(node) {
  /** @type {{ name: string, type?: ts.TypeNode }[]} */
  const result = [];
  for (const member of node.members) {
    if (ts.isConstructorDeclaration(member)) continue;
    const name = nameOf(member);
    if (!name) continue;
    const isProperty = ts.isPropertySignature(member) || ts.isPropertyDeclaration(member);
    result.push({ name, type: isProperty ? member.type : undefined });
  }
  return result;
}

/**
 * Namen der Interfaces und ihrer Eigenschaften aus den Standardbibliotheken von TypeScript (ES und
 * DOM), so wie Chromium sie ohnehin mitbringt.
 */
function nativeLibrary() {
  const libDir = path.dirname(ts.getDefaultLibFilePath({}));
  /** @type {Set<string>} */
  const interfaces = new Set();
  /** @type {Set<string>} */
  const names = new Set();
  /** @param {ts.Node} node */
  const visit = (node) => {
    if (ts.isInterfaceDeclaration(node) || ts.isClassDeclaration(node)) {
      if (node.name) interfaces.add(node.name.text);
      for (const { name } of membersOf(node)) names.add(name);
    }
    ts.forEachChild(node, visit);
  };
  for (const name of readdirSync(libDir)) {
    if (!/^lib\.(es\d{4}|es5|dom)[\w.]*\.d\.ts$/.test(name)) continue;
    const text = readFileSync(path.join(libDir, name), 'utf8');
    visit(ts.createSourceFile(name, text, ts.ScriptTarget.Latest, false));
  }
  return { interfaces, names };
}

/**
 * @param {string} source Inhalt von `obsidian.d.ts`
 * @param {{ native?: { interfaces: Set<string>, names: Set<string> } }} [options] Für Tests;
 *   sonst aus den Standardbibliotheken von TypeScript.
 * @returns {ApiIndex}
 */
export function buildApiIndex(source, options = {}) {
  const file = ts.createSourceFile('obsidian.d.ts', source, ts.ScriptTarget.Latest, true);
  const native = options.native ?? nativeLibrary();

  /** @type {ApiIndex} */
  const index = {
    exports: new Map(),
    members: new Map(),
    heritage: new Map(),
    propertyTypes: new Map(),
    globalFunctions: new Set(),
    globalMembers: new Map(),
    staticMembers: new Map(),
    nativeNames: native.names,
  };
  /** @type {Map<string, Set<string>>} */
  const propertyTypeCandidates = new Map();

  /** @param {ts.ClassDeclaration | ts.InterfaceDeclaration} node @param {string} name */
  const addType = (node, name) => {
    const members = index.members.get(name) ?? new Set();
    for (const member of membersOf(node)) {
      members.add(member.name);
      if (member.type && ts.isTypeReferenceNode(member.type) && !member.type.typeArguments) {
        const candidates = propertyTypeCandidates.get(member.name) ?? new Set();
        candidates.add(member.type.typeName.getText());
        propertyTypeCandidates.set(member.name, candidates);
      }
    }
    index.members.set(name, members);
    index.heritage.set(name, [...(index.heritage.get(name) ?? []), ...heritageOf(node)]);
  };

  /** @param {ts.Statement} statement */
  const visitGlobal = (statement) => {
    if (ts.isInterfaceDeclaration(statement)) {
      const owner = statement.name.text;
      // Optionsobjekte wie `DomElementInfo` sind keine Erweiterung eines Browser-Objekts.
      if (!native.interfaces.has(owner)) return;
      const receiver = STATIC_RECEIVERS[/** @type {keyof typeof STATIC_RECEIVERS} */ (owner)];
      const target = receiver ? index.staticMembers : index.globalMembers;
      for (const { name } of membersOf(statement)) {
        if (receiver) {
          const set = target.get(receiver) ?? new Set();
          target.set(receiver, set.add(name));
        } else {
          const set = target.get(name) ?? new Set();
          target.set(name, set.add(owner));
        }
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      index.globalFunctions.add(statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) index.globalFunctions.add(declaration.name.text);
      }
    }
  };

  for (const statement of file.statements) {
    if (ts.isModuleDeclaration(statement) && statement.name.getText() === 'global') {
      const body = statement.body;
      if (body && ts.isModuleBlock(body)) body.statements.forEach(visitGlobal);
      continue;
    }
    if (ts.isClassDeclaration(statement) && statement.name) {
      addType(statement, statement.name.text);
      if (isExported(statement)) index.exports.set(statement.name.text, 'class');
    } else if (ts.isInterfaceDeclaration(statement)) {
      addType(statement, statement.name.text);
    } else if (isExported(statement) && ts.isFunctionDeclaration(statement) && statement.name) {
      index.exports.set(statement.name.text, 'function');
    } else if (isExported(statement) && ts.isEnumDeclaration(statement)) {
      index.exports.set(statement.name.text, 'enum');
    } else if (isExported(statement) && ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) index.exports.set(declaration.name.text, 'const');
      }
    }
  }

  // Nur eindeutige Zuordnungen auf bekannte Typen. Namen, die es auch nativ gibt (`value`,
  // `data`, `selection`) oder die CodeMirror nutzt, sagen im minifizierten Code nichts über den
  // Typ des Empfängers; ohne diesen Filter füllen sie die Interna mit Rauschen.
  for (const [property, types] of propertyTypeCandidates) {
    const [type] = types;
    if (types.size !== 1 || !type || !index.members.has(type)) continue;
    if (index.nativeNames.has(property) || AMBIGUOUS_RECEIVERS.has(property)) continue;
    index.propertyTypes.set(property, type);
  }
  return index;
}

/**
 * Alle Eigenschaften eines Typs einschließlich geerbter.
 * @param {ApiIndex} index @param {string} type
 * @returns {Set<string>}
 */
export function allMembers(index, type, seen = new Set()) {
  if (seen.has(type)) return new Set();
  seen.add(type);
  const result = new Set(index.members.get(type) ?? []);
  for (const base of index.heritage.get(type) ?? []) {
    for (const name of allMembers(index, base, seen)) result.add(name);
  }
  return result;
}

/**
 * Typen, die direkt oder indirekt von `type` erben, etwa `FileSystemAdapter` für `DataAdapter`.
 * @param {ApiIndex} index @param {string} type
 */
export function subtypesOf(index, type) {
  /** @type {Set<string>} */
  const result = new Set();
  let added = true;
  while (added) {
    added = false;
    for (const [name, bases] of index.heritage) {
      if (result.has(name)) continue;
      if (bases.some((base) => base === type || result.has(base))) {
        result.add(name);
        added = true;
      }
    }
  }
  return result;
}

/** Index aus dem installierten Paket `obsidian`. */
export function loadInstalledApiIndex() {
  const require = createRequire(import.meta.url);
  const dtsPath = require.resolve('obsidian/obsidian.d.ts');
  const version = JSON.parse(
    readFileSync(require.resolve('obsidian/package.json'), 'utf8'),
  ).version;
  return { index: buildApiIndex(readFileSync(dtsPath, 'utf8')), version };
}

/**
 * Ersatz für das globale `CodeMirror` aus CodeMirror 5 (Bauplan 6.2, Stufe 3). Obsidian hatte den
 * alten Editor lange im Gepäck, und Plugins wie Dataview, Datacore, Meta Bind, Admonition und Code
 * Styler melden dort in `onload()` Syntax-Modi an (`CodeMirror.defineMode`). Ohne das Objekt
 * scheitern sie ganz.
 *
 * Mycel nutzt nur CodeMirror 6. Der Ersatz nimmt Modi und MIME-Typen an und gibt sie über
 * `getMode` wieder heraus, damit Plugins sie untereinander nutzen können; der Editor selbst zeichnet
 * mit ihnen nichts. `StringStream` folgt der dokumentierten Schnittstelle der Modi von CodeMirror 5.
 */

/** Ein Modus nach der Schnittstelle von CodeMirror 5: liest Token aus einem {@link StringStream}. */
export interface LegacyMode<State = unknown> {
  name?: string;
  token(stream: StringStream, state: State): string | null;
  startState?(...args: unknown[]): State;
  [key: string]: unknown;
}

export type LegacyModeFactory = (config: unknown, modeConfig: unknown) => LegacyMode;

/** Eintrag in `CodeMirror.modeInfo`. */
export interface LegacyModeInfo {
  name: string;
  mime: string;
  mode: string;
  ext?: string[];
  alias?: string[];
}

type Matcher = string | RegExp | ((ch: string) => boolean);

function matches(ch: string, match: Matcher): boolean {
  if (typeof match === 'string') return ch === match;
  if (match instanceof RegExp) return match.test(ch);
  return match(ch);
}

/** Lesekopf über eine Zeile, wie ihn Modi von CodeMirror 5 erwarten. */
export class StringStream {
  pos = 0;
  start = 0;
  lineStart = 0;

  constructor(
    public string: string,
    public tabSize = 4,
  ) {}

  eol(): boolean {
    return this.pos >= this.string.length;
  }

  sol(): boolean {
    return this.pos === this.lineStart;
  }

  peek(): string | undefined {
    return this.string.charAt(this.pos) || undefined;
  }

  next(): string | undefined {
    if (this.pos < this.string.length) return this.string.charAt(this.pos++);
    return undefined;
  }

  eat(match: Matcher): string | undefined {
    const ch = this.string.charAt(this.pos);
    if (ch !== '' && matches(ch, match)) {
      this.pos++;
      return ch;
    }
    return undefined;
  }

  eatWhile(match: Matcher): boolean {
    const start = this.pos;
    while (this.eat(match) !== undefined) {
      // weiter
    }
    return this.pos > start;
  }

  eatSpace(): boolean {
    return this.eatWhile(/[\s ]/);
  }

  skipToEnd(): void {
    this.pos = this.string.length;
  }

  skipTo(ch: string): boolean {
    const found = this.string.indexOf(ch, this.pos);
    if (found < 0) return false;
    this.pos = found;
    return true;
  }

  backUp(n: number): void {
    this.pos -= n;
  }

  column(): number {
    return this.start - this.lineStart;
  }

  indentation(): number {
    return /^\s*/.exec(this.string)?.[0].length ?? 0;
  }

  match(
    pattern: string | RegExp,
    consume = true,
    caseInsensitive = false,
  ): boolean | RegExpMatchArray | null {
    if (typeof pattern === 'string') {
      const fold = (text: string) => (caseInsensitive ? text.toLowerCase() : text);
      const part = this.string.substr(this.pos, pattern.length);
      if (fold(part) !== fold(pattern)) return null;
      if (consume) this.pos += pattern.length;
      return true;
    }
    const found = this.string.slice(this.pos).match(pattern);
    if (!found || (found.index ?? 0) > 0) return null;
    if (consume) this.pos += found[0].length;
    return found;
  }

  current(): string {
    return this.string.slice(this.start, this.pos);
  }
}

/** Ein Modus, der jede Zeile ohne Stil überspringt; Antwort von `getMode` für Unbekanntes. */
const NULL_MODE: LegacyMode = {
  name: 'null',
  token(stream) {
    stream.skipToEnd();
    return null;
  },
};

/** Häufige Sprachen; reicht Plugins, die Namen, Endungen oder MIME-Typen nachschlagen. */
const MODE_INFO: LegacyModeInfo[] = [
  { name: 'Plain Text', mime: 'text/plain', mode: 'null', ext: ['txt', 'text'] },
  { name: 'Markdown', mime: 'text/x-markdown', mode: 'markdown', ext: ['md', 'markdown'] },
  {
    name: 'JavaScript',
    mime: 'text/javascript',
    mode: 'javascript',
    ext: ['js', 'mjs', 'cjs'],
    alias: ['ecmascript', 'node'],
  },
  {
    name: 'TypeScript',
    mime: 'application/typescript',
    mode: 'javascript',
    ext: ['ts'],
    alias: ['ts'],
  },
  { name: 'JSON', mime: 'application/json', mode: 'javascript', ext: ['json'] },
  { name: 'JSX', mime: 'text/jsx', mode: 'jsx', ext: ['jsx'] },
  { name: 'TSX', mime: 'text/typescript-jsx', mode: 'jsx', ext: ['tsx'] },
  { name: 'HTML', mime: 'text/html', mode: 'htmlmixed', ext: ['html', 'htm'], alias: ['xhtml'] },
  { name: 'XML', mime: 'application/xml', mode: 'xml', ext: ['xml', 'svg'] },
  { name: 'CSS', mime: 'text/css', mode: 'css', ext: ['css'] },
  { name: 'SCSS', mime: 'text/x-scss', mode: 'css', ext: ['scss'] },
  { name: 'Python', mime: 'text/x-python', mode: 'python', ext: ['py', 'pyw'], alias: ['py'] },
  {
    name: 'Shell',
    mime: 'text/x-sh',
    mode: 'shell',
    ext: ['sh', 'bash', 'zsh'],
    alias: ['bash', 'sh', 'zsh'],
  },
  { name: 'PowerShell', mime: 'application/x-powershell', mode: 'powershell', ext: ['ps1'] },
  { name: 'SQL', mime: 'text/x-sql', mode: 'sql', ext: ['sql'] },
  { name: 'YAML', mime: 'text/x-yaml', mode: 'yaml', ext: ['yaml', 'yml'], alias: ['yml'] },
  { name: 'TOML', mime: 'text/x-toml', mode: 'toml', ext: ['toml'] },
  { name: 'C', mime: 'text/x-csrc', mode: 'clike', ext: ['c', 'h'] },
  { name: 'C++', mime: 'text/x-c++src', mode: 'clike', ext: ['cpp', 'cc', 'hpp'], alias: ['cpp'] },
  { name: 'C#', mime: 'text/x-csharp', mode: 'clike', ext: ['cs'], alias: ['csharp', 'cs'] },
  { name: 'Java', mime: 'text/x-java', mode: 'clike', ext: ['java'] },
  { name: 'Kotlin', mime: 'text/x-kotlin', mode: 'clike', ext: ['kt', 'kts'] },
  { name: 'Go', mime: 'text/x-go', mode: 'go', ext: ['go'], alias: ['golang'] },
  { name: 'Rust', mime: 'text/x-rustsrc', mode: 'rust', ext: ['rs'], alias: ['rs'] },
  { name: 'Ruby', mime: 'text/x-ruby', mode: 'ruby', ext: ['rb'], alias: ['rb'] },
  { name: 'PHP', mime: 'application/x-httpd-php', mode: 'php', ext: ['php'] },
  { name: 'Swift', mime: 'text/x-swift', mode: 'swift', ext: ['swift'] },
  { name: 'Lua', mime: 'text/x-lua', mode: 'lua', ext: ['lua'] },
  { name: 'R', mime: 'text/x-rsrc', mode: 'r', ext: ['r', 'R'] },
  { name: 'Diff', mime: 'text/x-diff', mode: 'diff', ext: ['diff', 'patch'] },
  { name: 'LaTeX', mime: 'text/x-latex', mode: 'stex', ext: ['tex'], alias: ['tex', 'latex'] },
];

/** Das Objekt hinter `window.CodeMirror`. */
export interface LegacyCodeMirror {
  modes: Record<string, LegacyModeFactory>;
  mimeModes: Record<string, unknown>;
  modeInfo: LegacyModeInfo[];
  defaults: Record<string, unknown>;
  StringStream: typeof StringStream;
  /** Helfer je Art und Sprache, wie `registerHelper` sie ablegt (`helpers['hint']['sql']`). */
  helpers: Record<string, Record<string, unknown>>;
  registerHelper(type: string, name: string, value: unknown): void;
  registerGlobalHelper(type: string, name: string, predicate: unknown, value: unknown): void;
  defineExtension(name: string, value: unknown): void;
  defineDocExtension(name: string, value: unknown): void;
  defineOption(name: string, value: unknown, onChange?: unknown): void;
  defineInitHook(hook: unknown): void;
  defineMode(name: string, factory: LegacyModeFactory, ...dependencies: string[]): void;
  defineMIME(mime: string, spec: unknown): void;
  getMode(config: unknown, spec: unknown): LegacyMode;
  startState<State>(mode: LegacyMode<State>, ...args: unknown[]): State | true;
  copyState<State>(mode: LegacyMode<State>, state: State): State;
  findModeByName(name: string): LegacyModeInfo | undefined;
  findModeByMIME(mime: string): LegacyModeInfo | undefined;
  findModeByExtension(ext: string): LegacyModeInfo | undefined;
}

export function createLegacyCodeMirror(): LegacyCodeMirror {
  const modes: Record<string, LegacyModeFactory> = {};
  const mimeModes: Record<string, unknown> = {};

  const resolveSpec = (spec: unknown): { name: string; config: Record<string, unknown> } => {
    let current = spec;
    // MIME-Typen können auf weitere MIME-Typen zeigen; die Tiefe begrenzt Kreise.
    for (
      let depth = 0;
      depth < 10 && typeof current === 'string' && current in mimeModes;
      depth++
    ) {
      current = mimeModes[current];
    }
    if (typeof current === 'string') return { name: current, config: {} };
    if (current && typeof current === 'object' && 'name' in current) {
      const config = current as Record<string, unknown>;
      return { name: String(config['name']), config };
    }
    return { name: 'null', config: {} };
  };

  const codeMirror: LegacyCodeMirror = {
    modes,
    mimeModes,
    modeInfo: MODE_INFO.map((info) => ({ ...info })),
    defaults: {},
    StringStream,
    helpers: {},
    // Wie in CodeMirror 5 hängen die Helfer auch direkt an der Art (`CodeMirror.hint.sql`).
    registerHelper(type, name, value) {
      const byName = (codeMirror.helpers[type] ??= {});
      byName[name] = value;
      const target = codeMirror as unknown as Record<string, Record<string, unknown> | undefined>;
      (target[type] ??= {})[name] = value;
    },
    registerGlobalHelper(type, name, _predicate, value) {
      codeMirror.registerHelper(type, name, value);
    },
    // Erweiterungen, Optionen und Haken gelten für Editoren von CodeMirror 5; die gibt es nicht.
    defineExtension() {},
    defineDocExtension() {},
    defineOption(name, value) {
      codeMirror.defaults[name] = value;
    },
    defineInitHook() {},
    defineMode(name, factory) {
      modes[name] = factory;
    },
    defineMIME(mime, spec) {
      mimeModes[mime] = spec;
    },
    getMode(config, spec) {
      const { name, config: modeConfig } = resolveSpec(spec);
      const factory = modes[name];
      if (!factory) return NULL_MODE;
      const mode = factory(config, modeConfig);
      mode.name ??= name;
      return mode;
    },
    startState(mode, ...args) {
      return mode.startState ? mode.startState(...args) : true;
    },
    copyState<State>(mode: LegacyMode<State>, state: State): State {
      const copy = mode['copyState'];
      if (typeof copy === 'function') return (copy as (state: State) => State)(state);
      if (typeof state !== 'object' || state === null) return state;
      return { ...(state as object) } as State;
    },
    findModeByName(name) {
      const wanted = name.toLowerCase();
      return codeMirror.modeInfo.find(
        (info) =>
          info.name.toLowerCase() === wanted ||
          info.alias?.some((alias) => alias.toLowerCase() === wanted),
      );
    },
    findModeByMIME(mime) {
      const wanted = mime.toLowerCase();
      return codeMirror.modeInfo.find((info) => info.mime === wanted);
    },
    findModeByExtension(ext) {
      const wanted = ext.toLowerCase();
      return codeMirror.modeInfo.find((info) => info.ext?.some((e) => e.toLowerCase() === wanted));
    },
  };
  codeMirror.defineMode('null', () => NULL_MODE);
  return codeMirror;
}

/**
 * Der Adapter, über den Obsidians Vim-Modus die Befehle von CodeMirror 5 anbietet. Plugins tragen
 * dort eigene ein (Linter: `commands.save`, Outliner: `Vim.defineAction`).
 */
export interface LegacyCodeMirrorAdapter {
  commands: Record<string, unknown>;
  Vim: LegacyVim;
}

/**
 * Anmeldungen am Vim-Modus. Mycel hat keinen; die Aufrufe werden angenommen und tun nichts, damit
 * Plugins mit Vim-Zusätzen trotzdem laden.
 */
export interface LegacyVim {
  defineAction(...args: unknown[]): void;
  defineEx(...args: unknown[]): void;
  defineMotion(...args: unknown[]): void;
  defineOperator(...args: unknown[]): void;
  mapCommand(...args: unknown[]): void;
  map(...args: unknown[]): void;
  noremap(...args: unknown[]): void;
  unmap(...args: unknown[]): void;
  enterInsertMode(...args: unknown[]): void;
  exitInsertMode(...args: unknown[]): void;
  /** Kein Tastendruck wird verbraucht. */
  handleKey(...args: unknown[]): boolean;
}

function createLegacyVim(): LegacyVim {
  return {
    defineAction() {},
    defineEx() {},
    defineMotion() {},
    defineOperator() {},
    mapCommand() {},
    map() {},
    noremap() {},
    unmap() {},
    enterInsertMode() {},
    exitInsertMode() {},
    handleKey: () => false,
  };
}

type LegacyGlobals = Window & {
  CodeMirror?: LegacyCodeMirror;
  CodeMirrorAdapter?: LegacyCodeMirrorAdapter;
};

/** Legt `window.CodeMirror` und `window.CodeMirrorAdapter` an, falls sie noch fehlen. */
export function installLegacyCodeMirror(win: Window): void {
  const target = win as LegacyGlobals;
  const define = (name: keyof LegacyGlobals, value: unknown) => {
    if (target[name]) return;
    Object.defineProperty(target, name, { value, configurable: true, writable: true });
  };
  define('CodeMirror', createLegacyCodeMirror());
  define('CodeMirrorAdapter', {
    commands: {},
    Vim: createLegacyVim(),
  } satisfies LegacyCodeMirrorAdapter);
}

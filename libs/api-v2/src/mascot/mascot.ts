/**
 * Myko, das Maskottchen (`docs/maskottchen/README.md`), als Bild für leere Zustände, Hinweise und
 * Fehler. Die SVGs erzeugt `tools/mascot/draw.py` nach `build/mascot/`; `angular.json` kopiert
 * sie als Dateien nach `mascot/` neben die Seite. Ins Startbundle kommt nur dieser Baustein, keine
 * Zeichnung.
 *
 * Myko ist Schmuck: Was er zeigt, sagt der Text daneben schon. Das Bild hat deshalb immer
 * `alt=""`, und jede Stelle muss ohne ihn verständlich bleiben (Schalter „Myko anzeigen“).
 */

/** Posen, die allein stehen können; „blinzelt“ und „hüpft“ sind nur Bilder einer Animation. */
export type MascotPose =
  'ruhig' | 'freude' | 'schaut' | 'denkt' | 'staunt' | 'traurig' | 'schlaeft' | 'winkt';

/**
 * Vergrößerung des Rasters (22 × 23 Pixel samt Kontur). Nur ganze Vielfache, damit die Pixel
 * gleich groß bleiben: 1 für Hinweise und Banner, 2 für leere Zustände in Seitenleisten, 3 und 4
 * für Flächen im Hauptbereich.
 */
export type MascotScale = 1 | 2 | 3 | 4;

/**
 * Fassung der Figur: `small` (22 × 23) für Hinweise und leere Zustände, `large` (48 × 46, mit
 * Lamellen und mehr Geflecht) für große Flächen wie die Startseite. Die große ist ab Faktor 2
 * gedacht; kleiner werden ihre Fäden zu fein.
 */
export type MascotVariant = 'small' | 'large';

/** Breite und Höhe des Rasters in Pixeln, mit Kontur. */
export const MASCOT_WIDTH = 22;
export const MASCOT_HEIGHT = 23;
/** Dasselbe für die große Fassung. */
export const MASCOT_LARGE_WIDTH = 48;
export const MASCOT_LARGE_HEIGHT = 46;

/** Klasse jedes Myko-Bilds; Themes und Snippets können sie ansprechen. */
export const MASCOT_CLASS = 'mycel-mascot';
/** Klasse am `body`, wenn der Nutzer Myko ausgeschaltet hat (Popouts spiegeln sie). */
export const MASCOT_HIDDEN_CLASS = 'mycel-mascot-hidden';
/** Schlüssel in `localStorage`: `off`, wenn Myko ausgeschaltet ist. */
export const MASCOT_STORAGE_KEY = 'mycel.mascot';

const ANIMATED: ReadonlySet<MascotPose> = new Set([
  'ruhig',
  'freude',
  'denkt',
  'schlaeft',
  'winkt',
]);

/**
 * Dateiname einer Pose relativ zur Seite. Animiert gibt es nur die Posen mit eigener Schleife;
 * die übrigen sind immer das stehende Bild. Die große Fassung heißt `myko-gross-…`.
 */
export function mascotFile(
  pose: MascotPose,
  animate: boolean,
  variant: MascotVariant = 'small',
): string {
  const name = `mascot/myko-${variant === 'large' ? 'gross-' : ''}${pose}`;
  return animate && ANIMATED.has(pose) ? `${name}-animiert.svg` : `${name}.svg`;
}

/**
 * Adresse einer Pose, aufgelöst gegen das Hauptfenster. Ein Popout öffnet mit `window.open('')`
 * auf `about:blank`; ein relativer Pfad darin hinge davon ab, dass der Browser die Basis des
 * Öffners übernimmt. Die App läuft im JavaScript-Kontext des Hauptfensters, `globalThis.document`
 * ist also immer dessen Dokument.
 */
export function mascotUrl(
  pose: MascotPose,
  animate: boolean,
  variant: MascotVariant = 'small',
): string {
  const file = mascotFile(pose, animate, variant);
  const base = globalThis.document?.baseURI;
  return base ? new URL(file, base).href : file;
}

/** Ob das Fenster des Dokuments um wenig Bewegung bittet. */
export function prefersReducedMotion(document: Document): boolean {
  return document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export interface MascotOptions {
  readonly pose: MascotPose;
  /** Standard 2 (44 × 46 px, groß 96 × 92 px). */
  readonly scale?: MascotScale;
  /** Standard `small`. */
  readonly variant?: MascotVariant;
  /**
   * Ob die Pose sich bewegen darf, sofern sie eine Animation hat. Standard `true`; für Banner und
   * Hinweise `false`, weil Bewegung am Rand von der Arbeit ablenkt.
   */
  readonly animate?: boolean;
}

/**
 * Myko als `<img>` für reines DOM (Views, Dialoge, Hinweise). Ob die Bewegung reduziert ist, liest
 * es beim Anlegen; als `<img>` erreicht die Einstellung das SVG nicht sicher (Startseite,
 * Bauplan 9.1, Punkt 8). Ändert der Nutzer sie, gilt das für jedes neu gezeichnete Bild.
 */
export function createMascot(document: Document, options: MascotOptions): HTMLImageElement {
  const img = document.createElement('img');
  img.className = MASCOT_CLASS;
  img.alt = '';
  img.draggable = false;
  setMascotPose(img, {
    ...options,
    animate: (options.animate ?? true) && !prefersReducedMotion(document),
  });
  return img;
}

/**
 * Stellt ein Myko-Bild auf Pose, Größe und Bewegung ein. Anders als {@link createMascot} fragt es
 * nicht nach reduzierter Bewegung: Wer umstellt, gibt `animate` schon passend mit (die
 * Angular-Direktive aus einem Signal, das der Einstellung folgt).
 */
export function setMascotPose(img: HTMLImageElement, options: MascotOptions): void {
  const scale = options.scale ?? 2;
  const large = options.variant === 'large';
  img.dataset['pose'] = options.pose;
  img.width = (large ? MASCOT_LARGE_WIDTH : MASCOT_WIDTH) * scale;
  img.height = (large ? MASCOT_LARGE_HEIGHT : MASCOT_HEIGHT) * scale;
  img.src = mascotUrl(options.pose, options.animate ?? true, options.variant);
}

/**
 * Schalter „Myko anzeigen“ (Tab Darstellung). Gespeichert im `localStorage` des Profils, nicht
 * im Vault: Es ist eine Vorliebe des Nutzers, gilt auch ohne Vault (Startseite) und soll Obsidian
 * im selben Vault nicht berühren. Wirkt über eine Klasse am `body`, die `.mycel-mascot`
 * ausblendet; so trifft es auch Bilder, die schon stehen.
 */
export class MascotSetting {
  constructor(
    private readonly document: Document,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
  ) {}

  get shown(): boolean {
    try {
      return this.storage?.getItem(MASCOT_STORAGE_KEY) !== 'off';
    } catch {
      // Ein gesperrter Speicher soll Myko nicht verschwinden lassen.
      return true;
    }
  }

  /** Setzt die Klasse am `body` nach dem gespeicherten Wert; einmal beim Start. */
  apply(): void {
    this.document.body.classList.toggle(MASCOT_HIDDEN_CLASS, !this.shown);
  }

  setShown(shown: boolean): void {
    try {
      if (shown) this.storage?.removeItem(MASCOT_STORAGE_KEY);
      else this.storage?.setItem(MASCOT_STORAGE_KEY, 'off');
    } catch (error) {
      console.error('Einstellung zu Myko konnte nicht gespeichert werden:', error);
    }
    this.document.body.classList.toggle(MASCOT_HIDDEN_CLASS, !shown);
  }
}

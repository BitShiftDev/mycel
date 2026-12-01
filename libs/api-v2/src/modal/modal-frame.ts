import type { Keymap } from '../keymap/keymap';
import { Scope } from '../keymap/scope';

export interface ModalFrameOptions {
  readonly document: Document;
  readonly keymap: Keymap;
  /** Escape oder Klick auf den abgedunkelten Hintergrund; der Besitzer entscheidet über `close()`. */
  readonly onCloseRequest: () => void;
  /** Klassen des Dialogelements; Standard `modal`, Vorschlagsdialoge nutzen `prompt`. */
  readonly className?: string;
}

/**
 * Rahmen eines Dialogs als reines DOM: `.modal-container.mod-dim` mit `.modal-bg` und dem
 * Dialogelement (Bauplan 4.1, Tabelle: `Modal` bleibt Vanilla-DOM; Bauplan 6.3: Strukturklassen).
 *
 * Solange der Dialog offen ist, ist sein {@link scope} aktiv. Der Bereich hat keine Eltern: Die
 * Kürzel der App greifen nicht in einen offenen Dialog hinein. Beim Schließen bekommt das zuvor
 * fokussierte Element den Fokus zurück.
 */
export class ModalFrame {
  readonly containerEl: HTMLElement;
  readonly bgEl: HTMLElement;
  readonly modalEl: HTMLElement;
  readonly scope = new Scope();
  private readonly document: Document;
  private readonly keymap: Keymap;
  private previousFocus: Element | null = null;
  private open_ = false;

  constructor(options: ModalFrameOptions) {
    const { document } = options;
    this.document = document;
    this.keymap = options.keymap;

    this.containerEl = document.createElement('div');
    this.containerEl.className = 'modal-container mod-dim';
    this.bgEl = document.createElement('div');
    this.bgEl.className = 'modal-bg';
    this.modalEl = document.createElement('div');
    this.modalEl.className = options.className ?? 'modal';
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.modalEl.tabIndex = -1;
    this.containerEl.append(this.bgEl, this.modalEl);

    this.bgEl.addEventListener('click', () => options.onCloseRequest());
    this.scope.register([], 'Escape', () => {
      options.onCloseRequest();
      return false;
    });
  }

  get isOpen(): boolean {
    return this.open_;
  }

  /** Hängt den Dialog ins Dokument, aktiviert seinen Bereich und fokussiert ihn. */
  open(): void {
    if (this.open_) return;
    this.open_ = true;
    this.previousFocus = this.document.activeElement;
    this.document.body.append(this.containerEl);
    this.keymap.pushScope(this.scope);
    this.modalEl.focus();
  }

  /** Entfernt den Dialog; `restoreFocus` gibt den Fokus an das vorher fokussierte Element zurück. */
  close(restoreFocus = true): void {
    if (!this.open_) return;
    this.open_ = false;
    this.keymap.popScope(this.scope);
    this.containerEl.remove();
    const previous = this.previousFocus;
    this.previousFocus = null;
    if (restoreFocus && previous && previous.isConnected && 'focus' in previous) {
      (previous as HTMLElement).focus();
    }
  }
}

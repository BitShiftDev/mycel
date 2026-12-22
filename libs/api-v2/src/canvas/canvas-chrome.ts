import type { CanvasColorValue, CanvasPoint } from '@mycel/core/canvas';
import type { IconRegistry } from '../icons/icon-registry';
import { applyCanvasColor, CANVAS_PRESET_COLORS } from './canvas-colors';

/** Was die Knöpfe des Canvas auslösen. */
export interface CanvasChromeActions {
  zoomIn(): void;
  zoomOut(): void;
  resetZoom(): void;
  zoomToFit(): void;
  undo(): void;
  redo(): void;
  toggleSnap(): void;
  addTextCard(): void;
  addFileCard(): void;
  addLinkCard(): void;
  addGroup(): void;
  setColor(color: CanvasColorValue | undefined): void;
  editSelection(): void;
  duplicateSelection(): void;
  groupSelection(): void;
  removeSelection(): void;
}

export interface CanvasChromeState {
  readonly zoom: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly snap: boolean;
  readonly empty: boolean;
}

export interface CanvasSelectionInfo {
  /** Mitte über der Auswahl, in Punkten der Ansicht. */
  readonly anchor: CanvasPoint;
  /** Gemeinsame Farbe der Auswahl; `undefined` ohne oder bei gemischten Farben. */
  readonly color: CanvasColorValue | undefined;
  /** Beschriftung des Hauptknopfs, etwa „Öffnen“; `null` blendet ihn aus. */
  readonly editLabel: string | null;
  readonly editIcon: string;
  /** Ob Knoten dabei sind; nur sie lassen sich duplizieren und gruppieren. */
  readonly hasNodes: boolean;
}

/** Abstand des Auswahlmenüs zur Auswahl, mit Platz für den Namen darüber, und zum Rand. */
const MENU_GAP = 34;
const EDGE_GAP = 8;

/**
 * Die Bedienelemente über dem Canvas als reines DOM: Zoom und Verlauf rechts
 * (`.canvas-controls`), neue Karten unten (`.canvas-card-menu`) und ein Menü an der Auswahl
 * (`.canvas-menu`).
 *
 * Abweichung vom Vorbild mit Absicht (Leitlinie „Sichtbar statt versteckt“): Die Knöpfe für neue
 * Karten sind beschriftet, Rückgängig und Raster stehen sichtbar daneben.
 */
export class CanvasChrome {
  private readonly controlsEl: HTMLElement;
  private readonly cardMenuEl: HTMLElement;
  private readonly menuContainerEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly zoomButton: HTMLButtonElement;
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;
  private readonly snapButton: HTMLButtonElement;
  private readonly editButton: HTMLButtonElement;
  private readonly duplicateButton: HTMLButtonElement;
  private readonly groupButton: HTMLButtonElement;
  private readonly colorButtons: HTMLButtonElement[] = [];
  private editIcon = '';

  constructor(
    private readonly parentEl: HTMLElement,
    private readonly icons: IconRegistry | undefined,
    actions: CanvasChromeActions,
  ) {
    const document = parentEl.ownerDocument;
    const element = (className: string) => {
      const el = document.createElement('div');
      el.className = className;
      return el;
    };

    this.hintEl = element('canvas-empty-hint');
    this.hintEl.textContent =
      'Doppelklick legt eine Karte an. Dateien lassen sich aus dem Dateibaum hineinziehen.';

    this.controlsEl = element('canvas-controls');
    const zoomGroup = element('canvas-control-group');
    this.zoomButton = this.button('canvas-control-item mod-zoom-level', 'Zoom auf 100 % (0)', () =>
      actions.resetZoom(),
    );
    zoomGroup.append(
      this.iconButton('zoom-in', 'Vergrößern (+)', () => actions.zoomIn()),
      this.zoomButton,
      this.iconButton('zoom-out', 'Verkleinern (−)', () => actions.zoomOut()),
      this.iconButton('maximize', 'Alles einpassen (1)', () => actions.zoomToFit()),
    );
    const historyGroup = element('canvas-control-group');
    this.undoButton = this.iconButton('undo-2', 'Rückgängig (Strg+Z)', () => actions.undo());
    this.redoButton = this.iconButton('redo-2', 'Wiederholen (Strg+Umschalt+Z)', () =>
      actions.redo(),
    );
    historyGroup.append(this.undoButton, this.redoButton);
    const snapGroup = element('canvas-control-group');
    this.snapButton = this.iconButton(
      'grid-3x3',
      'Am Raster ausrichten (Alt beim Ziehen setzt aus)',
      () => actions.toggleSnap(),
    );
    snapGroup.append(this.snapButton);
    this.controlsEl.append(zoomGroup, historyGroup, snapGroup);

    this.cardMenuEl = element('canvas-card-menu');
    const card = (icon: string, label: string, title: string, run: () => void) => {
      const button = this.button('canvas-card-menu-button', title, run);
      this.setIcon(button, icon);
      const text = document.createElement('span');
      text.textContent = label;
      button.append(text);
      return button;
    };
    this.cardMenuEl.append(
      card('sticky-note', 'Karte', 'Neue Textkarte', () => actions.addTextCard()),
      card('file-plus', 'Datei', 'Notiz oder Datei aus dem Vault', () => actions.addFileCard()),
      card('globe', 'Weblink', 'Neuer Weblink', () => actions.addLinkCard()),
      card('group', 'Gruppe', 'Neue Gruppe, um die Auswahl oder leer', () => actions.addGroup()),
    );

    this.menuContainerEl = element('canvas-menu-container');
    const menuEl = element('canvas-menu');
    menuEl.setAttribute('role', 'toolbar');
    menuEl.setAttribute('aria-label', 'Auswahl');
    const colorsEl = element('canvas-color-picker');
    for (const [value, name] of [['', 'Ohne Farbe'], ...CANVAS_PRESET_COLORS] as const) {
      const button = this.button('canvas-color-picker-item', name, () =>
        actions.setColor(value === '' ? undefined : value),
      );
      button.dataset['color'] = value;
      applyCanvasColor(button, value);
      this.colorButtons.push(button);
      colorsEl.append(button);
    }
    this.editButton = this.iconButton('pencil', 'Bearbeiten', () => actions.editSelection());
    this.duplicateButton = this.iconButton('copy', 'Duplizieren (Strg+D)', () =>
      actions.duplicateSelection(),
    );
    this.groupButton = this.iconButton('group', 'Gruppieren', () => actions.groupSelection());
    menuEl.append(
      colorsEl,
      this.editButton,
      this.duplicateButton,
      this.groupButton,
      this.iconButton('trash', 'Entfernen (Entf)', () => actions.removeSelection()),
    );
    this.menuContainerEl.append(menuEl);
    this.menuContainerEl.hidden = true;

    parentEl.append(this.hintEl, this.controlsEl, this.cardMenuEl, this.menuContainerEl);
  }

  update(state: CanvasChromeState): void {
    this.zoomButton.textContent = `${Math.round(state.zoom * 100)} %`;
    this.undoButton.disabled = !state.canUndo;
    this.redoButton.disabled = !state.canRedo;
    this.snapButton.classList.toggle('is-active', state.snap);
    this.snapButton.setAttribute('aria-pressed', String(state.snap));
    this.hintEl.hidden = !state.empty;
  }

  /** Zeigt das Menü an der Auswahl; `null` blendet es aus. */
  showSelection(info: CanvasSelectionInfo | null): void {
    this.menuContainerEl.hidden = info === null;
    if (!info) return;
    this.editButton.hidden = info.editLabel === null;
    if (info.editLabel !== null) {
      this.label(this.editButton, info.editLabel);
      if (this.editIcon !== info.editIcon) this.setIcon(this.editButton, info.editIcon);
      this.editIcon = info.editIcon;
    }
    this.duplicateButton.hidden = !info.hasNodes;
    this.groupButton.hidden = !info.hasNodes;
    for (const button of this.colorButtons) {
      const active = button.dataset['color'] === (info.color ?? '');
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    // Über der Auswahl, aber immer ganz im sichtbaren Bereich.
    const width = this.menuContainerEl.offsetWidth;
    const height = this.menuContainerEl.offsetHeight;
    const maxLeft = Math.max(EDGE_GAP, this.parentEl.clientWidth - width - EDGE_GAP);
    const maxTop = Math.max(EDGE_GAP, this.parentEl.clientHeight - height - EDGE_GAP);
    const left = Math.min(maxLeft, Math.max(EDGE_GAP, info.anchor.x - width / 2));
    const top = Math.min(maxTop, Math.max(EDGE_GAP, info.anchor.y - height - MENU_GAP));
    this.menuContainerEl.style.left = `${left}px`;
    this.menuContainerEl.style.top = `${top}px`;
  }

  private iconButton(icon: string, label: string, run: () => void): HTMLButtonElement {
    const button = this.button('canvas-control-item clickable-icon', label, run);
    this.setIcon(button, icon);
    return button;
  }

  private button(className: string, label: string, run: () => void): HTMLButtonElement {
    const button = this.parentEl.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = className;
    this.label(button, label);
    button.addEventListener('click', run);
    return button;
  }

  private label(button: HTMLElement, label: string): void {
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  private setIcon(button: HTMLElement, name: string): void {
    const svg = this.icons?.createElement(button.ownerDocument, name);
    if (svg) button.replaceChildren(svg);
  }
}

import { DisposableGroup, DisposeError } from '@mycel/api-v2';
import { detachEventRef, type EventRef } from './events';

/**
 * Zustand je Komponente. Liegt außerhalb der Instanz, damit Unterklassen in Plugins keine
 * internen Felder überschreiben oder versehentlich lesen.
 */
interface ComponentState {
  loaded: boolean;
  children: Component[];
  resources: DisposableGroup;
  /** Was `onload()` zurückgab, wenn `load()` es aufrief; bei einem `Plugin` ein Promise. */
  onload?: unknown;
}

const states = new WeakMap<Component, ComponentState>();

function stateOf(component: Component): ComponentState {
  let state = states.get(component);
  if (!state) {
    state = { loaded: false, children: [], resources: new DisposableGroup() };
    states.set(component, state);
  }
  return state;
}

function defineOwn(target: object, name: string, value: unknown): void {
  Object.defineProperty(target, name, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

/**
 * Merkt sich, ob die Komponente geladen ist. Obsidian schreibt dabei `this._loaded`; Kanban setzt
 * das Feld im Konstruktor selbst auf `false` und öffnet Boards nur, wenn es danach `true` wird.
 */
function setLoaded(component: Component, loaded: boolean): void {
  stateOf(component).loaded = loaded;
  if (Object.hasOwn(component, '_loaded')) defineOwn(component, '_loaded', loaded);
}

/** Meldet Fehler beim Entladen; ein Fehler darf das Aufräumen der übrigen Teile nicht stoppen. */
function reportUnloadError(error: unknown): void {
  const errors = error instanceof DisposeError ? error.errors : [error];
  for (const cause of errors) console.error('Fehler beim Entladen einer Komponente:', cause);
}

/** Entlädt alle Kinder und gibt alles frei, was angemeldet ist. */
function release(state: ComponentState): void {
  const children = state.children.splice(0);
  for (const child of children.reverse()) {
    try {
      child.unload();
    } catch (error) {
      reportUnloadError(error);
    }
  }

  const resources = state.resources;
  state.resources = new DisposableGroup();
  try {
    resources.dispose();
  } catch (error) {
    reportUnloadError(error);
  }
}

/**
 * Lebenszyklus mit automatischem Aufräumen (Bauplan 6.1, Schritt 6): Alles, was über
 * `register*()` angemeldet wurde, wird beim `unload()` freigegeben, ebenso alle Kinder.
 */
export class Component {
  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): ob die Komponente geladen ist. Excalidraw öffnet seine
   * Zeichnungen nur dann in der eigenen View.
   */
  get _loaded(): boolean {
    return stateOf(this).loaded;
  }

  /** Eine Unterklasse, die selbst ein Feld `_loaded` führt, bekommt ihr eigenes; siehe `setLoaded`. */
  set _loaded(value: boolean) {
    defineOwn(this, '_loaded', value);
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): die Kinder. PDF++ sucht darin eingebettete PDF-Ansichten.
   */
  get _children(): Component[] {
    return stateOf(this).children;
  }

  /** Eine Unterklasse, die selbst ein Feld `_children` führt, bekommt ihr eigenes. */
  set _children(value: Component[]) {
    defineOwn(this, '_children', value);
  }

  /**
   * Inoffiziell (Stufe 3): was die Komponente beim Entladen freigibt. Keyshots filtert die Liste,
   * bevor es seine Befehle neu anmeldet; in Mycel ist sie leer, aufgeräumt wird trotzdem.
   */
  get _events(): (() => unknown)[] {
    return [];
  }

  /** Eine Unterklasse, die selbst ein Feld `_events` führt, bekommt ihr eigenes. */
  set _events(value: (() => unknown)[]) {
    defineOwn(this, '_events', value);
  }

  load(): void {
    const state = stateOf(this);
    if (state.loaded) return;
    setLoaded(this, true);
    state.onload = this.onload() as unknown;
    for (const child of [...state.children]) child.load();
  }

  onload(): void {}

  unload(): void {
    const state = stateOf(this);
    if (!state.loaded) return;
    setLoaded(this, false);

    try {
      this.onunload();
    } catch (error) {
      reportUnloadError(error);
    }

    release(state);
  }

  onunload(): void {}

  addChild<T extends Component>(component: T): T {
    const state = stateOf(this);
    state.children.push(component);
    if (state.loaded) component.load();
    return component;
  }

  removeChild<T extends Component>(component: T): T {
    const children = stateOf(this).children;
    const index = children.indexOf(component);
    if (index >= 0) {
      children.splice(index, 1);
      component.unload();
    }
    return component;
  }

  register(cb: () => unknown): void {
    stateOf(this).resources.add(() => void cb());
  }

  registerEvent(eventRef: EventRef): void {
    this.register(() => detachEventRef(eventRef));
  }

  registerDomEvent(
    el: EventTarget,
    type: string,
    callback: (this: HTMLElement, ev: Event) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void {
    const listener = callback as EventListener;
    el.addEventListener(type, listener, options);
    this.register(() => el.removeEventListener(type, listener, options));
  }

  registerInterval(id: number): number {
    this.register(() => globalThis.clearInterval(id));
    return id;
  }
}

/** Ob die Komponente geladen ist; für Loader und Tests, nicht Teil der Plugin-API. */
export function isComponentLoaded(component: Component): boolean {
  return stateOf(component).loaded;
}

/**
 * Lädt eine Komponente und wartet auf ein asynchrones `onload()`, wie es `Plugin.onload()` sein
 * darf. Der Loader braucht das, um Fehler beim Start einem Plugin zuzuordnen (Bauplan 6.1,
 * Schritt 4). Kinder werden erst nach `onload()` geladen, wie bei `load()`.
 *
 * Wird die Komponente entladen, während `onload()` noch läuft, gibt das Ende von `onload()` auch
 * das frei, was danach noch angemeldet wurde.
 *
 * Ein überschriebenes `load()` läuft wie in Obsidian mit. Die Seitenleiste von Advanced Tables
 * zeichnet sich erst dort, nach `super.load()`.
 */
export async function loadComponentAsync(component: Component): Promise<void> {
  const state = stateOf(component);
  if (state.loaded) return;
  if (component.load !== Component.prototype.load) {
    await loadOverridden(component, state);
    return;
  }
  setLoaded(component, true);
  try {
    await (component.onload() as unknown);
  } catch (error) {
    if (state.loaded) component.unload();
    else release(state);
    throw error;
  }
  if (!state.loaded) {
    release(state);
    return;
  }
  for (const child of [...state.children]) child.load();
}

async function loadOverridden(component: Component, state: ComponentState): Promise<void> {
  try {
    component.load();
    await state.onload;
  } catch (error) {
    if (state.loaded) component.unload();
    else release(state);
    throw error;
  }
  if (!state.loaded) release(state);
}

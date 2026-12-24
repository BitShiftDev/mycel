// Nimmt eine Szene auf, ohne in Echtzeit zu filmen: Jeder Zustand der App ist ein Standbild mit
// einem Zeitpunkt auf einer gedachten Uhr. Maus, Klicks, Kamera und Untertitel stehen als Daten
// daneben, `film.html` zeichnet sie später flüssig dazu. So hängt das Tempo nicht am Rechner.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Abstand der Bilder, während sich die Maus bewegt; dazwischen zeichnet nur der Film. */
const MOVE_STEP = 80;

export class Recorder {
  now = 0;
  states = [];
  moves = [];
  clicks = [];
  camera = [];
  captions = [];
  /** Ab wann die App dunkel ist, damit der Hintergrund des Films mitgeht. */
  dark = undefined;
  last = null;

  constructor(page, folder, size) {
    this.page = page;
    this.folder = folder;
    this.size = size;
    this.at = [size[0] * 0.6, size[1] * 0.8];
    this.start = this.at;
  }

  /** Stellt die Maus an den Anfang, damit nichts vom Vorbereiten hervorgehoben bleibt. */
  async begin(ms) {
    await this.page.mouse.move(...this.at);
    await this.settle(ms, 900);
  }

  /** Hält den jetzigen Zustand `ms` lang; `fade` blendet weich vom vorigen über. */
  async frame(ms, fade = 0) {
    const image = await this.page.screenshot({ type: 'jpeg', quality: 93, caret: 'initial' });
    if (!this.last?.equals(image)) {
      const file = `${String(this.states.length).padStart(4, '0')}.jpg`;
      await writeFile(path.join(this.folder, file), image);
      this.states.push({ t: this.now, file, fade });
      this.last = image;
    }
    this.now += ms;
  }

  /** Wartet, bis die App fertig ist, ohne dass die Pause im Film erscheint, und hält dann `ms`. */
  async settle(ms, wait = 500) {
    await this.page.waitForTimeout(wait);
    await this.frame(ms, 140);
  }

  hold(ms) {
    this.now += ms;
  }

  /** Untertitel ab jetzt, bis zum nächsten oder bis zum Ende der Szene. */
  say(text) {
    this.captions.push({ t: this.now, text });
  }

  /** Fährt ab jetzt auf einen Ausschnitt zu; ohne Ziel zurück auf das ganze Fenster. */
  async zoom(factor = 1, target = null, { dx = 0.5, dy = 0.5, ms = 1000 } = {}) {
    const [width, height] = this.size;
    const box = target ? await target.boundingBox() : { x: 0, y: 0, width, height };
    const center = [box.x + box.width * dx, box.y + box.height * dy];
    this.camera.push({ t: this.now, ms, zoom: factor, center });
  }

  async moveTo(target, { ms, dx = 0.5, dy = 0.5 } = {}) {
    const box = await target.boundingBox();
    if (!box) throw new Error(`Nicht sichtbar: ${target}`);
    const from = this.at;
    const to = [box.x + box.width * dx, box.y + box.height * dy];
    const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const duration = ms ?? Math.round(Math.min(850, 260 + distance * 0.8));
    this.moves.push({ t: this.now, ms: duration, from, to });
    const steps = Math.max(1, Math.round(duration / MOVE_STEP));
    for (let step = 1; step <= steps; step++) {
      const part = step / steps;
      const eased = part * part * (3 - 2 * part);
      this.at = [0, 1].map((axis) => from[axis] + (to[axis] - from[axis]) * eased);
      await this.page.mouse.move(...this.at);
      await this.frame(duration / steps);
    }
  }

  async press(count = 1) {
    this.now += 120;
    this.clicks.push({ t: this.now });
    this.now += 90;
    await this.page.mouse.click(...this.at, { clickCount: count });
  }

  /**
   * Klickt und wartet auf `ready`, bevor das nächste Bild entsteht. Mit `park` verlässt die echte
   * Maus danach die Stelle, damit dort kein Tooltip aufgeht; die gezeichnete bleibt.
   */
  async click(target, hold = 700, { ready, count, wait, park, ...options } = {}) {
    await this.moveTo(target, options);
    await this.press(count);
    if (park) await this.page.mouse.move(1, this.size[1] - 1);
    if (ready) await ready();
    await this.settle(hold, wait);
  }

  /** Zieht vom jetzigen Ort bis zum Ziel und lässt dort los. */
  async drag(target, hold, options) {
    await this.page.mouse.down();
    await this.moveTo(target, { ms: 800, ...options });
    await this.frame(400);
    await this.page.mouse.up();
    await this.settle(hold);
  }

  async type(text, ms = 60) {
    for (const letter of text) {
      await this.page.keyboard.type(letter);
      await this.frame(ms);
    }
  }

  async save() {
    const { now, states, moves, clicks, camera, captions, dark, start, size } = this;
    const scene = { ms: now, size, start, states, moves, clicks, camera, captions, dark };
    await writeFile(path.join(this.folder, 'szene.json'), JSON.stringify(scene, null, 1));
    return scene;
  }
}

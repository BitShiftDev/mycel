// Nimmt die drei kurzen GIFs für die README auf: Vault öffnen, Tabelle bearbeiten und
// Formatierungsleiste, je in Hell und Dunkel nach `docs/images/`, mit `--language en` nach
// `docs/images/en/`. Gezeigt wird der letzte Build mit einer Kopie des Beispiel-Vaults, bedient wie
// von Hand.
//
// Aufruf nach `npm run build`, unter Linux in einem X-Server ohne Bildschirm:
//   env -u WAYLAND_DISPLAY XDG_SESSION_TYPE=x11 xvfb-run -a -s '-screen 0 2400x1500x24' \
//     node tools/screenshots/gifs.mjs [--language en] [--only vault-oeffnen-hell]
//
// Braucht `ffmpeg`. Gefilmt wird nicht in Echtzeit: Jeder Schritt ist ein Standbild mit fester
// Dauer. So hängen Tempo und Dateigröße nicht am Rechner. Den Mauszeiger zeichnet das Skript, weil
// der von Playwright unsichtbar ist.
import { _electron as electron } from '@playwright/test';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs, promisify } from 'node:util';
import { writeStudyModule } from './studium.mjs';
import { GIF_TEXTS, TEXTS } from './texts.mjs';

const root = path.resolve(import.meta.dirname, '../..');
/** Breite der GIFs in Pixeln, egal wie groß das Fenster der Szene ist. */
const GIF_WIDTH = 1400;

const { values } = parseArgs({
  options: { language: { type: 'string', default: 'de' }, only: { type: 'string' } },
});
const { language } = values;
if (language !== 'de' && language !== 'en') {
  console.error('--language kennt nur `de` und `en`.');
  process.exit(1);
}
const texts = { ...TEXTS[language], ...GIF_TEXTS[language] };

if (!existsSync(path.join(root, 'dist/desktop-main/main.cjs'))) {
  console.error('dist/desktop-main/main.cjs fehlt. Vorher `npm run build` ausführen.');
  process.exit(1);
}

/** Zeigt auf den Knopf, den eine Szene gleich anklickt; `pointer-events` lässt Klicks durch. */
const CURSOR = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="28" viewBox="0 0 22 28"><path d="M2 2v20l5-5 4 9 4-2-4-8h7z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

/** Eine Aufnahme: Bilder mit Dauer und eine Maus, deren Weg man sieht. */
class Recording {
  frames = [];

  constructor(page, folder, start) {
    this.page = page;
    this.folder = folder;
    this.at = start;
  }

  /** Stellt die Maus an den Anfang, damit nichts vom Vorbereiten hervorgehoben bleibt. */
  async begin(ms) {
    await this.page.mouse.move(...this.at);
    await this.settle(ms, 1000);
  }

  /** Hält den jetzigen Zustand `ms` lang fest. */
  async frame(ms) {
    await this.page.evaluate(
      ([svg, x, y]) => {
        let cursor = document.getElementById('gif-cursor');
        if (!cursor) {
          cursor = document.createElement('div');
          cursor.id = 'gif-cursor';
          cursor.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none';
          cursor.innerHTML = svg;
          document.body.append(cursor);
        }
        cursor.style.left = `${x - 2}px`;
        cursor.style.top = `${y - 2}px`;
      },
      [CURSOR, ...this.at],
    );
    const file = path.join(this.folder, `${String(this.frames.length).padStart(4, '0')}.png`);
    await this.page.screenshot({ path: file, caret: 'initial' });
    this.frames.push({ file, ms });
  }

  /** Wartet, bis die App fertig ist, ohne dass die Pause im GIF erscheint, und hält dann `ms`. */
  async settle(ms, wait = 500) {
    await this.page.waitForTimeout(wait);
    await this.frame(ms);
  }

  async moveTo(target, { steps = 9, dx = 0.5, dy = 0.5 } = {}) {
    const box = await target.boundingBox();
    if (!box) throw new Error(`Nicht sichtbar: ${target}`);
    const from = this.at;
    const to = [box.x + box.width * dx, box.y + box.height * dy];
    for (let step = 1; step <= steps; step++) {
      const part = step / steps;
      const eased = part * part * (3 - 2 * part);
      this.at = [0, 1].map((axis) => from[axis] + (to[axis] - from[axis]) * eased);
      await this.page.mouse.move(...this.at);
      await this.frame(step === steps ? 200 : 40);
    }
  }

  async click(target, hold = 700, options) {
    await this.moveTo(target, options);
    await this.page.mouse.down();
    await this.page.mouse.up();
    await this.settle(hold);
  }

  /** Zieht vom jetzigen Ort bis zum Ziel und lässt dort los. */
  async drag(target, hold, options) {
    await this.page.mouse.down();
    await this.moveTo(target, { steps: 12, ...options });
    await this.frame(500);
    await this.page.mouse.up();
    await this.settle(hold);
  }

  async type(text) {
    for (const letter of text) {
      await this.page.keyboard.type(letter);
      await this.frame(70);
    }
  }

  /** Baut das GIF. Eine Palette je Aufnahme, ohne Rasterung: Flächen bleiben ruhig und klein. */
  async save(target) {
    const list = path.join(this.folder, 'bilder.txt');
    const lines = this.frames.map(({ file, ms }) => `file '${file}'\nduration ${ms / 1000}`);
    // ffmpeg beachtet die Dauer des letzten Bildes nur, wenn noch eines folgt.
    await writeFile(list, `${lines.join('\n')}\nfile '${this.frames.at(-1).file}'\n`);
    await promisify(execFile)('ffmpeg', [
      ...['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list],
      '-filter_complex',
      '[0:v]split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
      ...['-fps_mode', 'passthrough', '-loop', '0', target],
    ]);
    const seconds = this.frames.reduce((sum, { ms }) => sum + ms, 0) / 1000;
    const kilobytes = Math.round((await stat(target)).size / 1024);
    console.log(`${path.relative(root, target)}: ${seconds.toFixed(1)} s, ${kilobytes} kB`);
  }
}

/** Ein Vault, wie er aus Obsidian kommt: klassisch, bis man umschaltet. */
async function openVault({ page, rec }) {
  await page.getByRole('button', { name: texts.openVault }).waitFor();
  await rec.begin(1200);
  await rec.click(page.getByRole('button', { name: texts.openVault }), 0);
  rec.frames.pop();
  const offer = page.locator('.notice').getByRole('button', { name: texts.tryDesign });
  await offer.waitFor();
  await page.locator(`.mod-left-split [data-path="${texts.base}"]`).waitFor();
  await rec.settle(1800, 1200);
  await rec.click(offer, 0);
  rec.frames.pop();
  const today = page.locator('.mod-left-split').getByText(texts.today, { exact: true });
  await today.waitFor();
  await rec.settle(1200, 800);
  await rec.click(today, 0);
  rec.frames.pop();
  await page.locator('.mod-root .mycel-today-lesson').waitFor();
  await page.evaluate(() => document.querySelectorAll('.notice').forEach((el) => el.remove()));
  await rec.settle(2000, 800);
  const inTree = (target) => page.locator(`.mod-left-split [data-path="${target}"]`).first();
  await rec.click(inTree(path.posix.dirname(texts.project)), 500);
  await rec.click(inTree(texts.project), 0);
  rec.frames.pop();
  await page.locator('.cm-table-widget').first().waitFor();
  await rec.settle(3000, 1000);
}

/** Tippen, Zeile anhängen, Zeile verschieben, nach Spalte sortieren. */
async function editTable({ page, rec, show }) {
  await show(texts.tableNote, texts.tableContent);
  const table = page.locator('.markdown-source-view .cm-table-widget');
  await table.waitFor();
  const cell = (row, column) =>
    table.locator(`.table-cell:has([data-row="${row}"][data-column="${column}"])`);
  await rec.begin(1200);

  await rec.click(cell(2, 2), 300);
  await page.keyboard.press('Control+a');
  await rec.type('610 g');
  await rec.settle(500, 200);

  await rec.click(table.locator('.table-row-btn.mod-end'), 500);
  for (const [index, text] of texts.tableRow.entries()) {
    if (index > 0) await page.keyboard.press('Tab');
    await rec.type(text);
  }
  await rec.settle(600, 200);

  await rec.moveTo(cell(4, 0));
  await rec.moveTo(table.locator('.table-row-handle').nth(3), { steps: 4 });
  await rec.drag(cell(1, 0), 900, { dy: 0.1 });

  await rec.moveTo(cell(1, 2));
  await rec.click(table.locator('.table-col-handle').nth(2), 700, { steps: 5 });
  await rec.click(page.locator('.menu .menu-item', { hasText: texts.sort }), 600);
  await rec.moveTo(page.locator('.cm-line', { hasText: texts.tableEnd }), { steps: 7 });
  await rec.settle(2500);
}

/** Fett, Überschrift und Aufgabenliste mit je einem Klick. */
async function useToolbar({ page, rec, show }) {
  await show(texts.toolbarNote, texts.toolbarContent);
  const bar = page.getByRole('toolbar', { name: texts.toolbar });
  const button = (name) => bar.getByRole('button', { name, exact: true });
  const line = (text) => page.locator('.markdown-source-view .cm-line', { hasText: text });
  await bar.waitFor();
  await rec.begin(1200);

  const select = async (from, to, lines) => {
    await rec.click(line(from), 200, { dx: 0.004 });
    if (lines)
      for (let index = 0; index < lines; index++) await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+End');
    await rec.settle(500, 200);
  };
  await select(texts.boldLine);
  await rec.click(button(texts.bold), 800);

  await rec.click(line(texts.headingLine), 300, { dx: 0.1 });
  await rec.click(button(texts.heading), 700);
  await rec.click(page.locator('.menu').getByText(texts.heading2, { exact: true }), 800);

  await select(texts.tasks[0], texts.tasks[2], 2);
  await rec.click(button(texts.taskList), 900);
  await page.keyboard.press('ArrowRight');
  await rec.click(page.locator('.markdown-source-view .cm-line input').first(), 400);
  // Weg vom Kästchen, sonst verdeckt der Tooltip die nächste Aufgabe.
  await rec.moveTo(line(texts.tasks[2]), { steps: 6, dy: 2.2 });
  await rec.settle(2500);
}

const SCENES = {
  'vault-oeffnen': { run: openVault, classic: true, size: [1120, 700] },
  'tabelle-bearbeiten': { run: editTable, size: [896, 560] },
  formatierungsleiste: { run: useToolbar, size: [896, 560] },
};
const NAMES = Object.keys(SCENES).flatMap((scene) => [`${scene}-hell`, `${scene}-dunkel`]);

const work = await mkdtemp(path.join(tmpdir(), 'mycel-gifs-'));

async function record(name) {
  const [, scene, mode] = /^(.+)-(hell|dunkel)$/.exec(name);
  const { run, classic, size } = SCENES[scene];
  const folder = path.join(work, name);
  const frames = path.join(folder, 'bilder');
  await mkdir(frames, { recursive: true });
  const vault = path.join(folder, texts.vaultName);
  await cp(path.join(import.meta.dirname, texts.vault), vault, { recursive: true });
  await writeStudyModule(vault, language);
  // Ohne Beispiel-Plugin, sonst fragt Mycel erst, ob man dem Vault vertraut.
  await rm(path.join(vault, '.obsidian/community-plugins.json'));
  // „system“ folgt dem Farbschema, das Playwright unten vorgibt; so ist schon die Startseite richtig.
  await mkdir(path.join(vault, '.mycel'), { recursive: true });
  await writeFile(
    path.join(vault, '.mycel/appearance.json'),
    JSON.stringify({ theme: 'system', ...(classic ? {} : { mycelDesign: 'mycel' }) }),
  );
  const app = await electron.launch({
    args: [`--force-device-scale-factor=${GIF_WIDTH / size[0]}`, root],
    cwd: root,
    env: {
      ...process.env,
      MYCEL_DEV_SERVER_URL: '',
      MYCEL_USER_DATA_DIR: path.join(folder, 'profil'),
      MYCEL_UPDATE_CHECK: 'off',
      LANG: `${texts.locale}.UTF-8`,
      MYCEL_LANGUAGE: language,
    },
  });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(10_000);
    page.on('pageerror', (error) => console.warn('Fehler im Renderer:', error.message));
    await page.waitForLoadState('domcontentloaded');
    await app.evaluate(
      ({ BrowserWindow, dialog }, [vaultRoot, width, height]) => {
        const win = BrowserWindow.getAllWindows()[0];
        win.unmaximize();
        win.setContentSize(width, height);
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [vaultRoot] });
      },
      [vault, ...size],
    );
    await page.emulateMedia({
      reducedMotion: 'reduce',
      colorScheme: mode === 'dunkel' ? 'dark' : 'light',
    });
    const rec = new Recording(page, frames, [size[0] * 0.62, size[1] * 0.86]);
    /** Öffnet eine Notiz nur mit dem, was die Szene braucht. */
    const show = async (file, content) => {
      await page.getByRole('button', { name: texts.openVault }).click();
      await page.locator('.mod-root .mycel-today-lesson').waitFor();
      await page.evaluate(
        async ([target, text]) => {
          const note = await window.app.vault.create(target, text);
          await window.app.workspace.getLeaf(false).openFile(note);
        },
        [file, content],
      );
      // Der Cursor ans Ende, sonst zeigt die Überschrift ihr Rautezeichen.
      await page.locator('.markdown-source-view .cm-line').last().click();
      await page.keyboard.press('Control+End');
    };
    await run({ page, rec, show });
    const outDir = path.join(root, texts.outDir);
    await mkdir(outDir, { recursive: true });
    await rec.save(path.join(outDir, `${name}.gif`));
  } finally {
    await app.close();
  }
}

try {
  const names = values.only ? values.only.split(',') : NAMES;
  for (const name of names) {
    if (!NAMES.includes(name)) throw new Error(`Unbekanntes GIF: ${name}`);
    await record(name);
  }
} finally {
  await rm(work, { recursive: true, force: true });
}

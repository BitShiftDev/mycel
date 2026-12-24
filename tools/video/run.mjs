// Nimmt das Demo-Video auf: Szenen aus `scenes.mjs` in der echten App, danach Titel, Kamera, Maus und
// Untertitel aus `film.html`, je Sprache eine Datei ohne Ton nach `.cache/video/`:
//   mycel-demo-<Sprache>.mp4 (1920 × 1080, 30 Bilder je Sekunde) und ein Vorschaubild als `.jpg`
//
// Aufruf nach `npm run build`, unter Linux in einem X-Server ohne Bildschirm:
//   env -u WAYLAND_DISPLAY XDG_SESSION_TYPE=x11 xvfb-run -a -s '-screen 0 2600x1500x24' \
//     node tools/video/run.mjs [--language en] [--only oeffnen,arbeit] [--render] [--stills 5,12.5]
//
// Braucht `ffmpeg`. `--only` nimmt einzelne Szenen neu auf und verwendet die übrigen vom letzten Mal,
// `--render` nimmt nichts neu auf. `--stills` schreibt nur Einzelbilder zu diesen Sekunden.
import { _electron as electron } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { companyName, writeCompany } from '../screenshots/firma.mjs';
import { moduleFolder, writeStudyModule } from '../screenshots/studium.mjs';
import { GIF_TEXTS, TEXTS } from '../screenshots/texts.mjs';
import { Recorder } from './recorder.mjs';
import { SCENES } from './scenes.mjs';
import { VIDEO_TEXTS } from './texts.mjs';

const root = path.resolve(import.meta.dirname, '../..');
/** Fenster der App in CSS-Pixeln; doppelt so fein aufgenommen, damit die Kamera heranfahren kann. */
const SIZE = [1200, 675];
const SCALE = 2;
const FPS = 30;

const { values } = parseArgs({
  options: {
    language: { type: 'string', default: 'de' },
    only: { type: 'string' },
    render: { type: 'boolean', default: false },
    stills: { type: 'string' },
  },
});
const { language } = values;
if (language !== 'de' && language !== 'en') {
  console.error('--language kennt nur `de` und `en`.');
  process.exit(1);
}
const only = values.only?.split(',');
const unknown = only?.find((name) => !SCENES[name]);
if (unknown) {
  console.error(`Unbekannte Szene: ${unknown}. Es gibt: ${Object.keys(SCENES).join(', ')}`);
  process.exit(1);
}
if (!existsSync(path.join(root, 'dist/desktop-main/main.cjs'))) {
  console.error('dist/desktop-main/main.cjs fehlt. Vorher `npm run build` ausführen.');
  process.exit(1);
}
const { captions, ui, ...card } = VIDEO_TEXTS[language];
const texts = { ...TEXTS[language], ...GIF_TEXTS[language], ...ui };
const outDir = path.join(root, '.cache/video');
const sceneFolder = (name) => path.join(outDir, language, name);

/** Schreibt den Vault der Szene in einen Wegwerfordner. */
async function writeVault(work, { company, classic, plugin }) {
  if (company) {
    const vault = path.join(work, companyName(language));
    await writeCompany(vault, language);
    return vault;
  }
  const vault = path.join(work, texts.vaultName);
  await cp(path.join(root, 'tools/screenshots', texts.vault), vault, { recursive: true });
  await writeStudyModule(vault, language);
  // Ohne Beispiel-Plugin, sonst fragt Mycel erst, ob man dem Vault vertraut.
  if (!plugin) await rm(path.join(vault, '.obsidian/community-plugins.json'));
  await mkdir(path.join(vault, '.mycel'), { recursive: true });
  await writeFile(
    path.join(vault, '.mycel/appearance.json'),
    JSON.stringify({ theme: 'system', ...(classic ? {} : { mycelDesign: 'mycel' }) }),
  );
  await ageFiles(vault);
  return vault;
}

/** „Zuletzt bearbeitet“ soll aussehen wie nach ein paar Tagen Arbeit, nicht wie frisch kopiert. */
async function ageFiles(vault) {
  const module = moduleFolder(language);
  const recent = [
    texts.project,
    `${module}/${texts.lecture}`,
    `${module}/${texts.slides}`,
    texts.substrate,
    `${module}/${texts.cheatSheet}`,
    texts.canvas,
  ];
  for (const entry of await readdir(vault, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const rank = recent.indexOf(path.relative(vault, file).split(path.sep).join('/'));
    const days = rank < 0 ? 12 : rank + 1;
    const time = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    await utimes(file, time, time);
  }
}

async function recordScene(name) {
  const scene = SCENES[name];
  const work = await mkdtemp(path.join(tmpdir(), 'mycel-video-'));
  const folder = sceneFolder(name);
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  const vault = await writeVault(work, scene);
  const app = await electron.launch({
    args: [`--force-device-scale-factor=${SCALE}`, root],
    cwd: root,
    env: {
      ...process.env,
      MYCEL_DEV_SERVER_URL: '',
      MYCEL_USER_DATA_DIR: path.join(work, 'profil'),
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
      [vault, ...SIZE],
    );
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    const rec = new Recorder(page, folder, SIZE);
    try {
      await scene.run({ page, rec, texts, captions, language });
    } catch (error) {
      await page.screenshot({ path: path.join(folder, 'fehler.png') });
      throw error;
    }
    const { ms, states } = await rec.save();
    console.log(`${language}/${name}: ${(ms / 1000).toFixed(1)} s, ${states.length} Zustände`);
  } finally {
    await app.close();
    await rm(work, { recursive: true, force: true });
  }
}

const FFMPEG_INPUT = ['-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-'];
/**
 * Die JPEGs aus dem Canvas sind BT.601 mit vollem Umfang, Videos in HD erwarten BT.709. Ohne die
 * genaue Rundung bekäme Weiß einen Farbstich.
 */
const FFMPEG_COLOR = [
  'scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709',
  'flags=accurate_rnd+full_chroma_int+bicubic,format=yuv420p',
].join(':');

/** Zeichnet den Film in einem Fenster von Electron und reicht jedes Bild an `sink` weiter. */
async function render(scenes, times, sink) {
  const film = { language, fps: FPS, card, times, scenes };
  const files = {
    '/film.html': [path.join(import.meta.dirname, 'film.html'), 'text/html; charset=utf-8'],
    '/icon.svg': [path.join(root, 'build/icon.svg'), 'image/svg+xml'],
    '/winkt.svg': [path.join(root, 'build/mascot/myko-gross-winkt.svg'), 'image/svg+xml'],
    '/ruhig.svg': [path.join(root, 'build/mascot/myko-gross-ruhig.svg'), 'image/svg+xml'],
    '/titel.woff2': [font('familjen-grotesk'), 'font/woff2'],
    '/text.woff2': [font('figtree'), 'font/woff2'],
  };
  let finish;
  const done = new Promise((resolve, reject) => (finish = { resolve, reject }));
  const server = createServer(async (request, response) => {
    try {
      const url = decodeURIComponent(request.url);
      if (request.method === 'POST') {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const body = Buffer.concat(chunks);
        if (url === '/ende') finish.resolve();
        else if (url === '/fehler') finish.reject(new Error(body.toString()));
        else await sink(body, Number(url.slice('/bild/'.length)));
        response.end();
      } else if (url === '/film.json') {
        response.setHeader('content-type', 'application/json').end(JSON.stringify(film));
      } else {
        const match = /^\/szene\/(\w+)\/(\d+\.jpg)$/.exec(url);
        const [file, type] = match
          ? [path.join(sceneFolder(match[1]), match[2]), 'image/jpeg']
          : (files[url] ?? []);
        if (!file) return response.writeHead(404).end();
        response.setHeader('content-type', type).end(await readFile(file));
      }
    } catch (error) {
      finish.reject(error);
      response.writeHead(500).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-film-'));
  const stage = await electron.launch({
    args: [path.join(import.meta.dirname, 'stage.cjs'), `--user-data-dir=${profile}`],
    env: { ...process.env, FILM_URL: `http://127.0.0.1:${server.address().port}/film.html` },
  });
  try {
    await done;
  } finally {
    await stage.close();
    server.close();
    await rm(profile, { recursive: true, force: true });
  }
}

const font = (name) =>
  path.join(
    root,
    `node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`,
  );

/** Startet ffmpeg und wartet am Ende, bis die Datei fertig ist. */
function encoder(args) {
  const child = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], {
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  const closed = once(child, 'close');
  return {
    async write(image, count) {
      for (let index = 0; index < count; index++) {
        if (!child.stdin.write(image)) await once(child.stdin, 'drain');
      }
    },
    async end() {
      child.stdin.end();
      const [code] = await closed;
      if (code !== 0) throw new Error(`ffmpeg endete mit ${code}`);
    },
  };
}

if (!values.render) {
  for (const name of only ?? Object.keys(SCENES)) await recordScene(name);
}
const scenes = [];
for (const name of Object.keys(SCENES)) {
  const file = path.join(sceneFolder(name), 'szene.json');
  if (!existsSync(file)) {
    console.error(`Für den Film fehlt noch die Szene „${name}“.`);
    process.exit(1);
  }
  scenes.push({ name, ...JSON.parse(await readFile(file, 'utf8')) });
}

if (values.stills) {
  const times = values.stills.split(',').map(Number);
  let index = 0;
  await render(scenes, times, async (image) => {
    const file = path.join(outDir, `bild-${language}-${times[index++]}.jpg`);
    await writeFile(file, image);
  });
} else {
  const target = path.join(outDir, `mycel-demo-${language}.mp4`);
  const video = encoder([
    ...FFMPEG_INPUT,
    ...['-vf', FFMPEG_COLOR, '-c:v', 'libx264', '-preset', 'slow', '-crf', '20'],
    ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
    ...['-color_range', 'tv', '-movflags', '+faststart', target],
  ]);
  let frames = 0;
  await render(scenes, null, async (image, count) => {
    frames += count;
    await video.write(image, count);
  });
  await video.end();
  // Als Vorschaubild der fertige Titel, wie er kurz vor der ersten Szene steht.
  await render(scenes, [3.4], (image) => writeFile(target.replace(/mp4$/, 'jpg'), image));
  const megabytes = ((await stat(target)).size / 1024 / 1024).toFixed(1);
  console.log(`${path.relative(root, target)}: ${(frames / FPS).toFixed(1)} s, ${megabytes} MB`);
}

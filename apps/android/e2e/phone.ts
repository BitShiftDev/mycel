import { test as base, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { HostProcess } from '../test/host-process';

const site = path.resolve(__dirname, '../../../dist/android-site');

/**
 * Die Android-App ohne Android: dieselbe Oberfläche in Chromium mit Maß und Fingern eines Handys,
 * dahinter derselbe Java-Code als eigener Prozess.
 */
export class Phone {
  private constructor(
    readonly page: Page,
    readonly host: HostProcess,
    /** Fehler aus der Konsole der Seite. */
    readonly errors: string[],
  ) {}

  /** `profile` ist der Ordner der App auf dem Gerät und übersteht einen Neustart. */
  static async start(
    context: BrowserContext,
    profile: string,
    env: Readonly<Record<string, string>> = {},
  ): Promise<Phone> {
    const host = await HostProcess.start({
      profile,
      site,
      env: { MYCEL_LANGUAGE: 'de', GIT_CONFIG_GLOBAL: '/dev/null', ...env },
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      // Nach dem Symbol für den Tab fragt nur der Browser der Tests.
      if (message.location().url.endsWith('/favicon.ico')) return;
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.exposeFunction('mycelNativeCall', host.call.bind(host));
    await page.addInitScript(() => {
      const scope = globalThis as unknown as Record<string, unknown>;
      const call = scope['mycelNativeCall'] as (...args: unknown[]) => void;
      scope['MycelNative'] = { call: (...args: unknown[]) => call(...args) };
    });
    // Gebündelt wie in `MainActivity.send`.
    let waiting: string[] = [];
    host.onMessage = (json) => {
      waiting.push(json);
      if (waiting.length > 1) return;
      setImmediate(() => {
        const messages = `mycelReceive([${waiting.join(',')}])`;
        waiting = [];
        page.evaluate(messages).catch(() => undefined);
      });
    };
    await page.goto(`http://127.0.0.1:${host.port}/`);
    return new Phone(page, host, errors);
  }

  /** Wählt den Ordner im Dialog von Android und wartet, bis der Vault offen ist. */
  async openVault(folder: string): Promise<void> {
    this.host.choose(folder);
    await this.page.getByRole('button', { name: /^Vault öffnen/ }).click();
    await this.page.locator('.workspace > .mod-root').waitFor();
  }

  /** Zieht eine Seitenleiste auf, falls sie zu ist. */
  async openDrawer(side: 'left' | 'right'): Promise<Locator> {
    const drawer = this.page.locator(`.workspace > .mod-${side}-split`);
    if (await drawer.evaluate((el) => el.classList.contains('is-sidedock-collapsed'))) {
      const done = this.page.locator('.mycel-format-toolbar-done:visible');
      if (await done.count()) await done.tap();
      await this.page.locator(`.mycel-phone-bar-button.mod-${side}`).tap();
      await drawer.waitFor();
    }
    return drawer;
  }

  /** Eine Zeile im Dateibaum; dafür muss die linke Seitenleiste offen sein. */
  row(file: string): Locator {
    return this.page.locator(`.nav-files-container [data-path="${file}"]`);
  }

  async openNote(file: string): Promise<void> {
    await this.openDrawer('left');
    await this.row(file).tap();
  }

  /** Hält den Finger auf ein Element, wie Playwright es nicht anbietet. */
  async longPress(target: Locator): Promise<void> {
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    const touch = { x: box.x + Math.min(box.width / 2, 60), y: box.y + box.height / 2 };
    const session = await this.page.context().newCDPSession(this.page);
    const send = (type: 'touchStart' | 'touchEnd', touchPoints: (typeof touch)[]) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [touch]);
    await this.page.waitForTimeout(650);
    await send('touchEnd', []);
    await session.detach();
  }

  /** Das Menü einer Datei, danach der Eintrag mit diesem Namen. */
  async fileMenu(file: string, item: string): Promise<void> {
    await this.openDrawer('left');
    await this.longPress(this.row(file));
    await this.page.locator('.menu-item', { hasText: item }).tap();
  }

  /** Wie Android eine App beendet: ohne Vorwarnung, nur das Profil bleibt. */
  async kill(): Promise<void> {
    this.host.stop();
    await this.page.close({ runBeforeUnload: false });
  }

  /** Was die Oberfläche von Android wollte, etwa `openUrl`. */
  asked(op: string): string[] {
    return this.host.events.filter(([name]) => name === `test:${op}`).map(([, value]) => value!);
  }
}

interface PhoneFixtures {
  /** Wie groß Schrift in den Einstellungen von Android steht. */
  readonly fontScale: number;
  readonly files: Readonly<Record<string, string | Uint8Array>>;
  readonly folder: string;
  readonly vault: string;
  readonly profile: string;
  /** Mycel mit geöffnetem Vault. */
  readonly phone: Phone;
}

export const test = base.extend<PhoneFixtures>({
  fontScale: [1, { option: true }],
  files: [{ 'Start.md': '# Start\n\nHallo vom Handy.\n' }, { option: true }],
  // eslint-disable-next-line no-empty-pattern
  folder: async ({}, use) => {
    const folder = await mkdtemp(path.join(tmpdir(), 'mycel-phone-'));
    await use(folder);
    await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  },
  vault: async ({ folder, files }, use) => {
    const vault = path.join(folder, 'Notizen');
    for (const [name, data] of Object.entries({
      '.mycel/appearance.json': '{"design":"mycel"}',
      ...files,
    })) {
      await mkdir(path.dirname(path.join(vault, name)), { recursive: true });
      await writeFile(path.join(vault, name), data);
    }
    await use(vault);
  },
  profile: async ({ folder }, use) => use(path.join(folder, 'profil')),
  phone: async ({ context, vault, profile, fontScale }, use) => {
    const phone = await Phone.start(context, profile, { MYCEL_FONT_SCALE: String(fontScale) });
    await phone.openVault(vault);
    await use(phone);
    phone.host.stop();
  },
});

export { expect } from '@playwright/test';

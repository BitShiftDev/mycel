import type { ElectronApplication, Page } from '@playwright/test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

const DAY = 24 * 60 * 60 * 1000;

/** Drei Vaults in der Liste, deren Ordner fehlen: Die Startseite bleibt mit Meldung und Liste. */
const VAULTS = ['Pilzzucht', 'Studium', 'Archiv'].map((name, index) => ({
  path: path.join(tmpdir(), 'mycel-e2e-welcome-fehlt', name),
  name,
  openedAt: Date.now() - (index + 1) * DAY,
}));

async function startWithRecentList(env: Record<string, string> = {}): Promise<{
  app: ElectronApplication;
  window: Page;
  profile: string;
}> {
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-welcome-profile-'));
  await writeFile(
    path.join(profile, 'vaults.json'),
    JSON.stringify({ version: 1, vaults: VAULTS }),
    'utf8',
  );
  const app = await launchMycel(profile, env);
  const window = await app.firstWindow();
  await expect(window.locator('.mycel-recent-name')).toHaveCount(VAULTS.length);
  return { app, window, profile };
}

/** Löst im Renderer das `focus`-Ereignis des Fensters aus (die E2E-Konfiguration kennt kein DOM). */
async function focusWindow(window: Page): Promise<void> {
  await window.evaluate(() => {
    const page = globalThis as unknown as {
      dispatchEvent(event: unknown): void;
      Event: new (type: string) => unknown;
    };
    page.dispatchEvent(new page.Event('focus'));
  });
}

async function storedNames(profile: string): Promise<string[]> {
  const file = JSON.parse(await readFile(path.join(profile, 'vaults.json'), 'utf8')) as {
    vaults: { name: string }[];
  };
  return file.vaults.map((vault) => vault.name);
}

test('die Liste zeigt den jüngsten Vault als Karte und legt den Fokus darauf', async () => {
  const { app, window, profile } = await startWithRecentList();
  try {
    const items = window.locator('.mycel-recent-item');
    await expect(items.first()).toHaveClass(/is-latest/);
    await expect(items.first().locator('.mycel-recent-path')).toContainText('Pilzzucht');
    await expect(items.first().locator('.mycel-recent-time')).toHaveText('gestern');
    await expect(items.first().locator('.mycel-vault-avatar')).toHaveText('P');
    await expect(window.locator('.mycel-recent-open').first()).toBeFocused();
    // Der Avatar nimmt eine Farbrolle, nie einen festen Wert.
    const tint = await items
      .first()
      .locator('.mycel-vault-avatar')
      .evaluate((el) => (el as HTMLElement).style.getPropertyValue('--mycel-avatar-tint'));
    expect(tint).toMatch(/^var\(--mycel-vault-tint-[1-6]\)$/);
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('Entfernen läuft sofort, „Rückgängig“ setzt den Eintrag an seinen Platz zurück', async () => {
  const { app, window, profile } = await startWithRecentList();
  try {
    const names = window.locator('.mycel-recent-name');
    await window.getByRole('button', { name: '„Studium“ aus der Liste entfernen' }).click();
    await expect(names).toHaveText(['Pilzzucht', 'Archiv']);
    expect(await storedNames(profile)).toEqual(['Pilzzucht', 'Archiv']);

    const notice = window.locator('.notice', { hasText: '„Studium“ aus der Liste entfernt' });
    await notice.getByRole('button', { name: 'Rückgängig' }).click();

    await expect(names).toHaveText(['Pilzzucht', 'Studium', 'Archiv']);
    expect(await storedNames(profile)).toEqual(['Pilzzucht', 'Studium', 'Archiv']);
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('die Liste lässt sich mit Pfeiltasten durchgehen und mit Entf aufräumen', async () => {
  const { app, window, profile } = await startWithRecentList();
  try {
    const rows = window.locator('.mycel-recent-open');
    await expect(rows.first()).toBeFocused();

    await window.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toBeFocused();
    await expect(rows.nth(1)).toHaveAttribute('tabindex', '0');
    await expect(rows.first()).toHaveAttribute('tabindex', '-1');

    await window.keyboard.press('Delete');
    await expect(window.locator('.mycel-recent-name')).toHaveText(['Pilzzucht', 'Archiv']);
    // Der Fokus geht an den Nachbarn, statt verloren zu gehen.
    await expect(rows.nth(1)).toBeFocused();
    await expect(rows.nth(1)).toContainText('Archiv');
    expect(await storedNames(profile)).toEqual(['Pilzzucht', 'Archiv']);
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('der Erststart erklärt beide Einstiege als Karten und nennt vier Argumente', async ({
  app,
  window,
}) => {
  // Der Dialog antwortet „abgebrochen“ und merkt sich, womit er gerufen wurde.
  await app.evaluate(({ dialog }) => {
    const calls: { title?: string }[] = [];
    (globalThis as { __dialogCalls?: typeof calls }).__dialogCalls = calls;
    dialog.showOpenDialog = (async (...args: unknown[]) => {
      calls.push(args.at(-1) as { title?: string });
      return { canceled: true, filePaths: [] };
    }) as never;
  });

  const cards = window.locator('.mycel-welcome-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText('Ein Ordner mit Markdown-Dateien');
  await expect(cards.nth(1)).toContainText('Legt einen leeren Ordner an.');
  // Jede Karte zeigt ihr Icon, jede Zeile der Leiste ebenfalls.
  await expect(window.locator('.mycel-welcome-card-icon svg')).toHaveCount(2);
  const facts = window.locator('.mycel-welcome-facts li');
  await expect(facts).toHaveText([
    'Reines Markdown, die Dateien bleiben deine',
    'Kompatibel mit Obsidian-Plugins',
    'Graph und Canvas eingebaut',
    'Läuft lokal, auch ohne Netz',
  ]);
  await expect(window.locator('.mycel-welcome-facts svg')).toHaveCount(4);
  // Die erste Karte trägt den Akzent, nur über Rollen (nie ein fester Wert).
  await expect(cards.nth(0)).toHaveClass(/mod-cta/);

  await cards.nth(0).click();
  await cards.nth(1).click();
  const titles = await app.evaluate(() =>
    (globalThis as { __dialogCalls?: { title?: string }[] }).__dialogCalls?.map((c) => c.title),
  );
  expect(titles).toHaveLength(2);
  expect(titles?.[0]).not.toBe(titles?.[1]);
  // Abgebrochene Dialoge lassen die Startseite stehen.
  await expect(cards).toHaveCount(2);
});

test('mit Vault-Liste bleiben zwei kleine Einstiege neben der Liste, ohne Karten und Leiste', async () => {
  const { app, window, profile } = await startWithRecentList();
  try {
    await expect(window.locator('.mycel-welcome-actions button')).toHaveText([
      'Vault öffnen …',
      'Neuen Vault anlegen …',
    ]);
    await expect(window.locator('.mycel-welcome-card')).toHaveCount(0);
    await expect(window.locator('.mycel-welcome-facts')).toHaveCount(0);
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('breit stehen Kopf und Liste nebeneinander, schmal übereinander', async () => {
  const { app, window, profile } = await startWithRecentList();
  try {
    const place = () =>
      window.evaluate(() => {
        const hero = document.querySelector('.mycel-welcome-hero')!.getBoundingClientRect();
        const list = document.querySelector('.mycel-recent')!.getBoundingClientRect();
        return { sideBySide: list.left >= hero.right, below: list.top >= hero.bottom };
      });
    await expect.poll(place).toMatchObject({ sideBySide: true });
    // Die Breite der Abfrage zählt in CSS-Pixeln: Vergrößern verengt das Fenster, ohne dass der
    // Fenstermanager ein Wort mitreden kann (setSize setzen manche nicht um).
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.webContents.setZoomFactor(2),
    );
    await expect.poll(place).toMatchObject({ sideBySide: false, below: true });
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('eine Karte mit fehlendem Ordner ist ausgegraut, öffnet nichts und lässt sich entfernen', async () => {
  const { app, window, profile } = await startWithRecentList();
  try {
    const card = window.locator('.mycel-recent-item').first();
    await expect(card).toHaveClass(/is-missing/);
    await expect(card.locator('.mycel-recent-problem')).toHaveText(
      'Ordner nicht gefunden. Entfernen oder den Ordner wieder bereitstellen.',
    );
    // Ausgegraut: Avatar blasser, aber der Hinweis bleibt voll lesbar.
    const opacities = await card.evaluate((el) => ({
      avatar: getComputedStyle(el.querySelector('.mycel-vault-avatar')!).opacity,
      problem: getComputedStyle(el.querySelector('.mycel-recent-problem')!).opacity,
    }));
    expect(Number(opacities.avatar)).toBeLessThan(1);
    expect(opacities.problem).toBe('1');
    // „Entfernen“ steht mit Beschriftung da, ohne dass man die Karte überfahren muss.
    const forget = card.getByRole('button', { name: /aus der Liste entfernen/ });
    await expect(forget).toContainText('Entfernen');
    await expect(forget).toHaveCSS('opacity', '1');

    // Ein Klick öffnet nichts: kein Banner, nichts „wird geöffnet“, die Seite bleibt. Playwright
    // sieht `aria-disabled` als gesperrt, deshalb `force`: Es soll der echte Klick ankommen.
    await expect(card.locator('.mycel-recent-open')).toHaveAttribute('aria-disabled', 'true');
    await card.locator('.mycel-recent-open').click({ force: true });
    await expect(window.getByRole('alert')).toHaveCount(0);
    await expect(window.locator('.mycel-recent-opening')).toHaveCount(0);
    await expect(window.locator('.mod-left-split')).toHaveCount(0);

    await forget.click();
    await expect(window.locator('.mycel-recent-name')).toHaveText(['Studium', 'Archiv']);
    await window
      .locator('.notice', { hasText: 'aus der Liste entfernt' })
      .getByRole('button', { name: 'Rückgängig' })
      .click();
    await expect(window.locator('.mycel-recent-name')).toHaveText([
      'Pilzzucht',
      'Studium',
      'Archiv',
    ]);
    await expect(window.locator('.mycel-recent-item').first()).toHaveClass(/is-missing/);
    // „exists“ ist nie in der Datei gelandet.
    expect(await readFile(path.join(profile, 'vaults.json'), 'utf8')).not.toContain('exists');
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('kehrt ein Ordner zurück, liest die Liste beim Fokus neu und die Karte wird wieder offen', async () => {
  const { app, window, profile } = await startWithRecentList();
  try {
    const first = window.locator('.mycel-recent-item').first();
    await expect(first).toHaveClass(/is-missing/);

    await mkdir(VAULTS[0]!.path, { recursive: true });
    try {
      await focusWindow(window);
      await expect(first).not.toHaveClass(/is-missing/);
      await expect(first.locator('.mycel-recent-problem')).toHaveCount(0);
      await expect(first.locator('.mycel-recent-cta')).toContainText('Öffnen');
      await expect(window.locator('.mycel-recent-item.is-missing')).toHaveCount(2);

      // … und verschwindet er wieder, wird die Karte beim nächsten Fokus wieder gesperrt.
      await rm(VAULTS[0]!.path, { recursive: true, force: true });
      await focusWindow(window);
      await expect(first).toHaveClass(/is-missing/);
    } finally {
      await rm(path.dirname(VAULTS[0]!.path), { recursive: true, force: true });
    }
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});

/**
 * Bauplan 9.1, Punkt 8: Beim Start zeigt die Seite sofort Titel und die Karte des Vaults, der
 * aufgeht. Um den Zwischenzustand zu sehen, verzögert der Test die Antworten des Main-Prozesses
 * und lädt die Seite neu.
 */
test('beim Start zeigt die Seite erst einen Platzhalter, dann die Karte des Vaults, der aufgeht', async () => {
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-welcome-startvault-'));
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-welcome-startprofile-'));
  try {
    await writeFile(path.join(vault, 'Notiz.md'), 'Notiz');
    await writeFile(
      path.join(profile, 'vaults.json'),
      JSON.stringify({
        version: 1,
        vaults: [{ path: vault, name: path.basename(vault), openedAt: Date.now() }],
      }),
    );
    const app = await launchMycel(profile);
    const window = await app.firstWindow();
    await expect(window.locator('.mod-left-split [data-path="Notiz.md"]')).toBeVisible();

    await app.evaluate(({ ipcMain }) => {
      // Die Handler hängen in einer Tabelle von Electron; ein Test darf sie umhüllen.
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, Function> })
        ._invokeHandlers;
      for (const [channel, delay] of [
        ['mycel:vault:recent', 1500],
        ['mycel:vault:open', 1500],
      ] as const) {
        const original = handlers.get(channel)!;
        handlers.set(channel, async (...args: unknown[]) => {
          await new Promise((resolve) => setTimeout(resolve, delay));
          return original(...args);
        });
      }
    });
    await window.reload();

    const name = path.basename(vault);
    // 1. Die Liste ist noch nicht da: ein ruhiger Platzhalter ohne Namen.
    await expect(window.locator('h1')).toHaveText('Mycel');
    await expect(window.locator('.mycel-recent-item.is-placeholder')).toBeVisible();
    await expect(window.locator('.mycel-recent-name')).toHaveText(['']);
    await expect(window.locator('.mycel-welcome-actions')).toHaveCount(0);
    // 2. Der Name ist bekannt, der Vault geht auf: nur seine Karte, mit Zustand.
    const card = window.locator('.mycel-recent-item.is-opening');
    await expect(card.locator('.mycel-recent-name')).toHaveText(name);
    await expect(card).toContainText('Wird geöffnet …');
    await expect(window.getByRole('status')).toHaveText(`„${name}“ wird geöffnet …`);
    await expect(window.locator('.mycel-recent-item')).toHaveCount(1);
    await expect(window.locator('.mycel-welcome-actions')).toHaveCount(0);
    // 3. Danach der Vault.
    await expect(window.locator('.mod-left-split [data-path="Notiz.md"]')).toBeVisible();
    await expect(window.locator('.mycel-empty-state')).toHaveCount(0);
    await app.close();
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(profile, { recursive: true, force: true });
  }
});

test.describe('auf Englisch', () => {
  /** Umlaute, deutsche Anführungszeichen und Wörter, die im Englischen nicht vorkommen. */
  const GERMAN = /[äöüßÄÖÜ„]|\b(?:der|und|nicht|wird|Ordner|Vor|Entfernen|gestern)\b/;

  /** Alles, was die Seite sagt: sichtbarer Text, Tooltips und Beschriftungen für Screenreader. */
  const said = (window: Page): Promise<string> =>
    window
      .locator('.app-container')
      .evaluate((root) =>
        [
          root.textContent,
          ...[...root.querySelectorAll('[title], [aria-label]')].flatMap((el) => [
            el.getAttribute('title'),
            el.getAttribute('aria-label'),
          ]),
        ].join('\n'),
      );

  test('steht der Erststart ganz auf Englisch', async () => {
    const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-welcome-profile-'));
    const app = await launchMycel(profile, { MYCEL_LANGUAGE: 'en' });
    try {
      const window = await app.firstWindow();
      await expect(window.locator('.mycel-welcome-card-title')).toHaveText([
        'Open vault …',
        'Create new vault …',
      ]);
      await expect(window.locator('html')).toHaveAttribute('lang', 'en');
      expect(await said(window)).not.toMatch(GERMAN);
      // Die Sprache gilt auch nach dem Neuladen des Fensters.
      await window.reload();
      await expect(window.locator('.mycel-welcome-card-title').first()).toHaveText('Open vault …');
    } finally {
      await app.close();
      await rm(profile, { recursive: true, force: true });
    }
  });

  test('stehen Liste, Zeitangaben und Hinweise auf Englisch', async () => {
    const { app, window, profile } = await startWithRecentList({ MYCEL_LANGUAGE: 'en' });
    try {
      await expect(window.locator('.mycel-recent-time').first()).toHaveText('yesterday');
      await expect(window.locator('.mycel-recent-problem').first()).toContainText(
        'Folder not found.',
      );
      expect(await said(window)).not.toMatch(GERMAN);

      await window.getByRole('button', { name: 'Remove “Studium” from the list' }).click();
      const notice = window.locator('.notice', { hasText: 'Removed “Studium” from the list.' });
      await notice.getByRole('button', { name: 'Undo' }).click();
      await expect(window.locator('.mycel-recent-name')).toHaveText([
        'Pilzzucht',
        'Studium',
        'Archiv',
      ]);
    } finally {
      await app.close();
      await rm(profile, { recursive: true, force: true });
    }
  });
});

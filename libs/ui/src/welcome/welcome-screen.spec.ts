import { inputBinding, outputBinding, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DESIGN_CLASS } from '@mycel/api-v2';
import type { OwnProfile, RecentVault } from '@mycel/core';
import { PROFILE_TEMPLATES } from '@mycel/i18n';
import { WelcomeScreen } from './welcome-screen';

const DAY = 24 * 60 * 60 * 1000;

function vault(name: string, daysAgo: number): RecentVault {
  return { path: `/home/timo/Notizen/${name}`, name, openedAt: Date.now() - daysAgo * DAY };
}

async function setup(
  initial: RecentVault[] = [],
  options: { starting?: boolean; saved?: OwnProfile[]; profile?: string } = {},
) {
  const recent = signal<readonly RecentVault[]>(initial);
  const starting = signal(options.starting ?? false);
  const opening = signal(false);
  const openingPath = signal<string | null>(null);
  const events: string[] = [];
  const fixture = TestBed.createComponent(WelcomeScreen, {
    bindings: [
      inputBinding('recent', recent),
      inputBinding('starting', starting),
      inputBinding('opening', opening),
      inputBinding('openingPath', openingPath),
      inputBinding('canOpen', () => true),
      inputBinding('homeDir', () => '/home/timo'),
      inputBinding('savedProfiles', () => options.saved ?? []),
      inputBinding('profile', () => options.profile ?? null),
      outputBinding('open', () => events.push('open')),
      outputBinding<string | undefined>('create', (profile) =>
        events.push(['create', profile].filter(Boolean).join(' ')),
      ),
      outputBinding<string>('openRecent', (path) => events.push(`openRecent ${path}`)),
      outputBinding<string>('forget', (path) => events.push(`forget ${path}`)),
      outputBinding<string>('chooseProfile', (profile) => events.push(`profile ${profile}`)),
      outputBinding('refresh', () => events.push('refresh')),
    ],
  });
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    root,
    recent,
    starting,
    opening,
    openingPath,
    events,
    fixture,
    rows: () => [...root.querySelectorAll<HTMLButtonElement>('.mycel-recent-open')],
    names: () => [...root.querySelectorAll('.mycel-recent-name')].map((el) => el.textContent),
    destroy: () => fixture.nativeElement.remove(),
  };
}

function press(element: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event;
}

describe('WelcomeScreen', () => {
  it('uses the new design and follows the color scheme of the system', async () => {
    let dark = true;
    const listeners = new Set<(event: { matches: boolean }) => void>();
    const setDark = (value: boolean) => {
      dark = value;
      for (const listener of listeners) listener({ matches: value });
    };
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return dark;
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    try {
      const { fixture, destroy } = await setup();
      const { classList } = document.body;
      expect(classList).toContain(DESIGN_CLASS);
      expect(classList).toContain('theme-dark');

      setDark(false);
      expect(classList).toContain('theme-light');
      expect(classList).not.toContain('theme-dark');

      // Ist ein Vault offen, entscheidet dessen Darstellung.
      fixture.destroy();
      setDark(true);
      expect(classList).not.toContain('theme-dark');
      destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('asks what Mycel is for only as long as there is no vault', async () => {
    const { root, recent, events, fixture, destroy } = await setup();
    const choices = () => [
      ...root.querySelectorAll<HTMLInputElement>('.mycel-welcome-profiles input'),
    ];
    expect(choices().map(({ value, checked }) => [value, checked])).toEqual([
      ['study', true],
      ['work', false],
      ['blank', false],
    ]);
    choices()[1]!.click();
    expect(events).toEqual(['profile work']);
    recent.set([vault('Pilzzucht', 1)]);
    await fixture.whenStable();
    expect(choices()).toEqual([]);
    destroy();
  });

  describe('with templates saved on this device', () => {
    const sites: OwnProfile = {
      name: 'Baustellen',
      profile: {
        ...PROFILE_TEMPLATES.work,
        id: 'sites',
        terms: { area: ['Baustelle', 'Baustellen'] },
      },
    };
    const checked = (root: HTMLElement) =>
      root.querySelector<HTMLInputElement>('.mycel-welcome-profiles input:checked')?.value;

    it('offers them after the built-in ones and names their terms', async () => {
      const { root, events, destroy } = await setup([], { saved: [sites], profile: 'sites' });
      const last = root.querySelector('.mycel-welcome-profiles label:last-of-type')!;
      expect(last.querySelector('b')?.textContent).toBe('Baustellen');
      expect(last.querySelector('small')?.textContent).toBe('Baustellen, Besprechungen, Fristen');
      expect(checked(root)).toBe('sites');
      root.querySelectorAll<HTMLButtonElement>('.mycel-welcome-card')[1]!.click();
      expect(events).toEqual(['create']);
      destroy();
    });

    it('falls back to the default when the chosen one is gone', async () => {
      const { root, destroy } = await setup([], { profile: 'sites' });
      expect(checked(root)).toBe('study');
      destroy();
    });

    it('starts a new vault with one of them next to the list of vaults', async () => {
      const { root, events, destroy } = await setup([vault('Pilzzucht', 1)], { saved: [sites] });
      const buttons = [
        ...root.querySelectorAll<HTMLButtonElement>('.mycel-welcome-actions button'),
      ];
      expect(buttons.map(({ textContent }) => textContent?.trim())).toEqual([
        'Vault öffnen …',
        'Neuen Vault anlegen …',
        'Neuer Vault mit „Baustellen“ …',
      ]);
      buttons[2]!.click();
      expect(events).toEqual(['create sites']);
      destroy();
    });
  });

  it('is the main area of the window and a drag surface', async () => {
    const { root, destroy } = await setup();
    expect(root.classList).toContain('workspace-split');
    expect(root.classList).toContain('mod-root');
    expect(root.classList).toContain('mycel-welcome');
    destroy();
  });

  it('shows Myko waving at first, calm next to the list and thinking while a vault opens', async () => {
    const { root, recent, starting, opening, fixture, destroy } = await setup([], {
      starting: true,
    });
    const mascot = () => root.querySelector<HTMLImageElement>('.mycel-welcome-mascot')!;
    expect(mascot().getAttribute('alt')).toBe('');
    expect(mascot().getAttribute('src')).toMatch(/\/mascot\/myko-gross-denkt-animiert\.svg$/);

    starting.set(false);
    await fixture.whenStable();
    expect(mascot().dataset['mood']).toBe('winkt');
    expect(mascot().getAttribute('src')).toMatch(/\/mascot\/myko-gross-winkt-animiert\.svg$/);

    recent.set([vault('Pilzzucht', 1)]);
    await fixture.whenStable();
    expect(mascot().dataset['mood']).toBe('ruhig');

    opening.set(true);
    await fixture.whenStable();
    expect(mascot().dataset['mood']).toBe('denkt');
    destroy();
  });

  it('shows Myko standing still when the system asks for reduced motion', async () => {
    const listeners: ((event: MediaQueryListEvent) => void)[] = [];
    const query = {
      matches: true,
      addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.push(listener),
      removeEventListener: () => undefined,
    };
    vi.stubGlobal('matchMedia', (media: string) =>
      media === '(prefers-reduced-motion: reduce)' ? query : { ...query, matches: false },
    );
    try {
      const { root, fixture, destroy } = await setup();
      const mascot = () => root.querySelector<HTMLImageElement>('.mycel-welcome-mascot')!;
      expect(mascot().getAttribute('src')).toMatch(/\/mascot\/myko-gross-winkt\.svg$/);

      // Die Einstellung lässt sich ändern, während die Seite steht.
      listeners.forEach((listener) => listener({ matches: false } as MediaQueryListEvent));
      await fixture.whenStable();
      expect(mascot().getAttribute('src')).toMatch(/\/mascot\/myko-gross-winkt-animiert\.svg$/);
      destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('explains both entries as cards when there are no recent vaults', async () => {
    const { root, events, destroy } = await setup();

    expect(root.querySelector('.mycel-recent')).toBeNull();
    expect(root.querySelector('.mycel-welcome-tagline')?.textContent).toContain('Markdown-Dateien');
    const cards = [...root.querySelectorAll<HTMLButtonElement>('.mycel-welcome-actions button')];
    expect(cards.map((card) => card.classList.contains('mycel-welcome-card'))).toEqual([
      true,
      true,
    ]);
    expect(cards.map((card) => card.classList.contains('mod-cta'))).toEqual([true, false]);
    expect(
      cards.map((card) => card.querySelector('.mycel-welcome-card-title')?.textContent),
    ).toEqual(['Vault öffnen …', 'Neuen Vault anlegen …']);
    expect(cards[0]!.querySelector('.mycel-welcome-card-text')?.textContent).toContain(
      'Ordner mit Markdown-Dateien',
    );
    expect(cards[1]!.querySelector('.mycel-welcome-card-text')?.textContent).toContain(
      'leeren Ordner',
    );
    // Beide Karten tragen ein gezeichnetes Icon.
    expect(
      cards.map((card) => card.querySelector('.mycel-welcome-card-icon svg') !== null),
    ).toEqual([true, true]);

    cards[0]!.click();
    cards[1]!.click();
    expect(events).toEqual(['open', 'create']);
    destroy();
  });

  it('lists four arguments with an icon each instead of a grey hint when there are no vaults', async () => {
    const { root, destroy } = await setup();
    const facts = [...root.querySelectorAll('.mycel-welcome-facts li')];

    expect(facts.map((fact) => fact.textContent?.trim())).toEqual([
      'Reines Markdown, die Dateien bleiben deine',
      'Kompatibel mit Obsidian-Plugins',
      'Graph und Canvas eingebaut',
      'Läuft lokal, auch ohne Netz',
    ]);
    expect(facts.every((fact) => fact.querySelector('svg') !== null)).toBe(true);
    expect(root.querySelector('.mycel-welcome-hint')).toBeNull();
    destroy();
  });

  describe('while the last vault opens at the start', () => {
    it('shows a calm placeholder card of the same size while the name is still unknown', async () => {
      const { root, starting, fixture, destroy } = await setup([], { starting: true });

      expect(root.querySelector('h1')?.textContent).toBe('Mycel');
      const placeholder = root.querySelector('.mycel-recent-item.is-placeholder');
      expect(placeholder?.classList).toContain('is-latest');
      // Nichts Falsches und nichts, das ein Screenreader vorliest.
      expect(placeholder?.getAttribute('aria-hidden')).toBe('true');
      expect(placeholder?.textContent?.trim()).toBe('');
      expect(root.querySelector('.mycel-recent')?.classList).toContain('is-waiting');
      expect(root.querySelector('[role="status"]')?.textContent?.trim()).toBe('');
      expect(root.querySelector('.mycel-welcome-actions, .mycel-welcome-facts')).toBeNull();
      // Die Zeile unter dem Titel bleibt im Layout, nur unsichtbar.
      expect(root.querySelector('.mycel-welcome-tagline')?.classList).toContain('is-quiet');

      // Kein Vault zuletzt: Der Erststart ersetzt den Platzhalter.
      starting.set(false);
      await fixture.whenStable();
      expect(root.querySelector('.is-placeholder')).toBeNull();
      expect(root.querySelectorAll('.mycel-welcome-card')).toHaveLength(2);
      destroy();
    });

    it('names the vault that opens, and only that one, once the list is known', async () => {
      const { root, openingPath, opening, names, fixture, destroy } = await setup(
        [vault('Pilzzucht', 1), vault('Studium', 2)],
        { starting: true },
      );
      opening.set(true);
      openingPath.set('/home/timo/Notizen/Pilzzucht');
      await fixture.whenStable();

      expect(names()).toEqual(['Pilzzucht']);
      expect(root.querySelector('.is-placeholder')).toBeNull();
      expect(root.querySelector('.mycel-recent-item')?.classList).toContain('is-opening');
      expect(root.querySelector('.mycel-recent-opening')?.textContent).toContain('Wird geöffnet …');
      expect(root.querySelector('[role="status"]')?.textContent).toBe(
        '„Pilzzucht“ wird geöffnet …',
      );
      expect(root.querySelector('.mycel-recent-time')).toBeNull();
      expect(root.querySelector('.mycel-welcome-actions')).toBeNull();
      destroy();
    });

    it('opens the next vault’s card when the newest folder is gone, not the missing one', async () => {
      const { names, openingPath, opening, fixture, destroy } = await setup(
        [
          { ...vault('Weg', 1), exists: false },
          { ...vault('Da', 2), exists: true },
        ],
        { starting: true },
      );
      opening.set(true);
      openingPath.set('/home/timo/Notizen/Da');
      await fixture.whenStable();

      expect(names()).toEqual(['Da']);
      destroy();
    });

    it('shows the whole list after the start when nothing could be opened', async () => {
      const { root, starting, names, opening, fixture, destroy } = await setup(
        [{ ...vault('Weg', 1), exists: false }],
        { starting: true },
      );
      opening.set(false);
      starting.set(false);
      await fixture.whenStable();

      expect(names()).toEqual(['Weg']);
      expect(root.querySelector('.mycel-welcome-tagline')?.classList).not.toContain('is-quiet');
      expect(root.querySelector('.mycel-welcome-actions')).not.toBeNull();
      destroy();
    });
  });

  it('shows the latest vault as a card with name, short path and time, the rest as rows', async () => {
    const { root, names, rows, destroy } = await setup([
      vault('Pilzzucht', 2),
      vault('Studium', 40),
    ]);

    expect(names()).toEqual(['Pilzzucht', 'Studium']);
    const items = root.querySelectorAll('.mycel-recent-item');
    expect(items[0]!.classList).toContain('is-latest');
    expect(items[1]!.classList).not.toContain('is-latest');
    const latest = items[0]!;
    expect(latest.querySelector('.mycel-vault-avatar')?.textContent?.trim()).toBe('P');
    expect(latest.querySelector('.mycel-recent-path')?.textContent).toBe('~/Notizen/Pilzzucht');
    expect(latest.querySelector('.mycel-recent-time')?.textContent).toBe('vorgestern');
    expect(latest.querySelector('.mycel-recent-cta')?.textContent).toContain('Öffnen');
    expect(items[1]!.querySelector('.mycel-recent-cta')).toBeNull();
    expect(items[1]!.querySelector('.mycel-recent-time')?.textContent).toBe('letzten Monat');
    expect(rows()[0]!.title).toBe('/home/timo/Notizen/Pilzzucht');
    // Der Ton kommt aus einer Rolle, nie als fester Wert.
    expect(
      latest
        .querySelector<HTMLElement>('.mycel-vault-avatar')!
        .style.getPropertyValue('--mycel-avatar-tint'),
    ).toMatch(/^var\(--mycel-vault-tint-[1-6]\)$/);
    destroy();
  });

  it('keeps two small open buttons next to the list once vaults exist', async () => {
    const { root, destroy } = await setup([vault('A', 1)]);
    const buttons = [...root.querySelectorAll('.mycel-welcome-actions button')];

    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'Vault öffnen …',
      'Neuen Vault anlegen …',
    ]);
    expect(root.querySelector('.mod-cta')).toBeNull();
    expect(root.querySelector('.mycel-welcome-card')).toBeNull();
    expect(root.querySelector('.mycel-welcome-facts')).toBeNull();
    expect(root.querySelector('.mycel-welcome-hint')).toBeNull();
    expect(root.querySelector('.mycel-empty-state')?.classList).toContain('has-recent');
    destroy();
  });

  it('puts the focus on the latest vault at the start, so Enter opens it', async () => {
    const { rows, destroy } = await setup([vault('A', 1), vault('B', 2)]);

    expect(document.activeElement).toBe(rows()[0]);
    destroy();
  });

  it('opens a vault and drops it by click', async () => {
    const { root, events, rows, destroy } = await setup([vault('A', 1), vault('B', 2)]);

    rows()[1]!.click();
    root.querySelectorAll<HTMLButtonElement>('.mycel-recent-forget')[0]!.click();

    expect(events).toEqual(['openRecent /home/timo/Notizen/B', 'forget /home/timo/Notizen/A']);
    expect(root.querySelector('.mycel-recent-forget')?.getAttribute('aria-label')).toBe(
      '„A“ aus der Liste entfernen',
    );
    destroy();
  });

  describe('while the user opens a vault', () => {
    it('lets the opened card show the state and locks everything else', async () => {
      const { root, opening, openingPath, events, fixture, destroy } = await setup([
        vault('A', 1),
        vault('B', 2),
      ]);
      opening.set(true);
      openingPath.set('/home/timo/Notizen/B');
      await fixture.whenStable();

      const items = [...root.querySelectorAll<HTMLElement>('.mycel-recent-item')];
      expect(items.map((item) => item.classList.contains('is-opening'))).toEqual([false, true]);
      expect(items[1]!.querySelector('.mycel-recent-opening')).not.toBeNull();
      expect(items[1]!.querySelector('.mycel-recent-open')?.getAttribute('aria-busy')).toBe('true');
      expect(items[0]!.querySelector('.mycel-recent-opening')).toBeNull();
      expect(root.querySelector('[role="status"]')?.textContent).toContain('wird geöffnet');
      // Alles ist gesperrt, auch Entfernen; die Karten bleiben stehen.
      for (const button of root.querySelectorAll<HTMLButtonElement>('button')) {
        expect(button.disabled).toBe(true);
      }
      items[0]!.querySelector<HTMLButtonElement>('.mycel-recent-open')!.click();
      expect(events).toEqual([]);
      destroy();
    });

    it('shows a card for a folder chosen in the dialog that is not in the list yet', async () => {
      const { root, names, opening, openingPath, fixture, destroy } = await setup([vault('A', 1)]);
      opening.set(true);
      openingPath.set('/home/timo/Neu/Frisch');
      await fixture.whenStable();

      expect(names()).toEqual(['Frisch', 'A']);
      expect(root.querySelector('.mycel-recent-item')?.classList).toContain('is-opening');
      expect(root.querySelector('[role="status"]')?.textContent).toBe('„Frisch“ wird geöffnet …');
      destroy();
    });

    it('says nothing while the dialog is still open and no folder is chosen', async () => {
      const { root, opening, fixture, destroy } = await setup([vault('A', 1)]);
      opening.set(true);
      await fixture.whenStable();

      expect(root.querySelector('[role="status"]')?.textContent?.trim()).toBe('');
      expect(root.querySelector('.is-opening')).toBeNull();
      expect(root.querySelector<HTMLButtonElement>('.mycel-recent-open')!.disabled).toBe(true);
      destroy();
    });
  });

  describe('a vault whose folder is gone', () => {
    const missing = (name: string, daysAgo: number): RecentVault => ({
      ...vault(name, daysAgo),
      exists: false,
    });

    it('is greyed out, says what is wrong and what to do, and offers “Entfernen”', async () => {
      const { root, destroy } = await setup([missing('Weg', 1), vault('Da', 2)]);
      const [gone, there] = [...root.querySelectorAll<HTMLElement>('.mycel-recent-item')];

      expect(gone!.classList).toContain('is-missing');
      expect(there!.classList).not.toContain('is-missing');
      const problem = gone!.querySelector('.mycel-recent-problem');
      expect(problem?.textContent).toBe(
        'Ordner nicht gefunden. Entfernen oder den Ordner wieder bereitstellen.',
      );
      expect(there!.querySelector('.mycel-recent-problem')).toBeNull();
      // Wer die Karte fokussiert, hört den Grund; sie ist nicht still „deaktiviert“.
      const open = gone!.querySelector('.mycel-recent-open')!;
      expect(open.getAttribute('aria-disabled')).toBe('true');
      expect(open.getAttribute('aria-describedby')).toBe(problem!.id);
      expect(open.hasAttribute('disabled')).toBe(false);
      // Entfernen trägt eine sichtbare Beschriftung nur an der Karte mit fehlendem Ordner.
      expect(gone!.querySelector('.mycel-recent-forget-label')?.textContent).toBe('Entfernen');
      expect(there!.querySelector('.mycel-recent-forget-label')).toBeNull();
      // Die Zeitangabe bleibt, ein Öffnen-Hinweis nicht.
      expect(gone!.querySelector('.mycel-recent-time')?.textContent).toBe('gestern');
      expect(gone!.querySelector('.mycel-recent-cta')).toBeNull();
      destroy();
    });

    it('does not open on click or Enter, but can be dropped', async () => {
      const { root, events, rows, destroy } = await setup([missing('Weg', 1)]);

      rows()[0]!.click();
      expect(events).toEqual([]);
      root.querySelector<HTMLButtonElement>('.mycel-recent-forget')!.click();
      expect(events).toEqual(['forget /home/timo/Notizen/Weg']);
      destroy();
    });

    it('can be dropped with the keyboard like any other card', async () => {
      const { events, rows, destroy } = await setup([missing('Weg', 1)]);

      press(rows()[0]!, 'Delete');

      expect(events).toEqual(['forget /home/timo/Notizen/Weg']);
      destroy();
    });

    it('leaves the first focus on the first card that can open', async () => {
      const { rows, destroy } = await setup([missing('Weg', 1), vault('Da', 2)]);

      expect(document.activeElement).toBe(rows()[1]);
      destroy();
    });

    it('takes the focus onto the only card even if it cannot open, so the keyboard reaches it', async () => {
      const { rows, destroy } = await setup([missing('Weg', 1)]);

      expect(document.activeElement).toBe(rows()[0]);
      destroy();
    });
  });

  describe('window focus', () => {
    it('asks for a fresh list, but not while a vault is opening', async () => {
      const { events, opening, fixture, destroy } = await setup([vault('A', 1)]);

      window.dispatchEvent(new Event('focus'));
      expect(events).toEqual(['refresh']);

      opening.set(true);
      await fixture.whenStable();
      window.dispatchEvent(new Event('focus'));
      expect(events).toEqual(['refresh']);
      destroy();
    });
  });

  describe('keyboard', () => {
    it('is one tab stop for the list; arrows move between vaults', async () => {
      const { root, rows, destroy } = await setup([vault('A', 1), vault('B', 2), vault('C', 3)]);
      const tabindexes = () => rows().map((row) => row.getAttribute('tabindex'));
      expect(tabindexes()).toEqual(['0', '-1', '-1']);

      press(rows()[0]!, 'ArrowDown');
      expect(document.activeElement).toBe(rows()[1]);
      await Promise.resolve();
      expect(root.querySelectorAll('.mycel-recent-open')[1]).toBe(document.activeElement);

      press(rows()[1]!, 'End');
      expect(document.activeElement).toBe(rows()[2]);
      press(rows()[2]!, 'ArrowDown');
      expect(document.activeElement).toBe(rows()[2]);
      press(rows()[2]!, 'Home');
      expect(document.activeElement).toBe(rows()[0]);
      press(rows()[0]!, 'ArrowUp');
      expect(document.activeElement).toBe(rows()[0]);
      destroy();
    });

    it('moves the tab stop with the focus', async () => {
      const { rows, fixture, destroy } = await setup([vault('A', 1), vault('B', 2)]);

      rows()[1]!.focus();
      await fixture.whenStable();

      expect(rows().map((row) => row.getAttribute('tabindex'))).toEqual(['-1', '0']);
      destroy();
    });

    it('reaches “remove” with the right arrow and comes back with the left arrow', async () => {
      const { root, rows, destroy } = await setup([vault('A', 1)]);
      const forget = root.querySelector<HTMLButtonElement>('.mycel-recent-forget')!;

      press(rows()[0]!, 'ArrowRight');
      expect(document.activeElement).toBe(forget);
      press(forget, 'ArrowLeft');
      expect(document.activeElement).toBe(rows()[0]);
      destroy();
    });

    it('removes with Delete and hands the focus to the next vault', async () => {
      const { recent, events, rows, fixture, destroy } = await setup([
        vault('A', 1),
        vault('B', 2),
        vault('C', 3),
      ]);
      rows()[1]!.focus();

      const event = press(rows()[1]!, 'Delete');
      expect(event.defaultPrevented).toBe(true);
      expect(events).toEqual(['forget /home/timo/Notizen/B']);
      // Der Besitzer der Liste nimmt den Eintrag heraus; erst dann kann der Fokus wandern.
      recent.update((list) => list.filter((entry) => entry.name !== 'B'));
      await fixture.whenStable();

      expect(rows().map((row) => row.dataset['path'])).toEqual([
        '/home/timo/Notizen/A',
        '/home/timo/Notizen/C',
      ]);
      expect(document.activeElement).toBe(rows()[1]);
      destroy();
    });

    it('moves the focus up when the last vault goes', async () => {
      const { recent, rows, fixture, destroy } = await setup([vault('A', 1), vault('B', 2)]);
      rows()[1]!.focus();

      press(rows()[1]!, 'Backspace');
      recent.set([vault('A', 1)]);
      await fixture.whenStable();

      expect(document.activeElement).toBe(rows()[0]);
      destroy();
    });
  });
});

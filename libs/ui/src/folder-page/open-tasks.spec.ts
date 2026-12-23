import { VaultConfig, type VaultFile } from '@mycel/core';
import { MemoryVaultAdapter } from '@mycel/api-v2';
import {
  dueDay,
  excludedTasks,
  groupTasks,
  isExcluded,
  shownTasks,
  taskText,
  withoutDay,
  type OpenTask,
} from './open-tasks';
import { TaskSettingTab } from './task-setting-tab';

const TODAY = '2026-12-23';

const files = new Map<string, VaultFile>();

function task(path: string, from: number, due: string | null = null): OpenTask {
  const file = files.get(path) ?? ({ path } as VaultFile);
  files.set(path, file);
  return { file, text: `${path} ${from}`, isStarted: false, due, people: [], from, to: from + 1 };
}

describe('taskText', () => {
  it('lässt Kästchen, Links und Auszeichnung weg', () => {
    expect(taskText('  - [ ] **Blatt** zu [[Hut|Hüten]] und [Myzel](a.md) ^t1\n    mehr')).toBe(
      'Blatt zu Hüten und Myzel',
    );
    expect(taskText('1. [ ] ==Lesen==')).toBe('Lesen');
  });
});

describe('dueDay', () => {
  it('liest das Datum am Anfang, hinter Zeichen und hinter „bis“', () => {
    expect(dueDay('2026-10-25 (So) · 35 min — Hut')).toBe('2026-10-25');
    expect(dueDay('Mo, 4.1.2027 abgeben')).toBe('2027-01-04');
    expect(dueDay('Blatt 3 📅 2026-12-24')).toBe('2026-12-24');
    expect(dueDay('Blatt 3 [due:: 2026-12-24]')).toBe('2026-12-24');
    expect(dueDay('Blatt 3 bis zum 24.12.2026 lösen')).toBe('2026-12-24');
    expect(dueDay('Blatt 3 (fällig: 2026-12-24)')).toBe('2026-12-24');
  });

  it('liest das Datum auch auf Englisch', () => {
    expect(dueDay('Thu, 2026-12-24 Worksheet 3')).toBe('2026-12-24');
    expect(dueDay('Worksheet 3 by 2026-12-24')).toBe('2026-12-24');
    expect(dueDay('Worksheet 3 (due on 2026-12-24)')).toBe('2026-12-24');
    expect(dueDay('Standby 2026-12-24')).toBeNull();
  });

  it('liest amerikanische und ausgeschriebene Daten nur auf Englisch', () => {
    for (const text of [
      '12/24/2026 Worksheet',
      'Worksheet by 12/24/2026',
      'Dec 24, 2026: Worksheet',
      'Worksheet due Thursday, December 24th, 2026',
      'Worksheet 📅 24 Dec 2026',
      'Worksheet until 24.12.2026',
    ]) {
      expect(dueDay(text, 'en')).toBe('2026-12-24');
    }
    expect(dueDay('Worksheet by 24/12/2026', 'en')).toBeNull();
    expect(dueDay('Read page 12/24/20261', 'en')).toBeNull();
    expect(dueDay('Notes from Dec 24, 2026', 'en')).toBeNull();
    expect(dueDay('12/24/2026 Blatt', 'de')).toBeNull();
    expect(withoutDay('Dec 24, 2026: Worksheet', 'en')).toBe('Worksheet');
  });

  it('übergeht andere Daten und unmögliche Tage', () => {
    expect(dueDay('Klausur vom 24.12.2025 rechnen')).toBeNull();
    expect(dueDay('2026-13-40 Hut')).toBeNull();
    expect(dueDay('Blatt 3 bis 31.02.2027')).toBeNull();
    expect(dueDay('2027-02-29 Hut')).toBeNull();
    expect(dueDay('2028-02-29 Hut')).toBe('2028-02-29');
    expect(dueDay('Hut')).toBeNull();
  });
});

describe('withoutDay', () => {
  it('lässt das Datum am Anfang weg, aber kein unmögliches', () => {
    expect(withoutDay('Mo, 4.1.2027: abgeben')).toBe('abgeben');
    expect(withoutDay('4.1.2027')).toBe('4.1.2027');
    expect(withoutDay('31.02.2027 abgeben')).toBe('31.02.2027 abgeben');
    expect(withoutDay('Hut bis 4.1.2027')).toBe('Hut bis 4.1.2027');
  });
});

describe('isExcluded', () => {
  it('trifft Namen am Anfang und mit / den Pfad', () => {
    expect(isExcluded('Uni/_Archiv/a.md', ['_archiv'])).toBe(true);
    expect(isExcluded('Uni/Probeklausur Mathe.md', ['Probeklausur'])).toBe(true);
    expect(isExcluded('Uni/Meine Probeklausur.md', ['Probeklausur'])).toBe(false);
    expect(isExcluded('Uni/Mathe/a.md', ['Uni/Mathe'])).toBe(true);
    expect(isExcluded('Uni/Mathematik/a.md', ['Uni/Mathe'])).toBe(false);
    expect(isExcluded('Uni/a.md', ['/Uni'])).toBe(true);
    expect(isExcluded('Alt/Uni/a.md', ['/Uni'])).toBe(false);
  });
});

describe('groupTasks und shownTasks', () => {
  it('stellt Überfälliges vor Heutiges und Kommendes, das Nächste zuerst', () => {
    const tasks = [
      task('a', 1),
      task('a', 2, '2027-01-04'),
      task('a', 3, TODAY),
      task('b', 1, '2026-12-01'),
      task('b', 2, '2026-12-20'),
      task('b', 3, '2026-12-24'),
    ];
    expect(
      groupTasks(tasks, TODAY).map(({ name, tasks }) => [name, tasks.map((t) => t.text)]),
    ).toEqual([
      ['Überfällig', ['b 2', 'b 1']],
      ['Heute', ['a 3']],
      ['Demnächst', ['b 3', 'a 2']],
      ['Ohne Datum', ['a 1']],
    ]);
  });

  it('nimmt ohne Datum je Notiz nur wenige und holt den Rest auf Wunsch', () => {
    const tasks = [...[1, 2, 3, 4, 5].map((from) => task('Liste', from)), task('Notiz', 1)];
    const groups = groupTasks(tasks, TODAY);
    const first = shownTasks(groups, 0);
    expect(first.groups[0]?.tasks.map(({ text }) => text)).toEqual([
      'Liste 1',
      'Liste 2',
      'Liste 3',
      'Notiz 1',
    ]);
    expect(first.more).toBe(2);
    expect(shownTasks(groups, 50).more).toBe(0);
  });
});

describe('TaskSettingTab', () => {
  it('zeigt die Voreinstellung und speichert Änderungen', async () => {
    const config = new VaultConfig(new MemoryVaultAdapter({}));
    await config.load();
    const tab = new TaskSettingTab(document, config);
    tab.display();
    const names = () =>
      [...tab.containerEl.querySelectorAll('.setting-item-name')]
        .slice(1)
        .map((el) => el.textContent);
    expect(names()).toEqual(['_Archiv', 'Feynman-Aufträge', 'Probeklausur']);
    tab.containerEl.querySelector('button')!.click();
    await vi.waitFor(() => expect(names()).toEqual(['Feynman-Aufträge', 'Probeklausur']));
    const inputEl = tab.containerEl.querySelector('input')!;
    inputEl.value = ' Uni/Alt ';
    inputEl.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    expect(excludedTasks(config)).toEqual(['Feynman-Aufträge', 'Probeklausur', 'Uni/Alt']);
    tab.hide();
  });
});

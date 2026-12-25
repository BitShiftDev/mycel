// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { ProfileRow } from './profile-row';

beforeEach(() => document.body.replaceChildren());

it('zeigt Vorlagen und eigene Profile und meldet eine andere Wahl', () => {
  const choose = vi.fn();
  const own = () => ({ choices: [{ id: 'baustellen', name: 'Baustellen' }], rejected: [] });
  new ProfileRow({ profile: 'baustellen', own, choose }).render(document.body);
  const selectEl = document.querySelector('select')!;
  expect([...selectEl.options].map(({ textContent }) => textContent)).toEqual([
    'Studium',
    'Arbeit',
    'Leer',
    'Baustellen',
  ]);
  expect(selectEl.value).toBe('baustellen');
  expect(document.querySelector('.mycel-profile-rejected')).toBeNull();
  selectEl.value = 'study';
  selectEl.dispatchEvent(new Event('change'));
  expect(choose).toHaveBeenCalledWith('study');
});

it('sagt zu einem Profil, das nicht geht, was in der Datei zu ändern ist', () => {
  const problems = [{ field: 'notes', message: 'Der Begriff fehlt.' }] as const;
  const own = () => ({ choices: [], rejected: [{ name: '<b>Bau</b>', problems }] });
  new ProfileRow({ profile: 'work', own, choose: vi.fn() }).render(document.body);
  const noteEl = document.querySelector('.mycel-profile-rejected')!;
  expect(noteEl.textContent).toContain('„<b>Bau</b>“');
  expect(noteEl.querySelector('li')!.textContent).toBe('notes Der Begriff fehlt.');
});

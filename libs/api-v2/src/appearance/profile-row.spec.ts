// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { ProfileRow } from './profile-row';

it('zeigt das Profil des Vaults und meldet eine andere Wahl', () => {
  const choose = vi.fn();
  new ProfileRow({ profile: 'work', choose }).render(document.body);
  const selectEl = document.querySelector('select')!;
  expect([...selectEl.options].map(({ textContent }) => textContent)).toEqual([
    'Studium',
    'Arbeit',
  ]);
  expect(selectEl.value).toBe('work');
  selectEl.value = 'study';
  selectEl.dispatchEvent(new Event('change'));
  expect(choose).toHaveBeenCalledWith('study');
});

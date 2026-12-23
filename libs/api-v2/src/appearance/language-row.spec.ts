// @vitest-environment jsdom
import type { LanguageState } from '@mycel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageRow, type LanguageControl } from './language-row';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function fakeControl(state: LanguageState) {
  return {
    status: vi.fn(async () => state),
    choose: vi.fn<LanguageControl['choose']>(async (choice) => ({
      choice,
      next: choice === 'system' ? 'de' : choice,
    })),
    restart: vi.fn(async () => undefined),
  };
}

async function setup(control: LanguageControl) {
  const row = new LanguageRow(control);
  row.render(document.body);
  const selectEl = document.querySelector('select') as HTMLSelectElement;
  const restartEl = document.querySelector('button') as HTMLButtonElement;
  const descEl = document.querySelector('.setting-item-description') as HTMLElement;
  const pick = (value: string) => {
    selectEl.value = value;
    selectEl.dispatchEvent(new Event('change'));
  };
  await vi.waitFor(() => expect(selectEl.disabled).toBe(false));
  return { row, selectEl, restartEl, descEl, pick };
}

describe('LanguageRow', () => {
  it('names every language in itself and shows the choice', async () => {
    const { selectEl, restartEl } = await setup(fakeControl({ choice: 'de', next: 'de' }));
    expect([...selectEl.options].map((option) => option.textContent)).toEqual([
      'Wie das System',
      'Deutsch',
      'English',
    ]);
    expect(selectEl.value).toBe('de');
    expect(restartEl.hidden).toBe(true);
  });

  it('offers a restart only while the running language differs', async () => {
    const control = fakeControl({ choice: 'de', next: 'de' });
    const { restartEl, descEl, pick } = await setup(control);
    pick('en');
    await vi.waitFor(() => expect(restartEl.hidden).toBe(false));
    expect(descEl.textContent).toContain('English');
    restartEl.click();
    expect(control.restart).toHaveBeenCalledOnce();

    pick('system');
    await vi.waitFor(() => expect(restartEl.hidden).toBe(true));
  });

  it('keeps the state when the tab draws itself again', async () => {
    const control = fakeControl({ choice: 'de', next: 'de' });
    const { row, restartEl, pick } = await setup(control);
    pick('en');
    await vi.waitFor(() => expect(restartEl.hidden).toBe(false));
    document.body.replaceChildren();
    row.render(document.body);
    expect(document.querySelector('select')?.value).toBe('en');
    expect(document.querySelector('button')?.hidden).toBe(false);
    expect(control.status).toHaveBeenCalledOnce();
  });

  it('returns to the old choice when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const control = fakeControl({ choice: 'de', next: 'de' });
    control.choose.mockRejectedValue(new Error('voll'));
    const { selectEl, pick } = await setup(control);
    pick('en');
    await vi.waitFor(() => expect(selectEl.value).toBe('de'));
  });
});

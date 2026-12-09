import type { MarkdownView } from '@mycel/api-v2';
import type { VaultFile } from '@mycel/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveErrorNotices } from './save-error-notices';

function fakeView(): MarkdownView & { save: ReturnType<typeof vi.fn> } {
  const contentEl = document.createElement('div');
  return { contentEl, save: vi.fn(async () => undefined) } as unknown as MarkdownView & {
    save: ReturnType<typeof vi.fn>;
  };
}

const file = { path: 'Ordner/Notiz.md', basename: 'Notiz' } as VaultFile;

// Andere Tests im selben Dokument können Hinweise hinterlassen haben.
beforeEach(() => document.body.replaceChildren());

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('saveErrorNotices', () => {
  it('meldet den Fehler einmal je Datei, mit „Erneut versuchen“', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const notify = saveErrorNotices();
    const view = fakeView();

    notify(new Error('EACCES: permission denied'), file, view);
    notify(new Error('EACCES: permission denied'), file, view);

    const notices = document.querySelectorAll('.notice');
    expect(notices).toHaveLength(1);
    expect(notices[0]?.textContent).toContain('„Notiz“ wurde nicht gespeichert.');
    notices[0]?.querySelector<HTMLButtonElement>('.notice-action')?.click();
    expect(view.save).toHaveBeenCalledTimes(1);

    // Ist der Hinweis weg, meldet der nächste Fehler sich wieder.
    notify(new Error('voll'), file, view);
    expect(document.querySelectorAll('.notice')).toHaveLength(1);
  });
});

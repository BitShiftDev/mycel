// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { showNotice } from './notice';

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('showNotice', () => {
  it('zeigt den Hinweis im Stapel und blendet ihn nach der Dauer aus', () => {
    vi.useFakeTimers();
    showNotice(document, 'Gespeichert', { duration: 1000 });
    expect(document.querySelector('.notice-container .notice-message')?.textContent).toBe(
      'Gespeichert',
    );
    vi.advanceTimersByTime(1000);
    expect(document.querySelector('.notice-container')).toBeNull();
  });

  it('führt die Aktion aus und blendet aus', () => {
    const run = vi.fn();
    showNotice(document, 'Entfernt', { action: { label: 'Rückgängig', run } });
    const button = document.querySelector<HTMLButtonElement>('.notice-action');
    expect(button?.textContent).toBe('Rückgängig');
    button?.click();
    expect(run).toHaveBeenCalledOnce();
    expect(document.querySelector('.notice')).toBeNull();
  });

  it('hält einen Hinweis mit Aktion, solange er den Fokus hat', () => {
    vi.useFakeTimers();
    const notice = showNotice(document, 'Entfernt', {
      duration: 1000,
      action: { label: 'Rückgängig', run: () => undefined },
    });
    notice.containerEl.dispatchEvent(new FocusEvent('focusin'));
    vi.advanceTimersByTime(5000);
    expect(notice.containerEl.isConnected).toBe(true);
    notice.containerEl.dispatchEvent(new FocusEvent('focusout'));
    vi.advanceTimersByTime(1000);
    expect(notice.containerEl.isConnected).toBe(false);
  });

  it('bleibt mit Dauer 0 bis zum Klick', () => {
    vi.useFakeTimers();
    const notice = showNotice(document, 'Fest', { duration: 0 });
    vi.advanceTimersByTime(60_000);
    expect(notice.containerEl.isConnected).toBe(true);
    notice.containerEl.click();
    expect(notice.containerEl.isConnected).toBe(false);
  });
});

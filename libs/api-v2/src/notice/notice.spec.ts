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

  it('stellt mit zwei Knöpfen eine Frage, die nur ein Knopf beantwortet', () => {
    const run = vi.fn();
    const later = vi.fn();
    const ask = () =>
      showNotice(document, 'Ansehen?', {
        duration: 0,
        action: { label: 'Ja', run },
        secondaryAction: { label: 'Nein', run: later },
      });
    const { containerEl } = ask();
    const buttons = [...containerEl.querySelectorAll<HTMLButtonElement>('.notice-action')];
    expect(buttons.map((button) => button.textContent)).toEqual(['Nein', 'Ja']);
    expect(buttons[0]?.classList).toContain('mod-secondary');

    containerEl.click();
    expect(containerEl.isConnected).toBe(true);
    buttons[0]?.click();
    expect(containerEl.isConnected).toBe(false);
    expect(later).toHaveBeenCalledOnce();
    expect(run).not.toHaveBeenCalled();
  });

  it('bleibt nach einem Knopf mit `keepOpen` stehen und schließt beim Klick daneben', () => {
    const run = vi.fn();
    const { containerEl } = showNotice(document, 'Neue Version', {
      duration: 0,
      action: { label: 'Herunterladen', run: () => undefined },
      secondaryAction: { label: 'Was ist neu', run, keepOpen: true },
    });
    containerEl.querySelector<HTMLButtonElement>('.mod-secondary')?.click();
    expect(run).toHaveBeenCalledOnce();
    expect(containerEl.isConnected).toBe(true);
    containerEl.click();
    expect(containerEl.isConnected).toBe(false);
  });

  it('gibt den Fokus nach dem Klick auf einen Knopf dorthin zurück, wo er vorher war', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    const { containerEl } = showNotice(document, 'Ansehen?', {
      duration: 0,
      action: { label: 'Ja', run: () => undefined },
      secondaryAction: { label: 'Nein', run: () => undefined },
    });
    const [no, yes] = containerEl.querySelectorAll<HTMLButtonElement>('.notice-action');
    no?.focus();
    yes?.focus();
    yes?.click();
    expect(containerEl.isConnected).toBe(false);
    expect(document.activeElement).toBe(input);
  });

  it('lässt den Fokus beim Ausblenden in Ruhe, wenn er nicht im Hinweis liegt', () => {
    const [first, second] = [document.createElement('input'), document.createElement('input')];
    document.body.append(first, second);
    first.focus();
    const notice = showNotice(document, 'Entfernt', {
      action: { label: 'Rückgängig', run: () => undefined },
    });
    notice.containerEl.querySelector('button')?.focus();
    second.focus();
    notice.hide();
    expect(document.activeElement).toBe(second);
  });

  it('setzt Myko klein und still vor den Text, ohne Pose keinen', () => {
    const plain = showNotice(document, 'Ohne');
    expect(plain.containerEl.querySelector('.mycel-mascot')).toBeNull();

    const notice = showNotice(document, 'Installiert', { mascot: 'freude' });
    const mascot = notice.containerEl.firstElementChild as HTMLImageElement;
    expect(mascot.classList).toContain('mycel-mascot');
    expect(mascot.dataset['pose']).toBe('freude');
    expect(mascot.width).toBe(22);
    expect(mascot.src).toMatch(/mascot\/myko-freude\.svg$/);
    expect(notice.messageEl.textContent).toBe('Installiert');
  });
});

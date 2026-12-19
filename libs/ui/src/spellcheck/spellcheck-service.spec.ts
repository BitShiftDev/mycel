import { describe, expect, it, vi } from 'vitest';
import { chromiumState, fakeControl } from './fake-control.testing';
import { SpellcheckService } from './spellcheck-service';

describe('SpellcheckService', () => {
  it('liest den Stand beim Start und gibt den Schalter an die Editoren weiter', async () => {
    const main = fakeControl(chromiumState({ enabled: false }));
    const apply = vi.fn();
    const service = new SpellcheckService(main.control, apply);
    expect(service.state).toBeNull();
    await service.start();
    expect(service.state?.enabled).toBe(false);
    expect(apply).toHaveBeenCalledWith(false);
  });

  it('abonniert vor dem Lesen, damit keine Meldung verloren geht', async () => {
    const main = fakeControl();
    const order: string[] = [];
    vi.mocked(main.control.onChanged).mockImplementationOnce(() => {
      order.push('abonniert');
      return () => undefined;
    });
    vi.mocked(main.control.status).mockImplementationOnce(async () => {
      order.push('gelesen');
      return main.state;
    });
    await new SpellcheckService(main.control, vi.fn()).start();
    expect(order).toEqual(['abonniert', 'gelesen']);
  });

  it('übernimmt Meldungen des Main-Prozesses und gibt sie an die Anzeige weiter', async () => {
    const main = fakeControl();
    const apply = vi.fn();
    const service = new SpellcheckService(main.control, apply);
    await service.start();
    const seen = vi.fn();
    service.onChange(seen);
    main.emit({ dictionaries: { 'de-DE': 'failed' } });
    expect(service.state?.dictionaries['de-DE']).toBe('failed');
    expect(seen).toHaveBeenCalledOnce();
    main.emit({ enabled: false });
    expect(apply).toHaveBeenLastCalledWith(false);
  });

  it('schaltet über den Main-Prozess und wendet die Antwort an', async () => {
    const main = fakeControl();
    const apply = vi.fn();
    const service = new SpellcheckService(main.control, apply);
    await service.start();
    await service.setEnabled(false);
    expect(main.control.setEnabled).toHaveBeenCalledWith(false);
    expect(apply).toHaveBeenLastCalledWith(false);
    expect(await service.toggle()).toBe(true);
    expect(apply).toHaveBeenLastCalledWith(true);
    expect(await service.toggle()).toBe(false);
  });

  it('liest beim Umschalten ohne Stand erst den Stand', async () => {
    const main = fakeControl(chromiumState({ enabled: false }));
    const service = new SpellcheckService(main.control, vi.fn());
    expect(await service.toggle()).toBe(true);
    expect(main.control.status).toHaveBeenCalled();
  });

  it('reicht Fehler des Main-Prozesses an den Aufrufer, ohne den Stand zu ändern', async () => {
    const main = fakeControl();
    const apply = vi.fn();
    const service = new SpellcheckService(main.control, apply);
    await service.start();
    apply.mockClear();
    await expect(service.setLanguages([])).rejects.toThrow('Mindestens eine Sprache');
    expect(service.state?.languages).toEqual(['de-DE']);
    expect(apply).not.toHaveBeenCalled();
  });

  it('führt Sprachen und Wörter über den Main-Prozess', async () => {
    const main = fakeControl();
    const service = new SpellcheckService(main.control, vi.fn());
    await service.start();
    await service.setLanguages(['de-DE', 'en-US']);
    expect(service.state?.languages).toEqual(['de-DE', 'en-US']);
    await service.addWord('Mycel');
    expect(service.state?.words).toEqual(['Mycel']);
    await service.removeWord('Mycel');
    expect(service.state?.words).toEqual([]);
  });

  it('hört nach dem Freigeben auf Meldungen und Antworten nicht mehr', async () => {
    const main = fakeControl();
    const apply = vi.fn();
    const service = new SpellcheckService(main.control, apply);
    await service.start();
    const seen = vi.fn();
    service.onChange(seen);
    service.dispose();
    expect(main.unsubscribe).toHaveBeenCalledOnce();
    apply.mockClear();
    await service.setEnabled(false);
    expect(apply).not.toHaveBeenCalled();
    expect(seen).not.toHaveBeenCalled();
  });

  it('abonniert nach dem Freigeben nicht mehr', async () => {
    const main = fakeControl();
    const service = new SpellcheckService(main.control, vi.fn());
    service.dispose();
    await service.start();
    expect(main.control.onChanged).not.toHaveBeenCalled();
  });

  it('übersteht eine Anzeige, die wirft', async () => {
    const main = fakeControl();
    const service = new SpellcheckService(main.control, vi.fn());
    await service.start();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const healthy = vi.fn();
    service.onChange(() => {
      throw new Error('kaputt');
    });
    service.onChange(healthy);
    main.emit({ enabled: false });
    expect(healthy).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

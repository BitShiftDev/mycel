// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { installDomExtensions } from './dom-extensions';

type WithInsert = HTMLElement & {
  onNodeInserted(listener: () => unknown, once?: boolean): () => void;
};

beforeAll(() => installDomExtensions(window as Window & typeof globalThis));
afterEach(() => document.body.replaceChildren());

const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('onNodeInserted', () => {
  it('meldet jedes Einhängen, auch über ein Elternelement, bis zum Abmelden', async () => {
    const parent = document.createElement('div');
    const el = parent.appendChild(document.createElement('span')) as unknown as WithInsert;
    const listener = vi.fn();
    const off = el.onNodeInserted(listener);
    document.body.append(document.createElement('p'));
    await flush();
    expect(listener).not.toHaveBeenCalled();

    document.body.append(parent);
    await flush();
    expect(listener).toHaveBeenCalledTimes(1);
    parent.remove();
    await flush();
    document.body.append(parent);
    await flush();
    expect(listener).toHaveBeenCalledTimes(2);

    off();
    off();
    parent.remove();
    document.body.append(parent);
    await flush();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('meldet mit once nur einmal; ein Fehler hält andere nicht auf', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const el = document.createElement('div') as unknown as WithInsert;
    const listener = vi.fn();
    el.onNodeInserted(() => {
      throw new Error('kaputt');
    }, true);
    const off = el.onNodeInserted(listener, true);
    document.body.append(el);
    await flush();
    el.remove();
    document.body.append(el);
    await flush();
    expect(listener).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledOnce();
    expect(off).not.toThrow();
    error.mockRestore();
  });
});

import { ErrorLog } from '@mycel/core';
import { describe, expect, it } from 'vitest';
import { captureErrors, type ErrorSourceWindow } from './capture-errors';

function fakeWindow(): ErrorSourceWindow & { output: unknown[][] } {
  const target = new EventTarget() as ErrorSourceWindow & { output: unknown[][] };
  const output: unknown[][] = [];
  Object.assign(target, { output, console: { error: (...args: unknown[]) => output.push(args) } });
  return target;
}

function errorEvent(error: unknown): Event {
  const event = new Event('error', { cancelable: true });
  Object.assign(event, { error, message: String(error) });
  return event;
}

describe('captureErrors', () => {
  it('logs console.error and still writes to the console', () => {
    const window = fakeWindow();
    const log = new ErrorLog();
    captureErrors(window, log);
    window.console.error('Speichern fehlgeschlagen:', new Error('voll'));
    expect(log.entries()[0]?.message).toMatch(/^Speichern fehlgeschlagen: Error: voll/);
    expect(window.output).toHaveLength(1);
  });

  it('logs uncaught errors and rejections once, even if logged again', () => {
    const window = fakeWindow();
    const log = new ErrorLog();
    captureErrors(window, log);
    const error = new TypeError('kaputt');
    window.dispatchEvent(errorEvent(error));
    window.console.error('ERROR', error);
    const rejection = new Event('unhandledrejection');
    Object.assign(rejection, { reason: 'abgelehnt' });
    window.dispatchEvent(rejection);
    expect(log.entries().map((entry) => entry.message.split('\n')[0])).toEqual([
      'TypeError: kaputt',
      'Nicht abgefangen (Promise): abgelehnt',
    ]);
  });

  it('skips events that others already handled', () => {
    const window = fakeWindow();
    const log = new ErrorLog();
    window.addEventListener('error', (event) => event.preventDefault());
    captureErrors(window, log);
    window.dispatchEvent(errorEvent('ResizeObserver loop limit exceeded'));
    expect(log.entries()).toEqual([]);
  });

  it('restores console.error on dispose', () => {
    const window = fakeWindow();
    const original = window.console.error;
    const log = new ErrorLog();
    captureErrors(window, log).dispose();
    expect(window.console.error).toBe(original);
    window.dispatchEvent(errorEvent(new Error('danach')));
    expect(log.entries()).toEqual([]);
  });
});

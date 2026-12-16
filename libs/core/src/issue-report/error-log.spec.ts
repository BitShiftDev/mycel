import { describe, expect, it } from 'vitest';
import { ErrorLog, formatLogArguments } from './error-log';

describe('ErrorLog', () => {
  it('keeps the newest entries up to the limit', () => {
    const log = new ErrorLog({ limit: 2 });
    log.add('a', 1);
    log.add('b', 2);
    log.add('c', 3);
    expect(log.entries().map((entry) => entry.message)).toEqual(['b', 'c']);
  });

  it('counts direct repetitions instead of adding them', () => {
    const log = new ErrorLog();
    log.add('x', 1);
    log.add('x', 2);
    log.add('y', 3);
    log.add('x', 4);
    expect(log.entries()).toEqual([
      { time: 1, message: 'x', count: 2 },
      { time: 3, message: 'y', count: 1 },
      { time: 4, message: 'x', count: 1 },
    ]);
  });

  it('shortens long messages', () => {
    const log = new ErrorLog({ maxLength: 20 });
    log.add('a'.repeat(50));
    expect(log.entries()[0]?.message).toBe(`${'a'.repeat(19)}…`);
  });
});

describe('formatLogArguments', () => {
  it('joins text, errors with a short stack and other values', () => {
    const error = new TypeError('kaputt');
    error.stack = [
      'TypeError: kaputt',
      ...Array.from({ length: 9 }, (_, i) => `    at f${i} (x.js)`),
    ].join('\n');
    const text = formatLogArguments(['Laden fehlgeschlagen:', error, { code: 1 }]);
    expect(text.split('\n')).toEqual([
      'Laden fehlgeschlagen: TypeError: kaputt',
      '    at f0 (x.js)',
      '    at f1 (x.js)',
      '    at f2 (x.js)',
      '    at f3 (x.js)',
      '    at f4 (x.js)',
      '    at f5 (x.js) {"code":1}',
    ]);
  });
});

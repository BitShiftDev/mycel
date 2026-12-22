import { describe, expect, it } from 'vitest';
import { plainText } from './event-text';

describe('plainText', () => {
  it('lässt auch dann kein Tag stehen, wenn erst das Entfernen eines anderen es ergibt', () => {
    expect(plainText('Raum <<b>script>3<<i>/script>')).toBe('Raum 3');
  });

  it('behält Text mit Kleiner-Zeichen, der kein Tag ist', () => {
    expect(plainText('3 < 5 und a &lt;b&gt;')).toBe('3 < 5 und a <b>');
  });
});

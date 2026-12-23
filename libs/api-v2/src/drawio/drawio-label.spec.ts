// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { parseStyle } from './drawio-file';
import { safeLabel } from './drawio-label';

const clean = (label: string, style = 'html=1') =>
  safeLabel({ label, style: parseStyle(style).style }, document);

it('lässt aus Beschriftungen nichts ausführen', () => {
  expect(clean('<b onclick="x()">Fett</b><script>x()</script>')).toBe('<b>Fett</b>');
});

it('lädt nichts aus dem Netz und behält eingebettete Bilder', () => {
  const image = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  const html = clean(
    `Text<img src="https://example.com/a.png"><img src="${image}" srcset="https://example.com/b.png 2x">` +
      '<i style="background:url(https://example.com/c.png)">schräg</i>' +
      '<i style="background:u\\72l(https://example.com/c.png)">auch</i>' +
      '<table background="https://example.com/d.png"><tbody><tr><td>Zelle</td></tr></tbody></table>',
  );
  expect(html).toBe(
    `Text<img src="${image}"><i>schräg</i><i>auch</i>` +
      '<table><tbody><tr><td>Zelle</td></tr></tbody></table>',
  );
});

it('behält Farben und Größen', () => {
  expect(clean('<u style="color: rgb(1, 2, 3)">unter</u>')).toContain('color: rgb(1, 2, 3)');
});

it('zeigt Text ohne html=1 wörtlich', () => {
  expect(clean('<b>a</b>\nb', 'rounded=1')).toBe('&lt;b&gt;a&lt;/b&gt;<br>b');
});

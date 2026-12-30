import type { Page } from '@playwright/test';
import { testPdf } from '../../desktop-e2e/src/test-pdf';
import { expect, test, type Phone } from './phone';

function stamp(offset = 0, separator = ''): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join(separator);
}

const MODULE = '3. Semester/Projektmanagement und Informationssysteme';

const NOTE = `---
modul: "[[Projektmanagement und Informationssysteme]]"
tags: [uni, eine-ziemlich-lange-bezeichnung]
---
# Vorlesung über Informationssysteme

Hallo vom **Handy**, siehe [[Leseliste.base]] und [Web](https://example.org).

![[Bild.svg]]

- [ ] Übungsblatt abgeben 📅 ${stamp(0, '-')}

| Informationssysteme | Entscheidungsunterstützungssystem | Führungsunterstützungssystem |
| --- | --- | --- |
| Datenbanken und Informationssysteme | 2,0 | Klausur im Februar |

Im Satz: $a = 1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11 + 12 + 13 + 14 + 15 + 16 + 17$

\`\`\`js
const zeile = 'eine ziemlich lange Zeile Code, die auf keinen Bildschirm eines Handys passt';
\`\`\`

$$\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2} = 1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + \\dots + n - 1 + n$$

> [!tip] Hinweis
> https://example.org/eine/sehr/lange/adresse/ohne/einen/einzigen/leerraum/darin.html
`;

const CARD = (id: string, x: number, text: string) =>
  ({ id, type: 'text', x, y: 0, width: 260, height: 120, text }) as const;

test.use({
  files: {
    [`${MODULE}/Vorlesungen/1. Vorlesung [01.10.2026].md`]: NOTE,
    [`${MODULE}/Skripte/Skript_01.pdf`]: testPdf(3),
    [`${MODULE}/Projektmanagement und Informationssysteme.md`]: '# Modul\n\n[[1. Vorlesung]]\n',
    [`${MODULE}/Übungen/Phasenmodell Bachelorarbeit_loesung.md`]: '# Lösung\n',
    '.mycel/calendar.json': JSON.stringify({
      subjects: [{ title: 'Projektmanagement und Informationssysteme (Präsenz)', folder: MODULE }],
    }),
    'Tafel.canvas': JSON.stringify({
      nodes: [CARD('a', 0, 'Links'), CARD('b', 900, 'Rechts')],
      edges: [{ id: 'e', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'left' }],
    }),
    'Leseliste.base':
      'views:\n  - type: table\n    name: Alle Notizen\n    order: [file.name, file.folder, file.size, file.tags]\n',
    'Bild.svg':
      '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><rect width="1200" height="400" fill="teal"/></svg>',
    'Kalender/Studium.ics': [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:a',
      `DTSTART:${stamp()}T180000`,
      `DTEND:${stamp()}T211500`,
      'RRULE:FREQ=DAILY;COUNT=5',
      'SUMMARY:Projektmanagement und Informationssysteme (Präsenz)',
      'LOCATION:Hochschulzentrum, Raum 3.14',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n'),
  },
});

/** Was über den rechten Rand ragt, ohne dass man hinscrollen kann. */
function cutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // Eine Seite, die nach unten scrollt, darf es nicht auch zur Seite; Tabelle und Woche schon.
    const isPage = (el: Element) =>
      el.clientWidth === innerWidth && !el.matches('.mycel-calendar-scroll, [class*="bases"]');
    const canScroll = (el: Element | null): boolean =>
      el !== null &&
      ((/auto|scroll/.test(getComputedStyle(el).overflowX) && !isPage(el)) ||
        canScroll(el.parentElement));
    return [...document.querySelectorAll('.mod-root *, .modal-container *')]
      .filter((el) => {
        const { left, right, width } = el.getBoundingClientRect();
        // Karte und Canvas verschiebt man mit dem Finger, Eigenschaften enden auf „…“.
        if (width === 0 || el.closest('.canvas, .mycel-map, svg, .metadata-property')) return false;
        return (right > innerWidth + 1 || left < -1) && !canScroll(el.parentElement);
      })
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className)}`);
  });
}

/** Texte, die übereinander liegen. */
function overlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root =
      document.querySelector('.modal-container') ??
      document.querySelector('.workspace > .mod-root')!;
    const texts: { node: Node; text: string; rect: DOMRect }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const parent = node.parentElement!;
      // Tabellen und Karten scrollen für sich; `-hidden` steht nur für Vorleseprogramme da.
      const skipped = 'table, svg, .canvas, .mycel-map, .mycel-calendar-hidden, .view-header';
      if (!text || !parent.checkVisibility({ opacityProperty: true }) || parent.closest(skipped))
        continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) texts.push({ node, text, rect });
    }
    return texts.flatMap((a, index) =>
      texts
        .slice(index + 1)
        .filter(
          (b) =>
            a.node !== b.node &&
            Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left) > 2 &&
            Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top) > 6,
        )
        .map((b) => `${a.text} × ${b.text}`),
    );
  });
}

async function check(phone: Phone, name: string): Promise<void> {
  await phone.page.waitForTimeout(300);
  const folder = process.env['MYCEL_SHOTS'];
  if (folder) await phone.page.screenshot({ path: `${folder}/${name}.png`, scale: 'css' });
  expect.soft(await cutOff(phone.page), name).toEqual([]);
  expect.soft(await overlaps(phone.page), name).toEqual([]);
}

test('keine Ansicht ist am Rand abgeschnitten', async ({ phone }) => {
  test.setTimeout(60_000);
  const { page } = phone;
  const { width } = page.viewportSize()!;
  await page.locator('.mod-root .mycel-today').waitFor();
  await check(phone, '01-heute');
  const navigate = async (name: string) => {
    const drawer = await phone.openDrawer('left');
    await drawer.locator(`.mycel-nav-row.mod-${name}`).tap();
    await expect(page.locator('.mod-left-split')).toBeHidden();
  };
  await navigate('inbox');
  await check(phone, '02-eingang');
  await navigate('calendar');
  for (const mode of ['Liste', 'Woche', 'Monat']) {
    await page.getByRole('button', { name: mode, exact: true }).tap();
    await check(phone, `03-kalender-${mode}`);
  }
  for (const [index, [file, view]] of Object.entries({
    'Tafel.canvas': '.canvas-wrapper',
    'Leseliste.base': '.mod-root table, .mod-root [role=grid]',
  }).entries()) {
    await phone.openNote(file);
    await page.locator(view).first().waitFor();
    await check(phone, `1${index}-${file}`);
  }
  await phone.openDrawer('left');
  for (const folder of ['3. Semester', MODULE, `${MODULE}/Vorlesungen`, `${MODULE}/Skripte`]) {
    await phone.row(folder).tap();
  }
  await check(phone, '20-baum');
  for (const folder of ['3. Semester', MODULE]) {
    await phone.openDrawer('left');
    await phone.row(folder).tap();
    await page.locator('.mycel-drawer-backdrop').tap({ position: { x: 350, y: 200 } });
    await expect(page.locator('.mycel-folder-page-content h1')).toHaveText(
      folder.split('/').at(-1)!,
    );
    await page.locator('.mycel-folder-card, .mycel-lessons').first().waitFor();
    await check(phone, `20-${folder.split('/').at(-1)}`);
  }
  await phone.openNote(`${MODULE}/Vorlesungen/1. Vorlesung [01.10.2026].md`);
  await page.locator('.cm-content').waitFor();
  await check(phone, '21-notiz');
  const box = (await page.locator('.mod-root .workspace-leaf-content').first().boundingBox())!;
  expect(box.width).toBe(width);
  // In der Leseansicht scrollt eine breite Tabelle für sich, nicht die ganze Notiz.
  const mode = page.locator(
    '.mod-root .workspace-leaf:not([hidden]) .view-actions .clickable-icon',
  );
  await mode.first().tap();
  const preview = page.locator('.mod-root .markdown-preview-view:visible').first();
  await preview.locator('.mjx-container, mjx-container').first().waitFor();
  const scrolls = (el: Element) => el.scrollWidth - el.clientWidth;
  expect(await preview.locator('table').first().evaluate(scrolls)).toBeGreaterThan(20);
  expect(await preview.evaluate(scrolls)).toBe(0);
  await expect(preview.locator('.math-inline.mod-wide')).toHaveCount(1);
  await check(phone, '21-lesen');
  await mode.first().tap();
  await page.locator('.workspace-leaf:not([hidden]) .cm-editor img[src*="Bild"]').tap();
  await page.locator('.mycel-image-viewer-image').waitFor();
  await check(phone, '21-bild');
  phone.host.tell('back');
  await expect(page.locator('.mycel-image-viewer')).toHaveCount(0);
  await phone.openDrawer('right');
  await check(phone, '22-umfeld');
  await page.locator('.mycel-drawer-backdrop').tap({ position: { x: 5, y: 200 } });
  await navigate('map');
  await check(phone, '23-karte');
  await phone.openNote(`${MODULE}/Skripte/Skript_01.pdf`);
  await page.locator('.mod-root canvas').first().waitFor();
  await check(phone, '24-pdf');
  expect(phone.errors).toEqual([]);
});

for (const scale of [1, 1.3]) {
  test(`jede Seite der Einstellungen passt aufs Handy, Schrift ${scale}-fach`, async ({
    phone,
  }) => {
    test.setTimeout(60_000);
    const { page } = phone;
    phone.host.tell('fontScale', [String(scale)]);
    const root = page.locator('html');
    await expect(root).toHaveCSS('font-size', scale === 1 ? '16px' : '20px');
    await phone.openDrawer('left');
    await page.getByRole('button', { name: 'Einstellungen' }).first().tap();
    const tabs = page.locator('.modal-container .vertical-tab-nav-item');
    await tabs.first().waitFor();
    const count = await tabs.count();
    for (let index = 0; index < count; index++) {
      await tabs.nth(index).tap();
      await check(phone, `5${String(index).padStart(2, '0')}-einstellung`);
      phone.host.tell('back');
      await tabs.first().waitFor();
    }
    phone.host.tell('back');
    await expect(page.locator('.modal-container')).toHaveCount(0);
    expect(phone.errors).toEqual([]);
  });
}

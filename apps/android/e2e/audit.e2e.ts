import { expect, test } from '@playwright/test';
import { audit, type Rule } from './audit';

// Eine Prüfung, die nie etwas meldet, wäre wertlos. Hier steht zu jeder Regel ein Fehler, den sie
// finden muss, und daneben, was ähnlich aussieht und in Ordnung ist.

const LONG = 'Projektmanagement und Informationssysteme';
const PIXEL =
  'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%2250%22/%3E';

const BROKEN: Readonly<Record<Rule, string>> = {
  'am Rand abgeschnitten': `<div style="overflow: hidden"><p style="width: 500px">Zu breit</p></div>`,
  'Seite scrollt quer': `<main style="overflow: auto; margin-inline: -16px"><p style="width: 500px">Zu breit</p></main>`,
  'App lässt sich verschieben': `<div class="app-container" style="height: 3000px">Zu hoch</div>`,
  'Text klebt am Rand': `<p style="margin-inline: -16px">Ohne Abstand</p>`,
  'Text überlappt': `<p>Erste Zeile</p><p style="margin-top: -30px">Zweite Zeile</p>`,
  'Text abgeschnitten': `<p style="height: 10px; overflow: hidden">Nur halb zu sehen</p>`,
  'Text kaum zu lesen': `<div style="display: flex"><span class="cut" style="width: 24px">${LONG}</span></div>`,
  'Text ragt aus dem Knopf': `<button style="width: 60px; white-space: nowrap; text-align: left">Vault öffnen</button>`,
  'Wort zerbrochen': `<p style="width: 90px; overflow-wrap: anywhere">Informationssysteme</p>`,
  'Schrift zu klein': `<p style="font-size: 9px">Winzig</p>`,
  'Kontrast zu schwach': `<p style="color: #bbb">Blass</p>`,
  'Knopf verdeckt': `<button>Speichern</button><div style="position: fixed; inset: 0; background: #fff8"></div>`,
  'Knopf zu klein': `<button style="min-height: 0; height: 20px; padding: 0">Winzig</button>`,
  'Knopf ohne Namen': `<button><svg width="20" height="20"><rect width="20" height="20" /></svg></button>`,
  'Knopf leer': `<button aria-label="Schließen" style="background: none; border: 0"></button>`,
  'Bild kaputt': `<img src="data:image/png;base64,AAAA" alt="Fehlt" width="50" height="50" />`,
  'Bild verzerrt': `<img src="${PIXEL}" alt="Kreis" style="width: 100px; height: 100px" />`,
  'Text kaputt': `<p>mobile.closeDrawer</p>`,
  'Ansicht leer': `<div class="workspace"><div class="mod-root"><div></div></div></div>`,
};

const page = (body: string) => `<!doctype html><html lang="de"><head>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body { margin: 16px; font: 16px/1.4 sans-serif; background: #fff; color: #111; }
    button { min-height: 44px; min-width: 44px; font: inherit; }
    .cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  </style></head><body>${body}</body></html>`;

for (const [rule, html] of Object.entries(BROKEN)) {
  test(`erkennt: ${rule}`, async ({ page: tab }) => {
    await tab.setContent(page(html));
    expect((await audit(tab)).map((finding) => finding.rule)).toContain(rule);
  });
}

test('meldet nichts, wo alles stimmt', async ({ page: tab }) => {
  await tab.setContent(
    page(`
      <h1>Übersicht</h1>
      <p class="cut">${LONG}, ${LONG}</p>
      <div style="overflow-x: auto"><table><tr><td style="min-width: 600px">Breite Tabelle</td></tr></table></div>
      <button aria-label="Suchen"><svg width="20" height="20"><rect width="20" height="20" /></svg></button>
      <label style="display: flex; min-height: 44px"><input type="checkbox" /> Erledigt</label>
      <img src="${PIXEL}" alt="Bild" width="100" height="50" />
      <p>Siehe <button style="display: inline; min-height: 0; padding: 0; border: 0">Hilfe</button> dazu.</p>
      <span style="position: absolute; width: 1px; height: 1px; overflow: hidden">Nur zum Vorlesen</span>
      <div style="height: 2000px"></div><button style="margin-bottom: 60px">Ganz unten</button>
      <nav style="position: fixed; inset: auto 0 0; height: 56px; background: #eee"><button>Menü</button></nav>
    `),
  );
  expect(await audit(tab)).toEqual([]);
});

test('findet einen Knopf, den die untere Leiste auch nach dem Scrollen verdeckt', async ({
  page: tab,
}) => {
  await tab.setContent(
    page(`<div style="height: 2000px">Viel Text</div><button>Ganz unten</button>
      <nav style="position: fixed; inset: auto 0 0; height: 80px; padding: 16px; background: #eee">Leiste</nav>`),
  );
  expect(await audit(tab)).toEqual([
    { rule: 'Knopf verdeckt', where: 'button', detail: '„Ganz unten“ von nav' },
  ]);
});

test('prüft nur, was obenauf liegt', async ({ page: tab }) => {
  await tab.setContent(
    page(`<p style="font-size: 9px">Darunter</p>
      <div class="menu" style="position: fixed; inset: 0; background: #fff; padding: 16px"><button>Öffnen</button></div>`),
  );
  expect(await audit(tab)).toEqual([]);
});

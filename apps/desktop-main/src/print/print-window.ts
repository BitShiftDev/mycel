import { t } from '@mycel/i18n';
import { BrowserWindow } from 'electron';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { PrintPage } from './print-ipc';

/** Wartet auf Schriften und Bilder; sonst fehlten sie auf dem Papier. */
const WAIT_FOR_CONTENT = `(async () => {
  document.body.getBoundingClientRect();
  await document.fonts.ready;
  await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
})()`;

const FOOTER =
  '<div style="width:100%;font-size:8px;text-align:center">' +
  '<span class="pageNumber"></span> / <span class="totalPages"></span></div>';

/**
 * Lädt die Seite in ein unsichtbares Fenster ohne Node-Zugriff. Aus einer Datei statt aus einer
 * `data:`-Adresse, weil nur so die Stylesheets und Schriften der App erreichbar sind.
 */
export async function openPrintPage(html: string): Promise<PrintPage> {
  const folder = await mkdtemp(path.join(tmpdir(), 'mycel-druck-'));
  const window = new BrowserWindow({
    show: false,
    // Breite einer A4-Seite abzüglich der Ränder, damit Diagramme gleich richtig umbrechen.
    width: 720,
    height: 1000,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const close = async () => {
    window.destroy();
    await rm(folder, { recursive: true, force: true });
  };
  try {
    const file = path.join(folder, 'druck.html');
    await writeFile(file, html, 'utf8');
    await window.loadFile(file);
    await window.webContents.executeJavaScript(WAIT_FOR_CONTENT);
  } catch (error) {
    await close();
    throw error;
  }
  return {
    toPdf: () =>
      window.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: FOOTER,
        generateTaggedPDF: true,
        generateDocumentOutline: true,
      }),
    print: () =>
      new Promise((resolve, reject) => {
        window.webContents.print({ printBackground: true }, (success, reason) => {
          if (success) resolve(true);
          else if (/cancel/i.test(reason)) resolve(false);
          else
            reject(
              new Error(t('print.printerError', { reason: reason || t('common.unknownError') })),
            );
        });
      }),
    close,
  };
}

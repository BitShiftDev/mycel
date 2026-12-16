// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Keymap } from '../keymap/keymap';
import { openIssueReportDialog } from './issue-report-dialog';

afterEach(() => document.body.replaceChildren());

function setup(copy: (text: string) => Promise<void> = async () => undefined) {
  const openUrl = vi.fn();
  const onClose = vi.fn();
  const copied: string[] = [];
  const dialog = openIssueReportDialog({
    document,
    keymap: new Keymap(),
    kind: 'bug',
    build: (kind) => `Bericht ${kind}`,
    copy: async (text) => {
      copied.push(text);
      await copy(text);
    },
    openUrl,
    onClose,
  });
  const text = dialog.modalEl.querySelector('textarea')!;
  const select = dialog.modalEl.querySelector('select')!;
  const button = (label: string) =>
    [...dialog.modalEl.querySelectorAll('button')].find((el) => el.textContent === label)!;
  const status = () => dialog.modalEl.querySelector('[role=status]')!.textContent;
  return { dialog, text, select, button, status, openUrl, onClose, copied };
}

describe('openIssueReportDialog', () => {
  it('shows the report and copies it before opening the form of its kind', async () => {
    const { text, select, button, status, openUrl, copied } = setup();
    expect(text.value).toBe('Bericht bug');
    select.value = 'plugin';
    select.dispatchEvent(new Event('change'));
    expect(text.value).toBe('Bericht plugin');
    button('Kopieren und GitHub öffnen').click();
    await vi.waitFor(() => expect(openUrl).toHaveBeenCalledOnce());
    expect(copied).toEqual(['Bericht plugin']);
    expect(openUrl.mock.calls[0]?.[0]).toMatch(/issues\/new\?template=plugin\.yml$/);
    expect(status()).toMatch(/^Kopiert\./);
  });

  it('keeps own additions when the kind changes and copies them without opening', async () => {
    const { text, select, button, openUrl, copied } = setup();
    text.value = 'Bericht bug\nSo kam es dazu';
    select.value = 'feature';
    select.dispatchEvent(new Event('change'));
    expect(text.value).toBe('Bericht bug\nSo kam es dazu');
    button('Nur kopieren').click();
    await vi.waitFor(() => expect(copied).toHaveLength(1));
    expect(openUrl).not.toHaveBeenCalled();
  });

  it('says how to go on when copying fails and opens nothing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { button, status, openUrl } = setup(async () => {
      throw new Error('Zugriff verweigert');
    });
    button('Kopieren und GitHub öffnen').click();
    await vi.waitFor(() => expect(status()).toMatch(/von Hand/));
    expect(openUrl).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('closes with the button and reports it once', () => {
    const { dialog, button, onClose } = setup();
    button('Schließen').click();
    dialog.close();
    expect(document.querySelector('.mycel-issue-report')).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });
});

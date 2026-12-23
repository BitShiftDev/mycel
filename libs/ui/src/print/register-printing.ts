import { buildPrintDocument, readCurrent, showNotice, type Workspace } from '@mycel/api-v2';
import { IpcPrinter, VaultFile, type PrintJob } from '@mycel/core';
import type { CorePluginContext } from '../session/core-plugin';
import { VAULT_BRIDGE } from '../session/vault-bridge';
import { showError } from '../workspace/offer-undo';

export const SAVE_PDF_COMMAND = 'mycel-print:save-pdf';
export const PRINT_COMMAND = 'mycel-print:print';

/** „Als PDF speichern“ und „Drucken“ für Notizen; ohne Electron gibt es beides nicht. */
export function registerPrinting(
  { workbench, vault, injector, disposables }: CorePluginContext,
  workspaceOf: () => Workspace | null,
): void {
  const bridge = injector.get(VAULT_BRIDGE);
  const renderer = workbench.markdownRenderer;
  if (!bridge || !renderer) return;
  const printer = new IpcPrinter(bridge.invoke);
  const { document } = workbench;
  let isBusy = false;

  const run = async (
    failure: string,
    file: VaultFile,
    action: (job: PrintJob) => Promise<void>,
  ): Promise<void> => {
    const workspace = workspaceOf();
    if (!workspace || isBusy) return;
    isBusy = true;
    try {
      const html = await buildPrintDocument({
        renderer,
        libraries: workbench.libraries,
        document,
        title: file.basename,
        // Auch was noch nicht gespeichert ist.
        markdown: await readCurrent(vault, workspace, file),
        sourcePath: file.path,
      });
      await action({ title: file.basename, html });
    } catch (error) {
      showError(document, failure, error);
    } finally {
      isBusy = false;
    }
  };
  const savePdf = (file: VaultFile) =>
    run('Die Notiz ließ sich nicht als PDF speichern', file, async (job) => {
      const name = await printer.savePdf(job);
      if (name === null) return;
      showNotice(document, `Als „${name}“ gespeichert.`, {
        duration: 8000,
        action: {
          label: 'Im Ordner zeigen',
          run: () =>
            void printer
              .reveal()
              .catch((error: unknown) => showError(document, 'Zeigen ist gescheitert', error)),
        },
      });
    });
  const print = (file: VaultFile) =>
    run('Drucken ist gescheitert', file, async (job) => void (await printer.print(job)));

  const activeNote = (): VaultFile | null => {
    const file = vault.getFile(workspaceOf()?.getActiveFile() ?? '');
    return file?.extension === 'md' ? file : null;
  };
  const actions = [
    [SAVE_PDF_COMMAND, 'Notiz als PDF speichern …', 'file-down', savePdf],
    [PRINT_COMMAND, 'Notiz drucken …', 'file-output', print],
  ] as const;
  for (const [id, name, icon, action] of actions) {
    disposables.add(
      workbench.commands.register({
        id,
        name,
        icon,
        isEnabled: () => activeNote() !== null,
        run: () => {
          const note = activeNote();
          if (note) void action(note);
        },
      }),
    );
  }
  disposables.add(
    workbench.fileMenus.add((menu, { entry }) => {
      if (!(entry instanceof VaultFile) || entry.extension !== 'md') return;
      menu.addItem({
        title: 'Als PDF speichern …',
        icon: 'file-down',
        onClick: () => void savePdf(entry),
      });
      menu.addItem({ title: 'Drucken …', icon: 'file-output', onClick: () => void print(entry) });
    }),
  );
}

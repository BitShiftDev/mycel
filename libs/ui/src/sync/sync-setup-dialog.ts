import { t } from '@mycel/i18n';
import { ModalFrame, type Workbench } from '@mycel/api-v2';
import { describeError, type SyncProbe, type VaultSyncSetup } from '@mycel/core';

type DialogHost = Pick<Workbench, 'document' | 'keymap'>;

interface Action {
  readonly label: string;
  /** Der Dialog wartet darauf und zeigt Fehler unter dem Inhalt. */
  readonly run: () => Promise<void> | void;
  /** Steht während {@link run} auf dem Knopf. */
  readonly busyLabel?: string;
}

/**
 * Ein Dialog, dessen Inhalt Schritt für Schritt wechselt, als reines DOM wie die übrigen. Schließt
 * der Nutzer ihn, zählt das als Abbruch.
 */
class StepDialog<T> {
  private readonly document: Document;
  private readonly frame: ModalFrame;
  private readonly titleEl: HTMLElement;
  private readonly contentEl: HTMLElement;
  private readonly errorEl: HTMLElement;
  private readonly buttonsEl: HTMLElement;
  private resolve: (value: T | null) => void = () => undefined;
  readonly result = new Promise<T | null>((resolve) => (this.resolve = resolve));

  constructor({ document, keymap }: DialogHost) {
    this.document = document;
    this.frame = new ModalFrame({
      document,
      keymap,
      className: 'modal mycel-sync-setup',
      onCloseRequest: () => this.finish(null),
    });
    const part = (className: string) => {
      const el = document.createElement('div');
      el.className = className;
      this.frame.modalEl.append(el);
      return el;
    };
    this.titleEl = part('modal-title');
    this.titleEl.id = 'mycel-sync-setup-title';
    this.frame.modalEl.setAttribute('aria-labelledby', this.titleEl.id);
    this.contentEl = part('modal-content');
    this.errorEl = part('mycel-sync-setup-error');
    this.errorEl.setAttribute('role', 'alert');
    this.buttonsEl = part('modal-button-container');
    this.frame.open();
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  finish(value: T | null): void {
    if (!this.isOpen) return;
    this.frame.close();
    this.resolve(value);
  }

  /** Zeigt den nächsten Schritt. Der erste Knopf ist die Hauptaktion. */
  show(title: string, content: readonly (string | Node)[], actions: readonly Action[]): void {
    this.titleEl.textContent = title;
    this.errorEl.textContent = '';
    this.contentEl.replaceChildren(
      ...content.map((entry) => {
        if (typeof entry !== 'string') return entry;
        const el = this.document.createElement('p');
        el.textContent = entry;
        return el;
      }),
    );
    const buttons = actions.map((action, index) => this.button(action, index === 0));
    const cancel = this.button({ label: t('common.cancel'), run: () => this.finish(null) }, false);
    this.buttonsEl.replaceChildren(...buttons, cancel);
    (this.contentEl.querySelector('input') ?? buttons[0] ?? cancel).focus();
  }

  fail(error: unknown): void {
    this.errorEl.textContent = describeError(error);
  }

  /** Wie ein Klick auf die Hauptaktion. */
  submit(): void {
    this.buttonsEl.querySelector('button')?.click();
  }

  link(label: string, url: string): HTMLElement {
    const el = this.document.createElement('a');
    el.className = 'external-link';
    el.href = url;
    el.target = '_blank';
    el.rel = 'noopener';
    el.textContent = label;
    return el;
  }

  /** Öffnet eine Seite im Browser des Systems. */
  browse(url: string): void {
    this.document.defaultView?.open(url, '_blank', 'noopener');
  }

  element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
    const el = this.document.createElement(tag);
    el.className = className;
    return el;
  }

  async copy(text: string): Promise<void> {
    await this.document.defaultView?.navigator.clipboard?.writeText(text);
  }

  private button({ label, busyLabel, run }: Action, isMain: boolean): HTMLButtonElement {
    const el = this.document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    if (isMain) el.className = 'mod-cta';
    el.addEventListener('click', () => {
      const running = (async () => run())();
      if (busyLabel !== undefined) {
        el.disabled = true;
        el.textContent = busyLabel;
      }
      this.errorEl.textContent = '';
      running
        .catch((error: unknown) => this.fail(error))
        .finally(() => {
          el.disabled = false;
          el.textContent = label;
        });
    });
    return el;
  }
}

/** Zeigt den Code und wartet, bis der Nutzer ihn im Browser bestätigt hat. */
async function showLogin<T>(
  dialog: StepDialog<T>,
  setup: VaultSyncSetup,
  onSuccess: () => Promise<void> | void,
): Promise<void> {
  const { userCode, verificationUrl } = await setup.startLogin();
  if (!dialog.isOpen) {
    await setup.cancelLogin();
    return;
  }
  const codeEl = dialog.element('p', 'mycel-sync-setup-code');
  codeEl.textContent = userCode;
  dialog.show(
    t('syncSetup.signIn'),
    [t('syncSetup.enterCode'), codeEl],
    [
      {
        label: t('syncSetup.copyCode'),
        run: async () => {
          // Ohne Zugriff auf die Zwischenablage tippt man den Code ab.
          await dialog.copy(userCode).catch(() => undefined);
          dialog.browse(verificationUrl);
        },
      },
    ],
  );
  try {
    if ((await setup.finishLogin()) && dialog.isOpen) await onSuccess();
  } catch (error) {
    if (!dialog.isOpen) return;
    dialog.show(
      t('syncSetup.signIn'),
      [t('syncSetup.signInUnfinished')],
      [
        {
          label: t('syncSetup.newCode'),
          busyLabel: t('syncSetup.requesting'),
          run: () => showLogin(dialog, setup, onSuccess),
        },
      ],
    );
    dialog.fail(error);
  }
}

/** Nur die Anmeldung, für einen Vault, der schon verbunden ist. */
export async function signInToGitHub(host: DialogHost, setup: VaultSyncSetup): Promise<boolean> {
  const dialog = new StepDialog<true>(host);
  const begin = () => showLogin(dialog, setup, () => dialog.finish(true));
  dialog.show(t('syncSetup.signIn'), [t('syncSetup.requestingCode')], []);
  begin().catch((error: unknown) => {
    dialog.show(
      t('syncSetup.signIn'),
      [t('syncSetup.noCode')],
      [{ label: t('common.retry'), busyLabel: t('syncSetup.requesting'), run: begin }],
    );
    dialog.fail(error);
  });
  const isSignedIn = (await dialog.result) !== null;
  if (!isSignedIn) await setup.cancelLogin().catch(() => undefined);
  return isSignedIn;
}

/**
 * Assistent „Vault verbinden“: Adresse, bei GitHub nötigenfalls Anmeldung und Freigabe, dann eine
 * Zusammenfassung. Erst der letzte Knopf ändert etwas.
 *
 * @returns die Adresse, wenn der Vault jetzt verbunden ist, sonst `null`
 */
export async function openSyncSetup(
  host: DialogHost,
  setup: VaultSyncSetup,
  vaultName: string,
): Promise<string | null> {
  const dialog = new StepDialog<string>(host);
  let input = '';

  const showAddress = () => {
    const inputEl = dialog.element('input', 'mycel-sync-setup-address');
    inputEl.type = 'text';
    inputEl.inputMode = 'url';
    inputEl.autocapitalize = 'off';
    inputEl.spellcheck = false;
    inputEl.value = input;
    inputEl.placeholder = t('syncSetup.addressExample');
    inputEl.setAttribute('aria-label', t('syncSetup.address'));
    inputEl.addEventListener('input', () => (input = inputEl.value));
    inputEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) dialog.submit();
    });
    const hintEl = dialog.element('p', 'mycel-sync-setup-hint');
    const name = vaultName.trim().replace(/[^\w.-]+/g, '-');
    const query = new URLSearchParams({ name, visibility: 'private' });
    hintEl.append(
      `${t('syncSetup.noneYet')} `,
      dialog.link(t('syncSetup.createRepository'), `https://github.com/new?${query}`),
      `. ${t('syncSetup.leaveEmpty')}`,
    );
    dialog.show(
      t('syncSetup.connect'),
      [t('syncSetup.whichRepository'), inputEl, hintEl],
      [{ label: t('syncSetup.next'), busyLabel: t('syncSetup.checking'), run: check }],
    );
  };

  const check = async () => {
    const probe = await setup.probe(input);
    if (!dialog.isOpen) return;
    if (probe.status === 'login') await showLogin(dialog, setup, checkAgain);
    else if (probe.status === 'access') showAccess(probe);
    else showSummary(probe);
  };

  /** Nach der Anmeldung gibt es keinen Knopf, unter dem ein Fehler stünde. */
  const checkAgain = async () => {
    dialog.show(t('syncSetup.connect'), [t('syncSetup.checkingRepository')], []);
    try {
      await check();
    } catch (error) {
      if (!dialog.isOpen) return;
      showAddress();
      dialog.fail(error);
    }
  };

  const showAccess = ({ repo, grantUrl }: Extract<SyncProbe, { status: 'access' }>) =>
    dialog.show(
      t('syncSetup.grantAccess'),
      [t('syncSetup.grantAccessHint', { repo })],
      [
        { label: t('syncSetup.grantOnGitHub'), run: () => dialog.browse(grantUrl) },
        { label: t('syncSetup.checkAgain'), busyLabel: t('syncSetup.checking'), run: check },
      ],
    );

  const showSummary = ({ address, branch }: Extract<SyncProbe, { status: 'ready' }>) => {
    const addressEl = dialog.element('p', 'mycel-sync-setup-target');
    addressEl.textContent = branch === null ? address : t('syncSetup.target', { address, branch });
    dialog.show(
      branch === null ? t('syncSetup.uploadTitle') : t('syncSetup.mergeTitle'),
      [
        addressEl,
        branch === null ? t('syncSetup.uploadText') : t('syncSetup.mergeText'),
        t('syncSetup.privacy'),
      ],
      [
        {
          label: t('syncSetup.connectAndSync'),
          busyLabel: t('syncSetup.connecting'),
          run: async () => {
            await setup.connect(address);
            dialog.finish(address);
          },
        },
      ],
    );
  };

  showAddress();
  const address = await dialog.result;
  if (address === null) await setup.cancelLogin().catch(() => undefined);
  return address;
}

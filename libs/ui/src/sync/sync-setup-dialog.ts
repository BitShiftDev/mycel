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
    const cancel = this.button({ label: 'Abbrechen', run: () => this.finish(null) }, false);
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
    'Bei GitHub anmelden',
    [
      'Gib diesen Code auf GitHub ein und bestätige dort. Mycel macht danach von selbst weiter.',
      codeEl,
    ],
    [
      {
        label: 'Code kopieren und GitHub öffnen',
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
      'Bei GitHub anmelden',
      ['Die Anmeldung ist nicht fertig geworden.'],
      [
        {
          label: 'Neuen Code anfordern',
          busyLabel: 'Wird angefordert …',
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
  dialog.show('Bei GitHub anmelden', ['Mycel fragt bei GitHub einen Code an …'], []);
  begin().catch((error: unknown) => {
    dialog.show(
      'Bei GitHub anmelden',
      ['Mycel hat keinen Code bekommen.'],
      [{ label: 'Erneut versuchen', busyLabel: 'Wird angefordert …', run: begin }],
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
    inputEl.spellcheck = false;
    inputEl.value = input;
    inputEl.placeholder = 'https://github.com/name/notizen';
    inputEl.setAttribute('aria-label', 'Adresse des Repositorys');
    inputEl.addEventListener('input', () => (input = inputEl.value));
    inputEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) dialog.submit();
    });
    const hintEl = dialog.element('p', 'mycel-sync-setup-hint');
    const name = vaultName.trim().replace(/[^\w.-]+/g, '-');
    const query = new URLSearchParams({ name, visibility: 'private' });
    hintEl.append(
      'Noch keins? ',
      dialog.link('Privates Repository auf GitHub anlegen', `https://github.com/new?${query}`),
      '. Lass es dort leer, also ohne README.',
    );
    dialog.show(
      'Vault verbinden',
      ['Mit welchem Git-Repository soll sich dieser Vault abgleichen?', inputEl, hintEl],
      [{ label: 'Weiter', busyLabel: 'Wird geprüft …', run: check }],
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
    dialog.show('Vault verbinden', ['Mycel prüft das Repository …'], []);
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
      'Zugriff freigeben',
      [
        `Mycel darf „${repo}“ noch nicht öffnen. Wähle auf GitHub „Only select repositories“ und ` +
          'dort dieses Repository. Gibt es das Repository nicht, brich ab und prüfe die Adresse.',
      ],
      [
        { label: 'Auf GitHub freigeben', run: () => dialog.browse(grantUrl) },
        { label: 'Erneut prüfen', busyLabel: 'Wird geprüft …', run: check },
      ],
    );

  const showSummary = ({ address, branch }: Extract<SyncProbe, { status: 'ready' }>) => {
    const addressEl = dialog.element('p', 'mycel-sync-setup-target');
    addressEl.textContent = branch === null ? address : `${address} (Branch „${branch}“)`;
    dialog.show(
      branch === null ? 'Vault hochladen?' : 'Vault zusammenführen?',
      [
        addressEl,
        branch === null
          ? 'Das Repository ist leer. Mycel lädt alle Dateien dieses Vaults dorthin hoch.'
          : 'Im Repository liegen schon Dateien. Mycel holt sie in diesen Vault und lädt hoch, was ' +
            'nur hier liegt. Gleichnamige Dateien mit anderem Inhalt bleiben beide: deine Fassung ' +
            'an ihrem Platz, die andere als „(Konflikt, …)“ daneben.',
        'Was in .gitignore steht, bleibt hier. Wer das Repository öffnen darf, kann deine Notizen ' +
          'lesen; nimm deshalb ein privates.',
      ],
      [
        {
          label: 'Verbinden und synchronisieren',
          busyLabel: 'Wird verbunden …',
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

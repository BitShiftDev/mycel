/** Meldungen über dem Dokument: Laden, Fehler mit nächstem Schritt und Passwortabfrage. */
export class PdfStatus {
  readonly el: HTMLElement;

  constructor(private readonly document: Document) {
    this.el = document.createElement('div');
    this.el.className = 'pdf-status';
    this.el.setAttribute('role', 'status');
    this.el.hidden = true;
  }

  clear(): void {
    this.el.hidden = true;
    this.el.classList.remove('mod-error');
    this.el.replaceChildren();
  }

  message(text: string): void {
    this.show(this.paragraph(text));
  }

  error(text: string, retry: () => void): void {
    const button = this.document.createElement('button');
    button.type = 'button';
    button.textContent = 'Erneut versuchen';
    button.addEventListener('click', retry);
    this.show(this.paragraph(text), button);
    this.el.classList.add('mod-error');
  }

  askPassword(wrong: boolean, submit: (password: string) => void): void {
    const form = this.document.createElement('form');
    form.className = 'pdf-password';
    const label = this.document.createElement('label');
    label.textContent = wrong
      ? 'Das Passwort stimmt nicht. Bitte erneut versuchen:'
      : 'Diese Datei ist mit einem Passwort geschützt:';
    const input = this.document.createElement('input');
    input.type = 'password';
    input.autocomplete = 'off';
    label.append(input);
    const button = this.document.createElement('button');
    button.type = 'submit';
    button.className = 'mod-cta';
    button.textContent = 'Öffnen';
    form.append(label, button);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.message('PDF wird geladen …');
      submit(input.value);
    });
    this.show(form);
    if (wrong) input.focus();
  }

  private show(...children: Node[]): void {
    this.el.classList.remove('mod-error');
    this.el.replaceChildren(...children);
    this.el.hidden = false;
  }

  private paragraph(text: string): HTMLElement {
    const el = this.document.createElement('p');
    el.textContent = text;
    return el;
  }
}

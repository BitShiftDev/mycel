import { t } from '@mycel/i18n';
import { ModalFrame, type Workbench } from '@mycel/api-v2';
import type { Snippet } from './toolbar-settings';

type DialogHost = Pick<Workbench, 'document' | 'keymap' | 'icons'>;

/** Icons zur Auswahl; ihre Namen für Tooltips und Screenreader stehen in den Texten. */
const ICONS = [
  'star',
  'pin',
  'flag',
  'bookmark',
  'tag',
  'bell',
  'zap',
  'sparkles',
  'info',
  'circle-help',
  'circle-exclamation-point',
  'triangle-alert',
  'circle-check',
  'message-square',
  'sticky-note',
  'quote',
  'type',
  'pen-line',
  'highlighter',
  'palette',
  'eye-off',
  'footnote',
  'code',
  'square-code',
  'sigma',
  'right-triangle',
  'hash',
  'table',
  'list-checks',
  'chart-pie',
  'calendar-days',
  'clock',
  'timer',
  'book-open',
  'file-text',
  'layout-template',
  'folder',
  'image',
  'globe',
  'map-pin',
  'house',
  'graph',
  'terminal',
  'puzzle',
  'settings',
] as const;

/** Vorgaben für einen neuen Baustein. */
const EXAMPLES = [
  {
    key: 'callout',
    icon: 'info',
    before: t('toolbarSettings.exampleCalloutText'),
    after: '',
  },
  {
    key: 'foldable',
    icon: 'circle-help',
    before: t('toolbarSettings.exampleFoldableText'),
    after: '',
  },
  { key: 'comment', icon: 'eye-off', before: '%%', after: '%%' },
  { key: 'underline', icon: 'type', before: '<u>', after: '</u>' },
] as const;

const EXAMPLE_NAMES = {
  callout: t('toolbarSettings.exampleCallout'),
  foldable: t('toolbarSettings.exampleFoldable'),
  comment: t('toolbarSettings.exampleComment'),
  underline: t('toolbarSettings.exampleUnderline'),
} as const;

interface FormOptions<T> {
  readonly title: string;
  readonly submitLabel: string;
  /** Füllt das Formular; das Ergebnis liest es beim Absenden, `string` ist der Grund dagegen. */
  readonly build: (form: HTMLFormElement) => () => T | string;
}

/** Ein Dialog mit Formular; `null`, wenn er abgebrochen wird. */
function showForm<T extends object>(
  { document, keymap }: DialogHost,
  { title, submitLabel, build }: FormOptions<T>,
): Promise<T | null> {
  return new Promise((resolve) => {
    const finish = (value: T | null) => {
      if (!frame.isOpen) return;
      frame.close();
      resolve(value);
    };
    const frame = new ModalFrame({
      document,
      keymap,
      className: 'modal mycel-button-dialog',
      onCloseRequest: () => finish(null),
    });
    const titleEl = document.createElement('div');
    titleEl.className = 'modal-title';
    titleEl.id = 'mycel-button-dialog-title';
    titleEl.textContent = title;
    frame.modalEl.setAttribute('aria-labelledby', titleEl.id);
    const form = document.createElement('form');
    form.className = 'modal-content';
    const read = build(form);
    const problemEl = document.createElement('p');
    problemEl.className = 'mycel-text-dialog-problem';
    problemEl.setAttribute('role', 'alert');
    form.addEventListener('input', () => (problemEl.textContent = ''));
    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'modal-button-container';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = t('common.cancel');
    cancel.addEventListener('click', () => finish(null));
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'mod-cta';
    submit.textContent = submitLabel;
    buttonsEl.append(cancel, submit);
    form.append(problemEl, buttonsEl);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = read();
      if (typeof value === 'string') problemEl.textContent = value;
      else finish(value);
    });
    // In den mehrzeiligen Feldern ist die Eingabetaste ein Umbruch.
    frame.scope.register(['Mod'], 'Enter', () => {
      form.requestSubmit();
      return false;
    });
    frame.modalEl.append(titleEl, form);
    frame.open();
    form.querySelector<HTMLElement>('[data-focus], input:checked, input')?.focus();
  });
}

/** Ein beschriftetes Feld. */
function addField<K extends 'input' | 'textarea' | 'select'>(
  form: HTMLElement,
  tag: K,
  label: string,
): HTMLElementTagNameMap[K] {
  const { ownerDocument } = form;
  const labelEl = ownerDocument.createElement('label');
  labelEl.className = 'mycel-button-dialog-field';
  const nameEl = ownerDocument.createElement('span');
  nameEl.textContent = label;
  const field = ownerDocument.createElement(tag);
  labelEl.append(nameEl, field);
  form.append(labelEl);
  return field;
}

/** Icons als Auswahlfelder, damit die Pfeiltasten von selbst gehen. */
function addIconChoice(form: HTMLElement, { icons }: DialogHost, current: string) {
  const { ownerDocument } = form;
  const groupEl = ownerDocument.createElement('fieldset');
  groupEl.className = 'mycel-button-dialog-icons';
  const legendEl = ownerDocument.createElement('legend');
  legendEl.textContent = t('toolbarSettings.icon');
  groupEl.append(legendEl);
  const inputs = new Map<string, HTMLInputElement>();
  const add = (icon: string, name: string) => {
    const choiceEl = ownerDocument.createElement('span');
    const input = ownerDocument.createElement('input');
    input.type = 'radio';
    input.name = 'mycel-button-icon';
    input.value = icon;
    input.setAttribute('aria-label', name);
    choiceEl.append(input);
    const svg = icons.createElement(ownerDocument, icon, { placeholder: true });
    if (svg) choiceEl.append(svg);
    groupEl.append(choiceEl);
    inputs.set(icon, input);
  };
  if (!ICONS.some((icon) => icon === current)) add(current, t('toolbarSettings.currentIcon'));
  for (const icon of ICONS) add(icon, t(`iconNames.${icon}`));
  const select = (icon: string) => {
    const input = inputs.get(icon);
    if (input) input.checked = true;
  };
  select(current);
  form.append(groupEl);
  return {
    select,
    read: () => [...inputs.values()].find(({ checked }) => checked)?.value ?? current,
  };
}

/** Legt einen Baustein an oder ändert `current`. */
export function askForSnippet(
  host: DialogHost,
  current: Snippet | null = null,
): Promise<Snippet | null> {
  return showForm<Snippet>(host, {
    title: current ? t('toolbarSettings.editSnippet') : t('toolbarSettings.newSnippet'),
    submitLabel: current ? t('common.save') : t('toolbarSettings.add'),
    build: (form) => {
      const { ownerDocument } = form;
      const example = current ? null : addField(form, 'select', t('toolbarSettings.example'));
      const name = addField(form, 'input', t('toolbarSettings.name'));
      name.type = 'text';
      name.value = current?.name ?? '';
      name.dataset['focus'] = '';
      const [before, after] = (['before', 'after'] as const).map((side) => {
        const field = addField(form, 'textarea', t(`toolbarSettings.${side}`));
        field.rows = 2;
        field.spellcheck = false;
        field.value = current?.[side] ?? '';
        return field;
      }) as [HTMLTextAreaElement, HTMLTextAreaElement];
      const hintEl = ownerDocument.createElement('p');
      hintEl.className = 'mycel-button-dialog-hint';
      hintEl.textContent = t('toolbarSettings.snippetHint');
      form.append(hintEl);
      const previewEl = ownerDocument.createElement('pre');
      previewEl.className = 'mycel-button-dialog-preview';
      const showPreview = () => {
        const markEl = ownerDocument.createElement('mark');
        markEl.textContent = t('toolbarSettings.selectedText');
        previewEl.replaceChildren(before.value, markEl, after.value);
      };
      const icon = addIconChoice(form, host, current?.icon ?? 'star');
      form.append(previewEl);
      form.addEventListener('input', showPreview);
      showPreview();
      if (example) {
        const add = (value: string, label: string) => {
          const optionEl = ownerDocument.createElement('option');
          optionEl.value = value;
          optionEl.textContent = label;
          example.append(optionEl);
        };
        add('', t('toolbarSettings.exampleNone'));
        for (const { key } of EXAMPLES) add(key, EXAMPLE_NAMES[key]);
        example.addEventListener('change', () => {
          const chosen = EXAMPLES.find(({ key }) => key === example.value);
          name.value = chosen ? EXAMPLE_NAMES[chosen.key] : '';
          before.value = chosen?.before ?? '';
          after.value = chosen?.after ?? '';
          icon.select(chosen?.icon ?? 'star');
          showPreview();
        });
      }
      return () => {
        const snippet = {
          name: name.value.trim(),
          icon: icon.read(),
          before: before.value,
          after: after.value,
        };
        if (snippet.name === '') {
          name.focus();
          return t('toolbarSettings.nameMissing');
        }
        if ((snippet.before + snippet.after).trim() === '') {
          before.focus();
          return t('toolbarSettings.textMissing');
        }
        return snippet;
      };
    },
  });
}

/** Lässt für den Knopf eines Befehls ein Icon wählen. */
export async function askForIcon(
  host: DialogHost,
  name: string,
  current: string,
): Promise<string | null> {
  const answer = await showForm<{ readonly icon: string }>(host, {
    title: t('toolbarSettings.iconFor', { name }),
    submitLabel: t('common.apply'),
    build: (form) => {
      const icon = addIconChoice(form, host, current);
      return () => ({ icon: icon.read() });
    },
  });
  return answer?.icon ?? null;
}

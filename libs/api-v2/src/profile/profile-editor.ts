import {
  checkProfile,
  newColumnKey,
  type CheckedProfile,
  type OwnProfile,
  type ProfileProblem,
} from '@mycel/core';
import { ownKind, type MaterialKind } from '@mycel/core/lessons';
import {
  currentLanguage,
  PROFILE_TEMPLATES,
  profileTerms,
  t,
  vaultWords,
  type ProfileFeatures,
  type ProfileTerms,
  type TranslateProfileEditor,
} from '@mycel/i18n';
import {
  addButton,
  addTextInput,
  addToggle,
  createSettingRow,
  type SettingRow,
} from '../settings/setting-row';
import { addTitlebar } from './profile-titlebar';

/** Was der Editor bearbeitet. */
export interface ProfileDraft {
  /** Der gespeicherte Stand oder die Vorlage, mit der ein neues Profil beginnt. */
  readonly start: OwnProfile;
  readonly isNew: boolean;
  /** Eingaben, die schon einmal verworfen waren; sie stehen statt `start` in den Feldern. */
  readonly unsaved?: OwnProfile;
  /**
   * Der gespeicherte Eintrag, aus dem ein neues Profil entsteht: beim Duplizieren, aus einer
   * gesicherten Vorlage oder einer Datei. Was diese Version darin nicht kennt, kommt so mit.
   */
  readonly source?: unknown;
}

export interface ProfileEditorOptions {
  readonly document: Document;
  readonly texts: TranslateProfileEditor;
  readonly draft: ProfileDraft;
  /** Nennt die Vorlage des Profils. */
  readonly basedOn: string;
  /** Ob der Vault nach „Übernehmen“ neu lädt. */
  readonly reloads: boolean;
  readonly onBack: () => void;
  /** Speichert; scheitert das, bleibt der Editor mit allen Eingaben offen. */
  readonly onApply: (profile: OwnProfile) => Promise<void>;
}

/** Eine Zeile mit Textfeldern und der Meldung, falls daran etwas nicht geht. */
interface Field {
  readonly key: Extract<ProfileProblem['field'], 'name' | keyof ProfileTerms | `columns.${string}`>;
  /** Welche Spalte die Zeile benennt; nur Unterlagen haben eine. */
  readonly kind: MaterialKind | null;
  readonly inputEls: readonly HTMLInputElement[];
  readonly descEl: HTMLElement;
  readonly problemEl: HTMLElement;
}

/** Die Zeile einer eigenen Spalte. */
interface ColumnRow {
  /** Schlüssel in `columns`. */
  readonly key: string;
  readonly field: Field;
  readonly row: SettingRow;
  readonly toggleEl: HTMLElement;
  readonly removeEl: HTMLElement;
}

const PAIRS = ['area', 'meeting', 'deadline'] as const;
const MATERIALS = ['script', 'notes', 'summary', 'exercise'] as const;
const FEATURES = [
  'studyPlan',
  'assignees',
  'tasksByProject',
  'allEventsToday',
  'noteTemplates',
] as const satisfies readonly (keyof ProfileFeatures)[];

/**
 * Editor eines eigenen Profils: Name, Begriffe, Spalten, Bausteine und Erkennung. Ein leeres Feld
 * heißt wie in der Vorlage, deren Wort als Platzhalter darin steht. Meldungen erscheinen erst, wenn
 * jemand eine Zeile verlässt oder übernehmen will; beim Tippen in ein halb ausgefülltes Paar störten
 * sie.
 */
export class ProfileEditor {
  readonly containerEl: HTMLElement;
  private readonly texts: TranslateProfileEditor;
  private fields: readonly Field[] = [];
  private columns: readonly ColumnRow[] = [];
  /** Wie {@link Profile.hidden}. */
  private readonly hidden: Set<string>;
  private readonly addColumnEl: HTMLElement;
  /** Überschrift nach den Unterlagen; davor kommen neue Spalten. */
  private readonly featuresEl: HTMLElement;
  private readonly touched = new Set<Field['key']>();
  private readonly applyEl: HTMLButtonElement;
  private readonly initial: string;
  private features: ProfileFeatures;
  private recognizesMeetings: boolean;

  constructor(private readonly options: ProfileEditorOptions) {
    const { document, draft } = options;
    this.texts = options.texts;
    const { name, profile } = draft.unsaved ?? draft.start;
    this.features = profile.features;
    this.recognizesMeetings = profile.recognizesMeetings;
    this.hidden = new Set(Object.keys(profile.hidden ?? {}));
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'mycel-profile-editor';
    addTitlebar(this.containerEl, {
      title: this.texts(draft.isNew ? 'profileEditor.new' : 'profileEditor.editTitle'),
      backLabel: this.texts('profileEditor.backToList'),
      onBack: options.onBack,
    });

    this.addField('name', t('properties.name'), options.basedOn, [
      {
        value: name,
        placeholder: this.texts('profileEditor.nameLabel'),
        label: this.texts('profileEditor.nameLabel'),
      },
    ]);
    this.addColumnEl = this.addTerms(profile.terms ?? {});

    this.featuresEl = this.addHeading(this.texts('profileEditor.features'), '').settingEl;
    for (const [key, column] of Object.entries(profile.columns ?? {})) this.addColumn(key, column);
    for (const key of FEATURES) {
      this.addSwitch(
        this.texts(`profileEditor.${key}`),
        this.texts(`profileEditor.${key}Hint`),
        this.features[key],
        (on) => {
          this.features = { ...this.features, [key]: on };
        },
      );
    }
    this.addHeading(this.texts('profileEditor.recognition'), '');
    this.addSwitch(
      this.texts('profileEditor.recognizesMeetings'),
      this.texts('profileEditor.recognizesMeetingsHint'),
      this.recognizesMeetings,
      (on) => {
        this.recognizesMeetings = on;
      },
    );

    const footerEl = document.createElement('div');
    footerEl.className = 'mycel-profile-apply';
    if (options.reloads) {
      const hintEl = document.createElement('span');
      hintEl.className = 'setting-item-description';
      hintEl.textContent = this.texts(
        draft.isNew ? 'profileEditor.applyNew' : 'profileEditor.apply',
      );
      footerEl.append(hintEl);
    }
    this.applyEl = addButton(footerEl, {
      text: t('common.apply'),
      onClick: () => void this.apply(),
    });
    this.applyEl.classList.add('mod-cta');
    this.containerEl.append(footerEl);

    this.update();
    this.initial = JSON.stringify(this.values());
  }

  /** Setzt den Fokus in den Namen; bei einem neuen Profil ist der als Erstes dran. */
  focus(): void {
    const nameEl = this.fields[0]?.inputEls[0];
    nameEl?.focus();
    if (this.options.draft.isNew) nameEl?.select();
  }

  /** Der Entwurf mit allen Eingaben, falls darin etwas noch nicht übernommen ist. */
  unsavedDraft(): (ProfileDraft & { readonly unsaved: OwnProfile }) | null {
    const { draft } = this.options;
    const values = this.values();
    const isChanged = draft.unsaved !== undefined || JSON.stringify(values) !== this.initial;
    return isChanged ? { ...draft, unsaved: values } : null;
  }

  // --- Aufbau ---

  private addHeading(name: string, desc: string): SettingRow {
    return createSettingRow(this.containerEl, { name, desc, heading: true });
  }

  /** Zeilen für alle Begriffe; das Ergebnis ist der Knopf für weitere Spalten. */
  private addTerms(terms: Partial<ProfileTerms>): HTMLElement {
    // Die Zeilen heißen wie in der Vorlage „Leer“: Deren Wörter passen zu jedem Profil.
    const names = profileTerms(PROFILE_TEMPLATES.blank, currentLanguage());
    const { template } = this.options.draft.start.profile;
    const defaults = profileTerms(PROFILE_TEMPLATES[template], currentLanguage());

    this.addHeading(this.texts('profileEditor.terms'), this.texts('profileEditor.termsHint'));
    for (const key of PAIRS) {
      const [name] = names[key];
      const desc = key === 'deadline' ? '' : this.texts(`profileEditor.${key}Hint`);
      this.addField(
        key,
        name,
        desc,
        ([this.texts('profileEditor.one'), this.texts('profileEditor.many')] as const).map(
          (form, index) => ({
            value: terms[key]?.[index] ?? '',
            placeholder: defaults[key][index] ?? '',
            label: `${name}, ${form}`,
          }),
        ),
      );
    }
    const heading = this.addHeading(
      this.texts('profileEditor.materials'),
      this.texts('profileEditor.materialsHint'),
    );
    const addColumnEl = addButton(heading.controlEl, {
      text: this.texts('profileEditor.addColumn'),
      onClick: () => {
        this.addColumn(newColumnKey(), '').field.inputEls[0]?.focus();
        this.update();
      },
    });
    for (const key of MATERIALS) {
      const label = names[key];
      const input = { value: terms[key] ?? '', placeholder: defaults[key], label };
      const { row } = this.addField(key, label, '', [input], key);
      const toggleEl = this.addVisibility(row, key);
      toggleEl.setAttribute('aria-label', this.texts('profileEditor.showColumn', { name: label }));
    }
    return addColumnEl;
  }

  /** Zeile einer eigenen Spalte, unter den übrigen. */
  private addColumn(key: string, name: string): ColumnRow {
    const placeholder = this.texts('profileEditor.columnExample');
    const input = { value: name, placeholder, label: '' };
    const { field, row } = this.addField(`columns.${key}`, '', '', [input], ownKind(key));
    this.featuresEl.before(row.settingEl);
    const removeEl = addButton(row.controlEl, {
      text: t('common.remove'),
      onClick: () => this.removeColumn(column),
    });
    // Zuletzt, damit alle Schalter untereinander stehen.
    const toggleEl = this.addVisibility(row, ownKind(key));
    const column: ColumnRow = { key, field, row, toggleEl, removeEl };
    this.columns = [...this.columns, column];
    this.numberColumns();
    return column;
  }

  private removeColumn(column: ColumnRow): void {
    this.columns = this.columns.filter((each) => each !== column);
    this.fields = this.fields.filter((each) => each !== column.field);
    this.hidden.delete(ownKind(column.key));
    this.addColumnEl.focus();
    column.row.settingEl.remove();
    this.numberColumns();
    this.update();
  }

  /** Eigene Spalten heißen im Editor nach ihrer Stelle; ihr Name ist ja gerade in Arbeit. */
  private numberColumns(): void {
    for (const [index, { field, row, toggleEl, removeEl }] of this.columns.entries()) {
      const name = this.texts('profileEditor.column', { number: index + 1 });
      row.nameEl.textContent = name;
      field.inputEls[0]?.setAttribute('aria-label', name);
      toggleEl.setAttribute('aria-label', this.texts('profileEditor.showColumn', { name }));
      removeEl.setAttribute('aria-label', this.texts('profileEditor.removeColumn', { name }));
    }
  }

  /** Schalter, der eine Spalte zeigt oder ausblendet; seine Beschriftung setzt der Aufrufer. */
  private addVisibility({ controlEl }: SettingRow, kind: MaterialKind): HTMLElement {
    return addToggle(controlEl, {
      value: !this.hidden.has(kind),
      label: '',
      onChange: (isShown) => {
        if (isShown) this.hidden.delete(kind);
        else this.hidden.add(kind);
        this.update();
      },
    });
  }

  private addField(
    key: Field['key'],
    name: string,
    desc: string,
    inputs: readonly { value: string; placeholder: string; label: string }[],
    kind: MaterialKind | null = null,
  ): { readonly field: Field; readonly row: SettingRow } {
    const row = createSettingRow(this.containerEl, { name, desc });
    const problemEl = this.addProblem(row, key);
    const inputEls = inputs.map((input) => {
      const inputEl = addTextInput(row.controlEl, { ...input, onChange: () => this.update() });
      inputEl.setAttribute('aria-describedby', problemEl.id);
      inputEl.addEventListener('input', () => this.update());
      return inputEl;
    });
    row.controlEl.addEventListener('focusout', ({ relatedTarget }) => {
      // Von der Einzahl zur Mehrzahl: Das Paar ist noch in Arbeit.
      if (row.controlEl.contains(relatedTarget as Node | null)) return;
      this.touched.add(key);
      this.update();
    });
    const field: Field = { key, kind, inputEls, descEl: row.descEl, problemEl };
    this.fields = [...this.fields, field];
    return { field, row };
  }

  private addProblem({ descEl }: SettingRow, key: string): HTMLElement {
    const problemEl = descEl.ownerDocument.createElement('div');
    problemEl.className = 'setting-item-error';
    problemEl.id = `mycel-profile-problem-${key}`;
    descEl.after(problemEl);
    return problemEl;
  }

  private addSwitch(
    name: string,
    desc: string,
    value: boolean,
    onChange: (on: boolean) => void,
  ): void {
    const { controlEl } = createSettingRow(this.containerEl, { name, desc });
    addToggle(controlEl, { value, label: name, onChange });
  }

  // --- Werte ---

  /** Die Eingaben, wie sie dastehen; leere Begriffe fehlen. */
  private values(): OwnProfile {
    const textsIn = ({ inputEls }: Field) => inputEls.map(({ value }) => value.trim());
    const texts = (key: Field['key']) => textsIn(this.fields.find((field) => field.key === key)!);
    const columns = this.columns.map(({ key, field }) => [key, textsIn(field)[0] ?? ''] as const);
    const entries = [...PAIRS, ...MATERIALS].flatMap((key) => {
      const words = texts(key);
      return words.some(Boolean) ? [[key, words.length > 1 ? words : words[0]] as const] : [];
    });
    return {
      name: texts('name')[0] ?? '',
      profile: {
        ...this.options.draft.start.profile,
        terms: Object.fromEntries(entries) as Partial<ProfileTerms>,
        columns: Object.fromEntries(columns),
        // Sortiert, damit zweimal Umschalten nicht als Änderung zählt.
        hidden: Object.fromEntries([...this.hidden].sort().map((kind) => [kind, true as const])),
        features: this.features,
        recognizesMeetings: this.recognizesMeetings,
      },
    };
  }

  /** Prüft alles und zeigt, was in den schon verlassenen Zeilen nicht geht. */
  private update(): CheckedProfile {
    const checked = checkProfile(this.values());
    for (const { key, kind, inputEls, descEl, problemEl } of this.fields) {
      const problem = this.touched.has(key)
        ? checked.problems.find(({ field }) => field === key)
        : undefined;
      problemEl.textContent = problem?.message ?? '';
      problemEl.hidden = !problem;
      for (const inputEl of inputEls) inputEl.setAttribute('aria-invalid', String(!!problem));
      if (kind) {
        descEl.textContent = this.hidden.has(kind) ? this.texts('profileEditor.columnHidden') : '';
      }
      if (key === 'deadline') {
        const { lessonNote: note, exam: property } = vaultWords(currentLanguage(), checked.profile);
        descEl.textContent = this.texts('profileEditor.deadlineHint', { note, property });
      }
    }
    return checked;
  }

  private async apply(): Promise<void> {
    for (const { key } of this.fields) this.touched.add(key);
    const { problems: _, ...own } = this.update();
    const wrong = this.fields.find(({ problemEl }) => !problemEl.hidden);
    if (wrong) {
      const [first, ...others] = wrong.inputEls;
      return (others.find(({ value }) => !value.trim() && first?.value.trim()) ?? first)?.focus();
    }
    this.applyEl.disabled = true;
    await this.options.onApply(own);
    this.applyEl.disabled = false;
  }
}

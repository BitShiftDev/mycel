import { checkProfile, type CheckedProfile, type OwnProfile } from '@mycel/core';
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
  readonly key: 'name' | keyof ProfileTerms;
  readonly inputEls: readonly HTMLInputElement[];
  readonly descEl: HTMLElement;
  readonly problemEl: HTMLElement;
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
 * Editor eines eigenen Profils: Name, Begriffe, Bausteine und Erkennung. Ein leeres Feld heißt wie
 * in der Vorlage, deren Wort als Platzhalter darin steht. Meldungen erscheinen erst, wenn jemand
 * eine Zeile verlässt oder übernehmen will; beim Tippen in ein halb ausgefülltes Paar störten sie.
 */
export class ProfileEditor {
  readonly containerEl: HTMLElement;
  private readonly texts: TranslateProfileEditor;
  private readonly fields: Field[] = [];
  private readonly touched = new Set<Field['key']>();
  private readonly hintEl: HTMLElement;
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
    this.addTerms(profile.terms ?? {});

    this.addHeading(this.texts('profileEditor.features'), '');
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
    this.hintEl = document.createElement('span');
    this.hintEl.className = 'setting-item-description';
    if (options.reloads)
      this.hintEl.textContent = this.texts(
        draft.isNew ? 'profileEditor.applyNew' : 'profileEditor.apply',
      );
    footerEl.append(this.hintEl);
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

  private addHeading(name: string, desc: string): void {
    createSettingRow(this.containerEl, { name, desc, heading: true });
  }

  private addTerms(terms: Partial<ProfileTerms>): void {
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
    this.addHeading(
      this.texts('profileEditor.materials'),
      this.texts('profileEditor.materialsHint'),
    );
    for (const key of MATERIALS) {
      const label = names[key];
      this.addField(key, label, '', [
        { value: terms[key] ?? '', placeholder: defaults[key], label },
      ]);
    }
  }

  private addField(
    key: Field['key'],
    name: string,
    desc: string,
    inputs: readonly { value: string; placeholder: string; label: string }[],
  ): void {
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
    this.fields.push({ key, inputEls, descEl: row.descEl, problemEl });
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
    const texts = (key: Field['key']) =>
      this.fields.find((field) => field.key === key)!.inputEls.map(({ value }) => value.trim());
    const entries = [...PAIRS, ...MATERIALS].flatMap((key) => {
      const words = texts(key);
      return words.some(Boolean) ? [[key, words.length > 1 ? words : words[0]] as const] : [];
    });
    return {
      name: texts('name')[0] ?? '',
      profile: {
        ...this.options.draft.start.profile,
        terms: Object.fromEntries(entries) as Partial<ProfileTerms>,
        features: this.features,
        recognizesMeetings: this.recognizesMeetings,
      },
    };
  }

  /** Prüft alles und zeigt, was in den schon verlassenen Zeilen nicht geht. */
  private update(): CheckedProfile {
    const checked = checkProfile(this.values());
    for (const { key, inputEls, descEl, problemEl } of this.fields) {
      const problem = this.touched.has(key)
        ? checked.problems.find(({ field }) => field === key)
        : undefined;
      problemEl.textContent = problem?.message ?? '';
      problemEl.hidden = !problem;
      for (const inputEl of inputEls) inputEl.setAttribute('aria-invalid', String(!!problem));
      if (key === 'deadline') {
        const { lessonNote: note, exam: property } = vaultWords(currentLanguage(), checked.profile);
        descEl.textContent = this.texts('profileEditor.deadlineHint', { note, property });
      }
    }
    return checked;
  }

  private async apply(): Promise<void> {
    for (const { key } of this.fields) this.touched.add(key);
    const { problems, ...own } = this.update();
    const wrong = this.fields.find(({ problemEl }) => !problemEl.hidden);
    if (wrong) {
      const [first, ...others] = wrong.inputEls;
      return (others.find(({ value }) => !value.trim() && first?.value.trim()) ?? first)?.focus();
    }
    if (problems.length > 0) {
      // Eigene Spalten haben hier noch keine Felder; wer sie von Hand einträgt, sieht so den Grund.
      this.hintEl.textContent = problems.map(({ message }) => message).join(' ');
      return;
    }
    this.applyEl.disabled = true;
    await this.options.onApply(own);
    this.applyEl.disabled = false;
  }
}

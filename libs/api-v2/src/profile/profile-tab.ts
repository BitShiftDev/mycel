import {
  newProfileKey,
  type ImportedProfile,
  type OwnProfile,
  type RejectedProfile,
} from '@mycel/core';
import {
  PROFILE_TEMPLATE_IDS,
  PROFILE_TEMPLATES,
  t,
  type Profile,
  type ProfileTemplateId,
  type TranslateProfileEditor,
} from '@mycel/i18n';
import { uniqueName } from '../appearance/appearance';
import type { SettingTabView } from '../settings/lazy-setting-tab';
import { addButton, createSettingRow } from '../settings/setting-row';
import { ProfileEditor, type ProfileDraft } from './profile-editor';
import { addTitlebar } from './profile-titlebar';

/** Die Profile des offenen Vaults. Fehler beim Speichern meldet, wer das hier bereitstellt. */
export interface ProfileControl {
  /** Kennung des geltenden Profils. */
  readonly current: string;
  /** Eigene Profile und was sich davon nicht wählen lässt; jedes Mal neu gelesen. */
  stored(): {
    readonly own: readonly OwnProfile[];
    readonly rejected: readonly RejectedProfile[];
  };
  /** Eigene Profile, die auf diesem Gerät als Vorlage gesichert sind. */
  templates(): readonly OwnProfile[];
  /** Der Eintrag eines Profils aus {@link stored}, so wie er in der Datei steht. */
  entry(id: string): unknown;
  /** Dasselbe für eine Vorlage aus {@link templates}. */
  templateEntry(id: string): unknown;
  /** Meldet, wenn sich {@link stored} oder {@link templates} geändert hat, auch durch den Sync. */
  onChange(listener: () => void): () => void;
  /** Wählt eine Vorlage oder ein eigenes Profil und lädt den Vault neu. */
  choose(id: string): Promise<void>;
  /**
   * Speichert ein Profil und wählt es, wenn es neu ist. `onSaved` läuft, bevor der Vault dafür neu
   * lädt und der Dialog schließt. `source` ist der Eintrag, aus dem ein neues entsteht, siehe
   * {@link ProfileDraft.source}.
   */
  save(profile: OwnProfile, isNew: boolean, onSaved: () => void, source?: unknown): Promise<void>;
  /** Löscht ein Profil und bietet an, das zurückzunehmen. */
  remove(id: string, name: string): Promise<void>;
  /** Sichert ein eigenes Profil als Vorlage für andere Vaults auf diesem Gerät. */
  saveTemplate(id: string, name: string): Promise<void>;
  /** Löscht eine solche Vorlage; wie {@link remove} lässt sich das zurücknehmen. */
  removeTemplate(id: string, name: string): Promise<void>;
  /** Speichert ein eigenes Profil als Datei; wohin, fragt der Dialog des Systems. */
  exportFile(id: string, name: string): void;
  /** Lässt eine solche Datei wählen. Steht darin kein Profil, meldet es das selbst. */
  importFile(onRead: (imported: ImportedProfile) => void): void;
  /** Sagt, dass ein Entwurf verworfen ist, und bietet an, ihn weiter zu bearbeiten. */
  offerDraft(name: string, resume: () => void): void;
  /** Öffnet den Einstellungsdialog mit diesem Tab. */
  show(): void;
}

/** Bedienelement der ersten Vorlage auf der Seite „Neues Profil“. */
const FIRST_TEMPLATE = `template:${PROFILE_TEMPLATE_IDS[0]}`;

const templateName = (id: ProfileTemplateId) => t(`profile.${id}`);

/**
 * Inhalt des Tabs „Profil“: die Vorlagen, die eigenen Profile und ihr Editor. Aufgebaut wie die
 * eigenen Farbthemes, nur speichert der Editor erst mit „Übernehmen“, weil der Vault dabei neu lädt.
 */
export class ProfileSettingTab implements SettingTabView {
  private unsubscribe: (() => void) | null = null;
  /** Was der Tab gerade zeigt. */
  private page: 'list' | 'templates' | ProfileEditor = 'list';
  /** Verworfener Entwurf, der beim nächsten Anzeigen wieder aufgeht. */
  private resumed: ProfileDraft | null = null;

  constructor(
    readonly containerEl: HTMLElement,
    private readonly control: ProfileControl,
    private readonly texts: TranslateProfileEditor,
  ) {}

  display(): void {
    this.unsubscribe ??= this.control.onChange(() => {
      if (this.page === 'list') this.showList();
      else if (this.page === 'templates') this.showTemplates();
    });
    const draft = this.resumed;
    this.resumed = null;
    if (draft) this.openEditor(draft);
    else this.showList();
  }

  hide(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.leaveEditor();
    this.containerEl.replaceChildren();
  }

  // --- Liste ---

  private showList(focus?: string): void {
    this.leaveEditor();
    const { containerEl, control } = this;
    const focused = this.focusedSetting();
    containerEl.replaceChildren();
    const { own, rejected } = control.stored();

    createSettingRow(containerEl, {
      name: t('profile.title'),
      desc: this.texts('profileEditor.hint'),
    });
    for (const id of PROFILE_TEMPLATE_IDS) {
      this.addProfile(id, templateName(id), t(`profile.${id}Text`));
    }

    const heading = createSettingRow(containerEl, {
      name: this.texts('profileEditor.own'),
      desc: this.texts('profileEditor.ownHint'),
      heading: true,
    });
    addButton(heading.controlEl, {
      text: this.texts('profileEditor.new'),
      onClick: () => {
        this.showTemplates(FIRST_TEMPLATE);
        this.scrollToTop();
      },
    }).setAttribute('data-setting', 'new');
    addButton(heading.controlEl, {
      text: this.texts('profileEditor.import'),
      label: this.texts('profileEditor.importLabel'),
      onClick: () => control.importFile((imported) => this.openImported(imported)),
    }).setAttribute('data-setting', 'import');
    for (const each of own) {
      const { id, template } = each.profile;
      const { add } = this.addProfile(id, each.name, this.basedOn(template));
      add('edit', t('appearance.edit'), this.texts('profileEditor.editNamed', each), () =>
        this.openEditor({ start: each, isNew: false }),
      );
      add(
        'copy',
        t('appearance.duplicate'),
        this.texts('profileEditor.duplicateNamed', each),
        () => {
          const name = uniqueName(t('appearance.copyOf', each), own);
          this.openEditor({
            start: newProfile(name, each.profile),
            isNew: true,
            source: control.entry(id),
          });
        },
      );
      add(
        'save',
        this.texts('profileEditor.saveTemplate'),
        this.texts('profileEditor.saveNamed', each),
        () => void control.saveTemplate(id, each.name),
      );
      add(
        'export',
        this.texts('profileEditor.export'),
        this.texts('profileEditor.exportNamed', each),
        () => control.exportFile(id, each.name),
      );
      this.addRemove(add, id, each.name);
    }
    for (const each of rejected) {
      const { descEl, add } = this.addRow(each.id, each.name, this.texts('profileEditor.rejected'));
      descEl.classList.add('mycel-profile-rejected');
      descEl.append(problemList(descEl.ownerDocument, each));
      const { draft } = each;
      if (draft) {
        add('edit', t('appearance.edit'), this.texts('profileEditor.editNamed', each), () =>
          this.openEditor({ start: draft, isNew: false }),
        );
      }
      this.addRemove(add, each.id, each.name);
    }
    this.focus(focus ?? focused);
  }

  private addRow(id: string, name: string, desc: string) {
    const { descEl, controlEl } = createSettingRow(this.containerEl, { name, desc });
    const add = (action: string, text: string, label: string, onClick: () => void) =>
      addButton(controlEl, { text, label, onClick }).setAttribute(
        'data-setting',
        `${action}:${id}`,
      );
    return { descEl, add };
  }

  /** Zeile eines Profils, das sich wählen lässt. */
  private addProfile(id: string, name: string, desc: string) {
    const isCurrent = id === this.control.current;
    const row = this.addRow(id, name, isCurrent ? `${desc}. ${t('appearance.inUse')}` : desc);
    if (!isCurrent) {
      row.add(
        'use',
        t('appearance.use'),
        this.texts('profileEditor.useNamed', { name }),
        () => void this.control.choose(id),
      );
    }
    return row;
  }

  private addRemove(
    add: ReturnType<ProfileSettingTab['addRow']>['add'],
    id: string,
    name: string,
  ): void {
    add('delete', t('common.delete'), this.texts('profileEditor.deleteNamed', { name }), () => {
      this.focus('new');
      void this.control.remove(id, name);
    });
  }

  /**
   * Neuzeichnen ersetzt die Elemente; damit springt der Fokus danach zurück aufs gleiche
   * Bedienelement.
   */
  private focusedSetting(): string | null {
    const { activeElement } = this.containerEl.ownerDocument;
    return this.containerEl.contains(activeElement)
      ? (activeElement?.getAttribute('data-setting') ?? null)
      : null;
  }

  private focus(key: string | null | undefined): void {
    const all = this.containerEl.querySelectorAll<HTMLElement>('[data-setting]');
    if (key) [...all].find((el) => el.getAttribute('data-setting') === key)?.focus();
  }

  // --- Neues Profil ---

  /** Fragt, mit welcher Vorlage das neue Profil beginnt. */
  private showTemplates(focus?: string): void {
    this.page = 'templates';
    const { containerEl, control } = this;
    const focused = this.focusedSetting();
    containerEl.replaceChildren();
    addTitlebar(containerEl, {
      title: this.texts('profileEditor.new'),
      backLabel: this.texts('profileEditor.backToList'),
      onBack: () => this.showList('new'),
    });
    createSettingRow(containerEl, {
      name: this.texts('profileEditor.template'),
      desc: this.texts('profileEditor.templateHint'),
    });
    for (const id of PROFILE_TEMPLATE_IDS) {
      this.addTemplate(id, templateName(id), t(`profile.${id}Text`), () => ({
        start: newProfile('', PROFILE_TEMPLATES[id]),
      }));
    }
    const saved = control.templates();
    if (saved.length > 0) {
      createSettingRow(containerEl, {
        name: this.texts('profileEditor.savedTemplates'),
        desc: this.texts('profileEditor.savedTemplatesHint'),
        heading: true,
      });
    }
    for (const { name, profile } of saved) {
      const { id, template } = profile;
      const add = this.addTemplate(id, name, this.basedOn(template), () => ({
        start: newProfile(uniqueName(name, control.stored().own), profile),
        source: control.templateEntry(id),
      }));
      add(
        'delete',
        t('common.delete'),
        this.texts('profileEditor.deleteTemplateNamed', { name }),
        () => {
          this.focus(FIRST_TEMPLATE);
          void control.removeTemplate(id, name);
        },
      );
    }
    this.focus(focus ?? focused);
  }

  /** Zeile einer Vorlage, mit der ein neues Profil beginnen kann. */
  private addTemplate(
    id: string,
    name: string,
    desc: string,
    draft: () => Pick<ProfileDraft, 'start' | 'source'>,
  ) {
    const { add } = this.addRow(id, name, desc);
    add('template', t('common.select'), this.texts('profileEditor.selectNamed', { name }), () =>
      this.openEditor({ ...draft(), isNew: true }),
    );
    return add;
  }

  // --- Editor ---

  private openEditor(draft: ProfileDraft): void {
    this.leaveEditor();
    const { id, template } = draft.start.profile;
    const editor = new ProfileEditor({
      document: this.containerEl.ownerDocument,
      texts: this.texts,
      draft,
      basedOn: this.basedOn(template),
      reloads: draft.isNew || id === this.control.current,
      onBack: () => this.showList(draft.isNew ? 'new' : `edit:${id}`),
      onApply: (profile) =>
        this.control.save(
          profile,
          draft.isNew,
          () => {
            this.page = 'list';
            this.showList(`edit:${id}`);
          },
          draft.source,
        ),
    });
    this.page = editor;
    this.containerEl.replaceChildren(editor.containerEl);
    this.scrollToTop();
    editor.focus();
  }

  /** Zeigt ein Profil aus einer Datei im Editor; es gilt erst mit „Übernehmen“. */
  private openImported({ name, profile, entry }: ImportedProfile): void {
    // Der Dialog kann schon zu sein, bis die Datei gelesen ist.
    if (!this.unsubscribe) return;
    const { own } = this.control.stored();
    this.openEditor({
      start: { name: uniqueName(name, own), profile },
      isNew: true,
      source: entry,
    });
  }

  /** Verlässt den Editor; was darin noch nicht übernommen ist, lässt sich zurückholen. */
  private leaveEditor(): void {
    const editor = this.page;
    this.page = 'list';
    if (!(editor instanceof ProfileEditor)) return;
    const draft = editor.unsavedDraft();
    if (!draft) return;
    this.control.offerDraft(draft.unsaved.name.trim() || this.texts('profileEditor.new'), () => {
      if (this.unsubscribe) return this.openEditor(draft);
      this.resumed = draft;
      this.control.show();
    });
  }

  private basedOn(template: ProfileTemplateId): string {
    return this.texts('profileEditor.basedOn', { name: templateName(template) });
  }

  private scrollToTop(): void {
    this.containerEl.parentElement?.scrollTo?.({ top: 0 });
  }
}

const newProfile = (name: string, source: Profile): OwnProfile => ({
  name,
  profile: { ...source, id: newProfileKey() },
});

/** Nennt je Fehler den Schlüssel in der Datei; wer sie von Hand ändert, sucht danach. */
function problemList(document: Document, { problems }: RejectedProfile): HTMLElement {
  const listEl = document.createElement('ul');
  for (const { field, message } of problems) {
    const itemEl = document.createElement('li');
    const keyEl = document.createElement('code');
    keyEl.textContent = field;
    itemEl.append(keyEl, ` ${message}`);
    listEl.append(itemEl);
  }
  return listEl;
}

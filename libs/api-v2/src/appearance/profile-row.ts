import type { RejectedProfile } from '@mycel/core';
import { PROFILE_TEMPLATE_IDS, t } from '@mycel/i18n';
import { addDropdown, createSettingRow } from '../settings/setting-row';

/** Die Profile des offenen Vaults. */
export interface ProfileControl {
  /** Kennung des geltenden Profils. */
  readonly profile: string;
  /** Eigene Profile und was sich davon nicht wählen lässt; bei jedem Öffnen neu gelesen. */
  own(): {
    readonly choices: readonly { readonly id: string; readonly name: string }[];
    readonly rejected: readonly RejectedProfile[];
  };
  /** Speichert die Wahl und lädt den Vault neu. */
  choose(id: string): void;
}

/** Zeile „Profil“ im Tab „Darstellung“. */
export class ProfileRow {
  constructor(private readonly control: ProfileControl) {}

  render(containerEl: HTMLElement): void {
    const { choices, rejected } = this.control.own();
    const { controlEl, descEl } = createSettingRow(containerEl, {
      name: t('profile.title'),
      desc: t('profile.hint'),
    });
    for (const profile of rejected) renderProblems(descEl, profile);
    addDropdown(controlEl, {
      entries: [
        ...PROFILE_TEMPLATE_IDS.map((id) => [id, t(`profile.${id}`)] as const),
        ...choices.map(({ id, name }) => [id, name] as const),
      ],
      value: this.control.profile,
      label: t('profile.title'),
      onChange: (id) => this.control.choose(id),
    }).setAttribute('data-setting', 'profile');
  }
}

/** Nennt je Fehler den Schlüssel in der Datei, denn dort muss man ihn beheben. */
function renderProblems(parent: HTMLElement, { name, problems }: RejectedProfile): void {
  const noteEl = parent.ownerDocument.createElement('div');
  noteEl.className = 'mycel-profile-rejected mod-warning';
  noteEl.textContent = t('profile.rejected', { name });
  const listEl = parent.ownerDocument.createElement('ul');
  for (const { field, message } of problems) {
    const itemEl = parent.ownerDocument.createElement('li');
    const keyEl = parent.ownerDocument.createElement('code');
    keyEl.textContent = field;
    itemEl.append(keyEl, ` ${message}`);
    listEl.append(itemEl);
  }
  noteEl.append(listEl);
  parent.append(noteEl);
}

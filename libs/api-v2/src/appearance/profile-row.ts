import { PROFILE_TEMPLATE_IDS, t, type ProfileTemplateId } from '@mycel/i18n';
import { addDropdown, createSettingRow } from '../settings/setting-row';

/** Das Profil des offenen Vaults. */
export interface ProfileControl {
  readonly profile: ProfileTemplateId;
  /** Speichert die Wahl und lädt den Vault neu. */
  choose(profile: ProfileTemplateId): void;
}

/** Zeile „Profil“ im Tab „Darstellung“. */
export class ProfileRow {
  constructor(private readonly control: ProfileControl) {}

  render(containerEl: HTMLElement): void {
    const { controlEl } = createSettingRow(containerEl, {
      name: t('profile.title'),
      desc: t('profile.hint'),
    });
    addDropdown(controlEl, {
      entries: PROFILE_TEMPLATE_IDS.map((profile) => [profile, t(`profile.${profile}`)] as const),
      value: this.control.profile,
      label: t('profile.title'),
      onChange: (value) => this.control.choose(value as ProfileTemplateId),
    }).setAttribute('data-setting', 'profile');
  }
}

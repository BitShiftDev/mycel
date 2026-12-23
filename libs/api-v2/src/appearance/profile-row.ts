import { PROFILES, t, type Profile } from '@mycel/i18n';
import { addDropdown, createSettingRow } from '../settings/setting-row';

/** Das Profil des offenen Vaults. */
export interface ProfileControl {
  readonly profile: Profile;
  /** Speichert die Wahl und lädt den Vault neu. */
  choose(profile: Profile): void;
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
      entries: PROFILES.map((profile) => [profile, t(`profile.${profile}`)] as const),
      value: this.control.profile,
      label: t('profile.title'),
      onChange: (value) => this.control.choose(value as Profile),
    }).setAttribute('data-setting', 'profile');
  }
}

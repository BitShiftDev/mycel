import {
  formerToJson,
  profilesFromJson,
  type RejectedProfile,
  type VaultConfig,
} from '@mycel/core';
import {
  DEFAULT_PROFILE_ID,
  parseProfileId,
  PROFILE_TEMPLATES,
  t,
  type Profile,
  type ProfileTemplateId,
} from '@mycel/i18n';

/** Die Profile eines Vaults stehen in `.mycel/profile.json` und gelten so auf allen Geräten. */
const CONFIG_ID = 'profile';
/** Schlüssel in `localStorage` für die Wahl beim ersten Start. */
export const PROFILE_STORAGE_KEY = 'mycel.profile';

/** Was in einem Vault an Profilen da ist, für `useProfile()`. */
export interface VaultProfiles {
  readonly current: Profile;
  /** Alle weiteren, deren Begriffe im Vault stehen können, auch gelöschte und frühere Fassungen. */
  readonly others: readonly Profile[];
}

/** Ein Profil zur Auswahl in den Einstellungen. */
export interface ProfileChoice {
  readonly id: string;
  readonly name: string;
}

/**
 * Liest die Profile des Vaults. Ohne Wahl gilt `fallback`, die Wahl auf diesem Gerät.
 *
 * `profile` nennt die Vorlage und ist alles, was ältere Versionen von Mycel lesen und schreiben;
 * das eigene Profil steht in `active`. Passt beides nicht zusammen, hat zuletzt eine ältere Version
 * gewählt, und deren Wahl gilt.
 */
export function vaultProfiles(
  config: VaultConfig,
  fallback: ProfileTemplateId | null,
): VaultProfiles {
  const json = config.pluginOptions(CONFIG_ID);
  const { own, former } = profilesFromJson(json);
  const profiles = own.map(({ profile }) => profile);
  const template = parseProfileId(json['profile']);
  const active = profiles.find(
    (each) => each.id === json['active'] && (template === null || template === each.template),
  );
  const current = active ?? PROFILE_TEMPLATES[template ?? fallback ?? DEFAULT_PROFILE_ID];
  return { current, others: [...profiles.filter((each) => each !== current), ...former] };
}

/** Die eigenen Profile zur Auswahl und die, mit denen etwas nicht stimmt. */
export function ownProfileChoices(config: VaultConfig): {
  readonly choices: readonly ProfileChoice[];
  readonly rejected: readonly RejectedProfile[];
} {
  const { own, rejected } = profilesFromJson(config.pluginOptions(CONFIG_ID));
  return { choices: own.map(({ name, profile }) => ({ id: profile.id, name })), rejected };
}

/** Wählt eine Vorlage oder ein eigenes Profil für diesen Vault. */
export function saveVaultProfile(config: VaultConfig, id: string): Promise<void> {
  const template = parseProfileId(id);
  if (template) {
    return config.updatePluginOptions(CONFIG_ID, {
      profile: template,
      active: undefined,
      // Nur so liest Mycel die Wörter von „Leer“ noch, wenn später ein anderes Profil gilt.
      ...(template === 'blank' ? withFormer(config, template, PROFILE_TEMPLATES.blank) : {}),
    });
  }
  const { own } = profilesFromJson(config.pluginOptions(CONFIG_ID));
  const chosen = own.find(({ profile }) => profile.id === id);
  if (!chosen) return Promise.reject(new Error(t('profile.gone', { id })));
  return config.updatePluginOptions(CONFIG_ID, { profile: chosen.profile.template, active: id });
}

/**
 * Änderung an `profile.json`, die sich die Begriffe eines Profils merkt, bevor sie sich ändern oder
 * es verschwindet. Jede Fassung hat einen eigenen Schlüssel, damit der Sync gleichzeitige
 * Umbenennungen behält. Er beginnt mit einem Buchstaben: Reine Zahlen sortiert JSON nach vorn, und
 * die Reihenfolge sagt, welche Fassung neuer ist.
 */
export function withFormer(
  config: VaultConfig,
  key: string,
  profile: Profile,
): Readonly<Record<'former', unknown>> {
  const { former } = config.pluginOptions(CONFIG_ID);
  const known = typeof former === 'object' && !Array.isArray(former) ? former : null;
  return { former: { ...known, [key]: formerToJson(profile) } };
}

/** Die Wahl auf diesem Gerät; sie gilt für neue Vaults und solche ohne eigenes Profil. */
export function storedProfile(storage: Storage | undefined): ProfileTemplateId | null {
  return parseProfileId(storage?.getItem(PROFILE_STORAGE_KEY));
}

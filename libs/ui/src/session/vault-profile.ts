import {
  formerToJson,
  profilesFromJson,
  type OwnProfile,
  type StoredProfiles,
  type VaultConfig,
} from '@mycel/core';
import {
  DEFAULT_PROFILE_ID,
  parseProfileId,
  PROFILE_TEMPLATES,
  t,
  type Profile,
} from '@mycel/i18n';

/** Die Profile eines Vaults stehen in `.mycel/profile.json` und gelten so auf allen Geräten. */
export const CONFIG_ID = 'profile';

/** Was in einem Vault an Profilen da ist, für `useProfile()`. */
export interface VaultProfiles {
  readonly current: Profile;
  /** Alle weiteren, deren Begriffe im Vault stehen können, auch gelöschte und frühere Fassungen. */
  readonly others: readonly Profile[];
}

/**
 * Liest die Profile des Vaults. Ohne Wahl gilt `chosen`, die Wahl auf diesem Gerät: eine Vorlage,
 * ein eigenes Profil des Vaults oder eines aus `saved`, den gesicherten Vorlagen des Geräts.
 *
 * `profile` nennt die Vorlage und ist alles, was ältere Versionen von Mycel lesen und schreiben;
 * das eigene Profil steht in `active`. Passt beides nicht zusammen, hat zuletzt eine ältere Version
 * gewählt, und deren Wahl gilt.
 */
export function vaultProfiles(
  config: VaultConfig,
  chosen: string | null,
  saved: readonly OwnProfile[] = [],
): VaultProfiles {
  const json = config.pluginOptions(CONFIG_ID);
  const { own, former } = profilesFromJson(json);
  const profiles = own.map(({ profile }) => profile);
  const template = parseProfileId(json['profile']);
  const active = profiles.find(
    (each) => each.id === json['active'] && (template === null || template === each.template),
  );
  // Die Fassung im Vault geht vor: Nur sie ändert der Editor.
  const fromDevice =
    template === null
      ? [...profiles, ...saved.map(({ profile }) => profile)].find(({ id }) => id === chosen)
      : undefined;
  const current =
    active ??
    fromDevice ??
    PROFILE_TEMPLATES[template ?? parseProfileId(chosen) ?? DEFAULT_PROFILE_ID];
  return { current, others: [...profiles.filter((each) => each !== current), ...former] };
}

/** Alle eigenen Profile des Vaults, auch die, mit denen etwas nicht stimmt. */
export function storedProfiles(config: VaultConfig): StoredProfiles {
  return profilesFromJson(config.pluginOptions(CONFIG_ID));
}

/** Wählt eine Vorlage oder ein eigenes Profil für diesen Vault. */
export function saveVaultProfile(config: VaultConfig, id: string): Promise<void> {
  const template = parseProfileId(id);
  if (template) {
    return config.updatePluginOptions(CONFIG_ID, {
      profile: template,
      active: undefined,
      // Nur so liest Mycel die Wörter von „Leer“ noch, wenn später ein anderes Profil gilt.
      ...(template === 'blank' ? withFormer(config, { blank: PROFILE_TEMPLATES.blank }) : {}),
    });
  }
  const { own } = storedProfiles(config);
  const chosen = own.find(({ profile }) => profile.id === id);
  if (!chosen) return Promise.reject(new Error(t('profile.gone', { id })));
  return config.updatePluginOptions(CONFIG_ID, { profile: chosen.profile.template, active: id });
}

/** Die Einträge unter `profiles`, wie sie in der Datei stehen. */
export function profileEntries(config: VaultConfig): [string, unknown][] {
  const { profiles } = config.pluginOptions(CONFIG_ID);
  return profiles && typeof profiles === 'object' && !Array.isArray(profiles)
    ? Object.entries(profiles)
    : [];
}

/**
 * Hält im Vault fest, mit welchen Begriffen er gleich arbeitet, wenn sie sonst nur dieses Gerät kennt:
 * „Leer“ unter `former`, eine gesicherte Vorlage unter `profiles`. Ohne das wären Spalten wie
 * „Material“ auf anderen Geräten und nach einem Wechsel nicht mehr zu erkennen. Die Wahl selbst
 * bleibt offen, denn auf einem anderen Gerät kann derselbe Vault als „Studium“ laufen.
 */
export async function recordDeviceProfile(
  config: VaultConfig,
  id: string,
  savedEntries: Readonly<Record<string, unknown>>,
): Promise<void> {
  if (id === 'blank') {
    const { blank } = PROFILE_TEMPLATES;
    if (storedProfiles(config).former.includes(blank)) return;
    return config.updatePluginOptions(CONFIG_ID, withFormer(config, { blank }));
  }
  const profiles = Object.fromEntries(profileEntries(config));
  const entry = savedEntries[id];
  if (entry === undefined || id in profiles) return;
  return config.updatePluginOptions(CONFIG_ID, { profiles: { ...profiles, [id]: entry } });
}

/**
 * Änderung an `profile.json`, die sich die Begriffe von Profilen merkt, bevor sie sich ändern oder
 * verschwinden. Jede Fassung hat einen eigenen Schlüssel, damit der Sync gleichzeitige Umbenennungen
 * behält. Er beginnt mit einem Buchstaben: Reine Zahlen sortiert JSON nach vorn, und die Reihenfolge
 * sagt, welche Fassung neuer ist. Gibt es dieselbe Fassung schon, rückt sie nach hinten, statt sich
 * mit jedem Hin und Her zu verdoppeln.
 */
export function withFormer(
  config: VaultConfig,
  versions: Readonly<Record<string, Profile>>,
): Readonly<Record<string, unknown>> {
  const added = Object.entries(versions).map(([key, each]) => [key, formerToJson(each)] as const);
  if (added.length === 0) return {};
  const { former } = config.pluginOptions(CONFIG_ID);
  const known = typeof former === 'object' && former && !Array.isArray(former) ? former : {};
  const texts = new Set(added.map(([, entry]) => JSON.stringify(entry)));
  const others = Object.entries(known).filter(([, entry]) => !texts.has(JSON.stringify(entry)));
  return { former: Object.fromEntries([...others, ...added]) };
}

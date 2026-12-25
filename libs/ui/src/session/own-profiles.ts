import { newProfileKey, profileToJson, type OwnProfile, type VaultConfig } from '@mycel/core';
import { hasOwnTerms, PROFILE_TEMPLATES, type Profile } from '@mycel/i18n';
import { CONFIG_ID, storedProfiles, withFormer } from './vault-profile';

/**
 * Eigene Profile anlegen, ändern und löschen. Lädt erst mit dem Tab „Profil“ nach; Lesen und Wählen
 * stehen in `vault-profile.ts`, weil jeder Start sie braucht.
 */

function profileEntries(config: VaultConfig): [string, unknown][] {
  const { profiles } = config.pluginOptions(CONFIG_ID);
  return profiles && typeof profiles === 'object' && !Array.isArray(profiles)
    ? Object.entries(profiles)
    : [];
}

/** Die bisherige Fassung für `former`, falls Mycel ihre Begriffe sonst nicht mehr kennt. */
function lostVersion(
  config: VaultConfig,
  id: string,
  next: Profile | null,
): Readonly<Record<string, Profile>> {
  const { own, rejected } = storedProfiles(config);
  const before =
    own.find(({ profile }) => profile.id === id) ?? rejected.find((each) => each.id === id)?.draft;
  if (!before || !hasOwnTerms(before.profile)) return {};
  const isSame = JSON.stringify(before.profile.terms) === JSON.stringify(next?.terms);
  return next && isSame ? {} : { [newProfileKey()]: before.profile };
}

/** Speichert ein neues oder geändertes Profil und wählt es mit `use` für diesen Vault. */
export function saveOwnProfile(
  config: VaultConfig,
  draft: OwnProfile,
  use: boolean,
): Promise<void> {
  const { id, template } = draft.profile;
  const profiles = Object.fromEntries(profileEntries(config));
  return config.updatePluginOptions(CONFIG_ID, {
    ...withFormer(config, lostVersion(config, id, draft.profile)),
    profiles: { ...profiles, [id]: profileToJson(draft, profiles[id]) },
    ...(use ? { profile: template, active: id } : {}),
  });
}

/**
 * Löscht ein Profil; galt es, gilt danach seine Vorlage. Die Funktion im Ergebnis stellt es samt
 * Auswahl wieder her. Sie bekommt die Konfiguration, die dann gilt, denn dazwischen lädt der Vault
 * neu. Der Eintrag in `former` bleibt dabei stehen, er stört nicht.
 */
export async function removeOwnProfile(
  config: VaultConfig,
  id: string,
): Promise<(now: VaultConfig) => Promise<void>> {
  const before = profileEntries(config);
  const at = before.findIndex(([key]) => key === id);
  const removed = before[at];
  if (!removed) return () => Promise.resolve();
  const json = config.pluginOptions(CONFIG_ID);
  const wasActive = json['active'] === id;
  const own = storedProfiles(config).own.find(({ profile }) => profile.id === id);
  const profile = json['profile'] ?? own?.profile.template;
  const left = before.filter(([key]) => key !== id);
  await config.updatePluginOptions(CONFIG_ID, {
    ...withFormer(config, {
      ...lostVersion(config, id, null),
      // Ab jetzt gilt „Leer“ selbst, mit Wörtern, die das Profil vielleicht ersetzt hatte.
      ...(wasActive && profile === 'blank' ? { blank: PROFILE_TEMPLATES.blank } : {}),
    }),
    profiles: left.length > 0 ? Object.fromEntries(left) : undefined,
    ...(wasActive ? { profile, active: undefined } : {}),
  });
  return async (now) => {
    const entries = profileEntries(now);
    if (entries.some(([key]) => key === id)) return;
    const current = now.pluginOptions(CONFIG_ID);
    // Wer inzwischen etwas anderes gewählt hat, behält es.
    const isUnchanged = current['active'] === undefined && current['profile'] === profile;
    await now.updatePluginOptions(CONFIG_ID, {
      profiles: Object.fromEntries([...entries.slice(0, at), removed, ...entries.slice(at)]),
      ...(wasActive && isUnchanged ? { active: id } : {}),
    });
  };
}

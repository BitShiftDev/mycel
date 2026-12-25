import { newProfileKey, profileToJson, type OwnProfile, type VaultConfig } from '@mycel/core';
import { hasOwnTerms, PROFILE_TEMPLATES, type Profile } from '@mycel/i18n';
import { CONFIG_ID, profileEntries, storedProfiles, withFormer } from './vault-profile';

/**
 * Eigene Profile anlegen, ändern und löschen. Lädt erst mit dem Tab „Profil“ nach; Lesen und Wählen
 * stehen in `vault-profile.ts`, weil jeder Start sie braucht.
 */

/** Die bisherige Fassung für `former`, falls Mycel ihre Begriffe sonst nicht mehr kennt. */
function lostVersion(
  config: VaultConfig,
  id: string,
  next: Profile | null,
): Readonly<Record<string, Profile>> {
  const { own, rejected } = storedProfiles(config);
  const before =
    own.find(({ profile }) => profile.id === id) ?? rejected.find((each) => each.id === id)?.draft;
  if (!before || !(hasOwnTerms(before.profile) || before.profile.columns)) return {};
  const words = ({ terms, columns }: Profile) => JSON.stringify([terms, columns]);
  const isSame = next && words(before.profile) === words(next);
  return isSame ? {} : { [newProfileKey()]: before.profile };
}

/**
 * Speichert ein neues oder geändertes Profil und wählt es mit `use` für diesen Vault. `source` ist
 * der Eintrag, aus dem ein neues entsteht, etwa beim Duplizieren oder aus einer Datei.
 */
export function saveOwnProfile(
  config: VaultConfig,
  draft: OwnProfile,
  use: boolean,
  source?: unknown,
): Promise<void> {
  const { id, template } = draft.profile;
  const profiles = Object.fromEntries(profileEntries(config));
  return config.updatePluginOptions(CONFIG_ID, {
    ...withFormer(config, lostVersion(config, id, draft.profile)),
    profiles: { ...profiles, [id]: profileToJson(draft, profiles[id] ?? source) },
    ...(use ? { profile: template, active: id } : {}),
  });
}

/**
 * Löscht ein Profil; galt es (`isCurrent`, auch nur als Wahl des Geräts), gilt danach seine Vorlage.
 * Die Funktion im Ergebnis stellt es samt Auswahl wieder her. Sie bekommt die Konfiguration, die dann
 * gilt, denn dazwischen lädt der Vault neu. Der Eintrag in `former` bleibt dabei stehen, er stört
 * nicht.
 */
export async function removeOwnProfile(
  config: VaultConfig,
  id: string,
  isCurrent: boolean,
): Promise<(now: VaultConfig) => Promise<void>> {
  const before = profileEntries(config);
  const at = before.findIndex(([key]) => key === id);
  const removed = before[at];
  if (!removed) return () => Promise.resolve();
  const json = config.pluginOptions(CONFIG_ID);
  const own = storedProfiles(config).own.find(({ profile }) => profile.id === id);
  const profile = json['profile'] ?? own?.profile.template;
  const left = before.filter(([key]) => key !== id);
  await config.updatePluginOptions(CONFIG_ID, {
    ...withFormer(config, {
      ...lostVersion(config, id, null),
      // Ab jetzt gilt „Leer“ selbst, mit Wörtern, die das Profil vielleicht ersetzt hatte.
      ...(isCurrent && profile === 'blank' ? { blank: PROFILE_TEMPLATES.blank } : {}),
    }),
    profiles: left.length > 0 ? Object.fromEntries(left) : undefined,
    ...(isCurrent ? { profile, active: undefined } : {}),
  });
  return async (now) => {
    const entries = profileEntries(now);
    if (entries.some(([key]) => key === id)) return;
    const current = now.pluginOptions(CONFIG_ID);
    // Wer inzwischen etwas anderes gewählt hat, behält es.
    const isUnchanged = current['active'] === undefined && current['profile'] === profile;
    await now.updatePluginOptions(CONFIG_ID, {
      profiles: Object.fromEntries([...entries.slice(0, at), removed, ...entries.slice(at)]),
      ...(isCurrent && isUnchanged ? { active: id } : {}),
    });
  };
}

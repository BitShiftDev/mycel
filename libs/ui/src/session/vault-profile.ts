import type { VaultConfig } from '@mycel/core';
import { parseProfileId, type ProfileTemplateId } from '@mycel/i18n';

/** Das Profil eines Vaults steht in `.mycel/profile.json` und gilt so auf allen Geräten. */
const CONFIG_ID = 'profile';
/** Schlüssel in `localStorage` für die Wahl beim ersten Start. */
export const PROFILE_STORAGE_KEY = 'mycel.profile';

/** Das für diesen Vault gewählte Profil; `null`, wenn niemand gewählt hat. */
export function vaultProfile(config: VaultConfig): ProfileTemplateId | null {
  return parseProfileId(config.pluginOptions(CONFIG_ID)['profile']);
}

export function saveVaultProfile(config: VaultConfig, profile: ProfileTemplateId): Promise<void> {
  return config.updatePluginOptions(CONFIG_ID, { profile });
}

/** Die Wahl auf diesem Gerät; sie gilt für neue Vaults und solche ohne eigenes Profil. */
export function storedProfile(storage: Storage | undefined): ProfileTemplateId | null {
  return parseProfileId(storage?.getItem(PROFILE_STORAGE_KEY));
}

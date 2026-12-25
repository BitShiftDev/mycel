import { DOCUMENT, inject, Service, signal } from '@angular/core';
import { profilesFromJson, type OwnProfile } from '@mycel/core';

/** Schlüssel in `localStorage` für die Wahl beim ersten Start. */
const CHOICE_KEY = 'mycel.profile';
/** Schlüssel für die gesicherten Vorlagen, aufgebaut wie `profiles` in `.mycel/profile.json`. */
const SAVED_KEY = 'mycel.profiles';

type Entries = Readonly<Record<string, unknown>>;

/**
 * Was dieses Gerät über Profile weiß: die Wahl auf der Startseite und eigene Profile, die jemand als
 * Vorlage für andere Vaults gesichert hat. Ein Vault bekommt davon eine Kopie; ihm nimmt niemand sein
 * Profil weg, der die Vorlage hier entfernt oder ändert.
 */
@Service()
export class DeviceProfiles {
  private readonly storage = inject(DOCUMENT).defaultView?.localStorage;

  /**
   * Kennung des gewählten Profils; `null` ohne Wahl. Sie gilt für neue Vaults und solche ohne
   * eigenes. Die Vorlage dazu kann inzwischen fehlen; Vaults, die sie schon haben, nutzen sie weiter.
   */
  readonly chosen = signal(this.storage?.getItem(CHOICE_KEY) ?? null);
  /** Die gesicherten Vorlagen, soweit sie sich verwenden lassen. */
  readonly saved = signal<readonly OwnProfile[]>(this.read());

  choose(id: string): void {
    this.chosen.set(id);
    this.storage?.setItem(CHOICE_KEY, id);
  }

  /** Die gesicherten Vorlagen, wie sie im Speicher stehen. */
  entries(): Entries {
    try {
      const json: unknown = JSON.parse(this.storage?.getItem(SAVED_KEY) ?? '{}');
      return json && typeof json === 'object' && !Array.isArray(json) ? (json as Entries) : {};
    } catch {
      return {};
    }
  }

  /**
   * Sichert den Eintrag eines Profils aus `profile.json` oder entfernt ihn mit `undefined`. Dieselbe
   * Kennung ersetzt ihre frühere Fassung. Die Funktion im Ergebnis nimmt es zurück.
   */
  save(id: string, entry: unknown): () => void {
    const { [id]: before, ...others } = this.entries();
    // `JSON.stringify` lässt `undefined` weg.
    this.storage?.setItem(SAVED_KEY, JSON.stringify({ ...others, [id]: entry }));
    this.saved.set(this.read());
    return () => void this.save(id, before);
  }

  private read(): readonly OwnProfile[] {
    return profilesFromJson({ profiles: this.entries() }).own;
  }
}

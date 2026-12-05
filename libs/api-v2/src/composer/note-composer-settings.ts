/** Was beim Auslagern an die Stelle der Auswahl tritt. */
export type ReplacementText = 'link' | 'embed' | 'none';

/** Einstellungen des Kern-Plugins `note-composer`, Format von `note-composer.json`. */
export interface NoteComposerSettings {
  readonly replacementText: ReplacementText;
  /** Pfad der Vorlage für ausgelagerte Notizen; leer für keine. */
  readonly template: string;
}

/** Liest `note-composer.json`; leere oder kaputte Werte bekommen die Voreinstellung. */
export function noteComposerSettingsFromJson(json: Record<string, unknown>): NoteComposerSettings {
  const replacement = json['replacementText'];
  const template = json['template'];
  return {
    replacementText: replacement === 'embed' || replacement === 'none' ? replacement : 'link',
    template: typeof template === 'string' ? template.trim() : '',
  };
}

import type { Session } from 'electron';
import type { DictionaryEvent, SpellcheckSession } from './spellcheck-settings';

/**
 * Verbindet Electrons `Session` mit {@link SpellcheckSession}. `Session.on` ist je Ereignis
 * überladen und lässt sich nicht mit einem Ereignisnamen als Wert aufrufen; deshalb steht jedes
 * Ereignis einzeln da. Die Sprache kommt als zweites Argument jedes dieser Ereignisse.
 */
export function electronSpellcheckSession(session: Session): SpellcheckSession {
  return {
    isSpellCheckerEnabled: () => session.isSpellCheckerEnabled(),
    setSpellCheckerEnabled: (enable) => session.setSpellCheckerEnabled(enable),
    getSpellCheckerLanguages: () => session.getSpellCheckerLanguages(),
    setSpellCheckerLanguages: (languages) => session.setSpellCheckerLanguages(languages),
    get availableSpellCheckerLanguages() {
      return session.availableSpellCheckerLanguages;
    },
    addWordToSpellCheckerDictionary: (word) => session.addWordToSpellCheckerDictionary(word),
    removeWordFromSpellCheckerDictionary: (word) =>
      session.removeWordFromSpellCheckerDictionary(word),
    listWordsInSpellCheckerDictionary: () => session.listWordsInSpellCheckerDictionary(),
    onDictionaryEvent: (listener) => {
      const forward = (event: DictionaryEvent) => (_event: unknown, language: string) =>
        listener(event, language);
      session.on('spellcheck-dictionary-initialized', forward('initialized'));
      session.on('spellcheck-dictionary-download-begin', forward('download-begin'));
      session.on('spellcheck-dictionary-download-success', forward('download-success'));
      session.on('spellcheck-dictionary-download-failure', forward('download-failure'));
    },
  };
}

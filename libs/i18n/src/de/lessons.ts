/** Termine eines Fachs, ihre Unterlagen und woran Mycel sie erkennt. */
export const lessons = {
  script: 'Skript',
  notes: 'Mitschrift',
  summary: 'Zusammenfassung',
  exercise: 'Übung',
  session: 'Termin {{number}}',
  sessionNamed: 'Termin {{number}}: {{topic}}',
  nameFits: '„{{name}}“ passt zum Dateinamen.',
  namedLike: 'Heißt wie „{{name}}“ dort.',
  wordInNames: '„{{word}}“ steht dort auch in anderen Dateinamen.',
  topicOfSession: '„{{word}}“ ist das Thema von Termin {{number}}.',
  topicKnown: '„{{word}}“ kommt dort als Thema vor.',
  dayOfSession: 'Der {{day}} ist der Tag von Termin {{number}}.',
} as const;

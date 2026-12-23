/** Leseansicht und Live-Vorschau: Einbettungen, Formeln und Diagramme. */
export const rendering = {
  notCreated: '„{{path}}“ ist noch nicht angelegt.',
  alreadyEmbedded: '„{{name}}“ ist hier schon eingebettet.',
  sectionMissing: '„{{section}}“ gibt es in „{{name}}“ nicht.',
  mathFailed: 'Die Formel ließ sich nicht darstellen.',
  drawingDiagram: 'Diagramm wird gezeichnet …',
  diagramFailed: 'Das Diagramm ließ sich nicht zeichnen: {{reason}}',
  pdfFailed: 'PDF.js ließ sich nicht starten.',
  loadFailed: '„{{url}}“ ließ sich nicht laden. Ist die Installation vollständig?',
} as const;

const ENTITIES: Readonly<Record<string, string>> = {
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&amp;': '&',
};
const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;

/** Beschreibungen kommen oft als HTML; angezeigt wird einfacher Text mit seinen Zeilen. */
export function plainText(text: string): string {
  return text
    .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(?:nbsp|lt|gt|quot|#39|amp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Webadressen in den Texten eines Termins, etwa der Link zum Webinar, jede einmal. */
export function linksIn(texts: readonly string[]): string[] {
  const links = texts.flatMap((text) =>
    [...text.replaceAll('&amp;', '&').matchAll(URL_PATTERN)].map(([url]) =>
      // Satzzeichen am Ende gehören zum Satz.
      url.replace(/[.,;:!?)\]]+$/, ''),
    ),
  );
  return [...new Set(links)];
}

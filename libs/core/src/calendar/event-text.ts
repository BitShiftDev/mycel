const ENTITIES: Readonly<Record<string, string>> = {
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&amp;': '&',
};
const TAG_PATTERN = /<\/?[a-z][^>]*>/gi;
const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;

/** Wiederholt, weil „<<b>i>“ erst durch das Entfernen von „<b>“ zu einem Tag wird. */
function withoutTags(text: string): string {
  let previous: string;
  let result = text;
  do {
    previous = result;
    result = previous.replace(TAG_PATTERN, '');
  } while (result !== previous);
  return result;
}

/** Beschreibungen kommen oft als HTML; angezeigt wird einfacher Text mit seinen Zeilen. */
export function plainText(text: string): string {
  const withLineBreaks = text.replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n');
  return withoutTags(withLineBreaks)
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

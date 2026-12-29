/**
 * Android vergleicht Versionen nur an einer Zahl und verweigert Pakete mit einer kleineren. Aus
 * `1.2.3-beta.4` wird 10203304, ein Release ohne Zusatz bekommt 999 und liegt damit über all
 * seinen Vorabversionen.
 *
 * @param {string} version
 */
export function versionCodeOf(version) {
  const match = /^(\d{1,3})\.(\d{1,2})\.(\d{1,2})(?:-(alpha|beta|rc)\.(\d{1,2}))?$/.exec(version);
  if (!match)
    throw new Error(`Aus „${version}“ lässt sich keine Versionsnummer für Android bilden.`);
  const [, major, minor, patch, stage, count] = match;
  const base = (Number(major) * 100 + Number(minor)) * 100 + Number(patch);
  const stages = { alpha: 0, beta: 300, rc: 600 };
  const last = stage === undefined ? 999 : stages[stage] + Number(count);
  return base * 1000 + last;
}

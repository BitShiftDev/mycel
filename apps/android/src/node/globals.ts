/**
 * Was `libs/host` von Node als global voraussetzt. esbuild setzt es überall ein, wo der Name
 * vorkommt (`tools/android/bundle-host.mjs`); die Seite selbst und Plugins sehen nichts davon.
 */
export { Buffer } from 'buffer';

export const process = {
  platform: 'android',
  arch: '',
  /** Umgebung für Git; `main.ts` füllt sie beim Start. */
  env: {} as Record<string, string | undefined>,
};

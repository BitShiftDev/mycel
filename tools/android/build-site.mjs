// Legt die Oberfläche der Android-App nach dist/android-site, für die Tests ohne Android.
import { fileURLToPath } from 'node:url';
import { buildSite } from './build.mjs';

await buildSite(fileURLToPath(new URL('../../dist/android-site', import.meta.url)));

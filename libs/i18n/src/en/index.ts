import type { de } from '../de';
import type { TranslationOf } from '../translator';
import { app } from './app';
import { welcome } from './welcome';

export const en: TranslationOf<typeof de> = { app, welcome };

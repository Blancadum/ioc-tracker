import type { Language } from "../types/app";
import { ca } from "./ca";
import { es } from "./es";
import type { TranslationKey, TranslationSchema, TranslationsMap } from "./types";

export const TRANSLATIONS: TranslationsMap = { ca, es };

export function translate<K extends TranslationKey>(lang: Language, key: K): TranslationSchema[K] {
  return TRANSLATIONS[lang][key];
}

export type { TranslationKey, TranslationSchema };

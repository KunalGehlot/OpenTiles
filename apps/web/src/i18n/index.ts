// The app's languages (P2-14): English, German and French. The English text is the key:
// `t('Practise')` returns the German in `de.ts` or the French in `fr.ts` when that language is
// chosen, and the English otherwise, so an untranslated string is never blank. `{name}`
// placeholders are filled from `vars`. test/i18n.test.ts checks that every `t()` call in the source
// has an entry with the same placeholders in each dictionary.
import { de } from './de';
import { fr } from './fr';

export type Lang = 'en' | 'de' | 'fr';

export const LANGUAGES: readonly Lang[] = ['en', 'de', 'fr'];

const DICTIONARIES: Record<Exclude<Lang, 'en'>, Readonly<Record<string, string>>> = { de, fr };

const LOCALES: Record<Lang, string> = { en: 'en-GB', de: 'de-DE', fr: 'fr-FR' };

let current: Lang = 'en';

/** A stored or chosen value as a language, English when it is not one the app has. */
export function asLang(value: unknown): Lang {
  return LANGUAGES.find((l) => l === value) ?? 'en';
}

/** Called by the settings store when the language setting is read or changed. */
export function setLanguage(lang: Lang): void {
  current = lang;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.title = t('OpenTiles — free piano practice');
  }
}

export function language(): Lang {
  return current;
}

/** BCP 47 tag for Intl formatting in the current language. */
export function locale(): string {
  return LOCALES[current];
}

export function t(text: string, vars?: Readonly<Record<string, string | number>>): string {
  const template = current === 'en' ? text : (DICTIONARIES[current][text] ?? text);
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}

/** The language a first-time visitor probably wants, from the browser's preferences. */
export function browserLanguage(): Lang {
  const prefs =
    typeof navigator === 'undefined' ? [] : [...(navigator.languages ?? []), navigator.language];
  const first = prefs.find((l) => typeof l === 'string')?.toLowerCase() ?? '';
  return asLang(first.slice(0, 2));
}

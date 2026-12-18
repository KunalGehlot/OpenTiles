// Every string passed to t() has a German and a French translation with the same placeholders
// (P2-14).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { de } from '../src/i18n/de';
import { fr } from '../src/i18n/fr';
import { asLang, browserLanguage, locale, setLanguage, t } from '../src/i18n';
import type { Lang } from '../src/i18n';

const srcDir = fileURLToPath(new URL('../src/', import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    // iCloud conflict copies ("foo 2.ts") are not part of the app.
    if (/ \d+(\.|$)/.test(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts') ? [path] : [];
  });
}

/** String literals passed directly as the first argument of t(…). */
function keysIn(code: string): string[] {
  const keys: string[] = [];
  const call = /(?<![\w.$])t\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\$]|\\.)*)`)/g;
  for (const m of code.matchAll(call)) {
    const raw = m[1] ?? m[2] ?? m[3] ?? '';
    keys.push(raw.replace(/\\(.)/g, '$1'));
  }
  return keys;
}

/**
 * Messages that reach the screen from the shared packages (import errors and warnings). The app
 * shows them with t(message), so they need translated entries too.
 */
function packageMessages(code: string): string[] {
  const out: string[] = [];
  const msg =
    /(?:new ImportError\(|warnings\.push\(|_WARNING = )\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
  for (const m of code.matchAll(msg)) out.push((m[1] ?? m[2] ?? '').replace(/\\(.)/g, '$1'));
  return out;
}

const used = new Map<string, string>();
for (const file of sourceFiles(srcDir)) {
  for (const key of keysIn(readFileSync(file, 'utf8'))) used.set(key, file);
}
const packagesDir = fileURLToPath(new URL('../../../packages/', import.meta.url));
for (const pkg of readdirSync(packagesDir)) {
  const dir = join(packagesDir, pkg, 'src');
  if (!statSync(join(packagesDir, pkg)).isDirectory()) continue;
  let files: string[];
  try {
    files = sourceFiles(dir);
  } catch {
    continue;
  }
  for (const file of files) {
    for (const key of packageMessages(readFileSync(file, 'utf8'))) used.set(key, file);
  }
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const DICTIONARIES: [Lang, string, Readonly<Record<string, string>>][] = [
  ['de', 'German', de],
  ['fr', 'French', fr],
];

it('finds the strings in the source', () => {
  expect(used.size).toBeGreaterThan(300);
});

describe.each(DICTIONARIES)('the %s dictionary (%s)', (lang, _name, dict) => {
  it('has an entry for every string the app shows', () => {
    const missing = [...used.keys()].filter((k) => !(k in dict));
    expect(missing).toEqual([]);
  });

  it('keeps the placeholders of every entry', () => {
    const wrong = Object.entries(dict).filter(([en, tr]) => {
      return placeholders(en).join() !== placeholders(tr).join();
    });
    expect(wrong).toEqual([]);
  });

  it('has no entries the app no longer uses', () => {
    const unused = Object.keys(dict).filter((k) => !used.has(k));
    expect(unused).toEqual([]);
  });

  it('translates and fills placeholders at run time', () => {
    setLanguage(lang);
    try {
      expect(t('Settings')).toBe(dict['Settings']);
      expect(t('No piece matches “{query}”.', { query: 'x' })).toContain('x');
      expect(t('a string with no translation')).toBe('a string with no translation');
    } finally {
      setLanguage('en');
    }
  });
});

describe('French typography', () => {
  // fr.ts's rule: a no-break space (U+00A0) before : ; ? ! % and inside « », so a line never
  // starts with the mark. A plain space there is a slip.
  it('puts a no-break space, not a plain one, before high punctuation', () => {
    const plain = Object.entries(fr).filter(([, text]) => / [:;?!%»]|« /.test(text));
    expect(plain).toEqual([]);
  });
});

describe('the language setting', () => {
  it('knows English, German and French and falls back to English', () => {
    expect(asLang('fr')).toBe('fr');
    expect(asLang('de')).toBe('de');
    expect(asLang('es')).toBe('en');
    expect(asLang(undefined)).toBe('en');
  });

  it('formats dates for the chosen language', () => {
    try {
      setLanguage('fr');
      expect(locale()).toBe('fr-FR');
    } finally {
      setLanguage('en');
    }
    expect(locale()).toBe('en-GB');
  });

  it('fills placeholders in English, where there is no dictionary', () => {
    setLanguage('en');
    expect(t('{n} pieces found', { n: 3 })).toBe('3 pieces found');
  });

  it('follows a French browser on the first visit', () => {
    const nav = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { languages: ['fr-CA', 'en'], language: 'fr-CA' },
      configurable: true,
    });
    try {
      expect(browserLanguage()).toBe('fr');
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
    }
  });
});

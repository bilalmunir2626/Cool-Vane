import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './en.js';
import ar from './ar.js';

const DICTS = { en, ar };
const STORAGE_KEY = 'app.lang';
const I18nContext = createContext(null);

function initialLang() {
  const saved = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY);
  if (saved === 'en' || saved === 'ar') return saved;
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}

export function translate(lang, key, vars) {
  const value = key.split('.').reduce((obj, part) => (obj ? obj[part] : undefined), DICTS[lang]);
  if (typeof value !== 'string') {
    if (import.meta.env?.DEV) console.warn(`Missing translation: ${lang}.${key}`);
    return key;
  }
  return vars ? value.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '') : value;
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);

  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem(STORAGE_KEY, lang);
  }, [lang]);

  const setLang = useCallback((next) => setLangState(next === 'ar' ? 'ar' : 'en'), []);
  const t = useCallback((key, vars) => translate(lang, key, vars), [lang]);

  const value = useMemo(
    () => ({ lang, dir: lang === 'ar' ? 'rtl' : 'ltr', setLang, toggle: () => setLang(lang === 'ar' ? 'en' : 'ar'), t }),
    [lang, setLang, t],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

import { en } from '../data/en';
import { ar } from '../data/ar';
import { SITE } from '../config';

export type Lang = 'en' | 'ar';
export const languages: Lang[] = ['en', 'ar'];

export function t(lang: Lang) {
  return lang === 'ar' ? ar : en;
}

export function brand(lang: Lang) {
  return lang === 'ar' ? SITE.brandAr : SITE.brand;
}

/** '/pricing/' -> '/ar/pricing/' for Arabic. External links are returned unchanged. */
export function href(lang: Lang, path: string) {
  if (/^(https?:|mailto:|tel:|#)/.test(path)) return path;
  if (lang === 'en') return path;
  return path === '/' ? '/ar/' : `/ar${path}`;
}

/** Strip the /ar prefix: '/ar/pricing/' -> '/pricing/' */
export function basePath(pathname: string) {
  const p = pathname.replace(/^\/ar(?=\/|$)/, '') || '/';
  return p.endsWith('/') ? p : `${p}/`;
}

export function whatsappLink(text = '') {
  return `https://wa.me/${SITE.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export const isExternal = (url: string) => /^https?:/.test(url);

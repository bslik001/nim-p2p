/**
 * Internationalisation sans fetch.
 * Les locales sont des modules ES importés statiquement.
 */
import fr from '../../locales/fr.js';

const catalogs = { fr };
let currentLang = 'fr';
const listeners = new Set();

export function initI18n(lang = 'fr') {
  currentLang = catalogs[lang] ? lang : 'fr';
  document.documentElement.lang = currentLang;
  return currentLang;
}

export function setLang(lang) {
  initI18n(lang);
  for (const fn of listeners) fn(currentLang);
  return currentLang;
}

export function getLang() {
  return currentLang;
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key, vars = {}) {
  const dict = catalogs[currentLang] || catalogs.fr;
  const fallback = catalogs.fr;
  let out = dict[key] ?? fallback[key] ?? key;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}

export function hasKey(key) {
  return Object.hasOwn(catalogs.fr, key);
}

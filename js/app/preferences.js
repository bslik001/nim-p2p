// Applique les préférences locales (thème, langue, rendu) au document.
import { initI18n, t } from './i18n.js';

export function applyPreferences(settings) {
  var s = settings || {};
  var root = document.documentElement;
  root.setAttribute('data-theme', s.theme === 'light' ? 'light' : 'dark');
  root.setAttribute('data-reduced-motion', s.reducedMotion === true ? 'true' : 'false');
  root.setAttribute('data-stick', s.stickStyle || 'classic');
  initI18n(s.lang || 'fr');
  translateShell();
  return s;
}

export function translateShell() {
  if (typeof document === 'undefined') return;
  var nodes = document.querySelectorAll('[data-i18n]');
  for (var n = 0; n < nodes.length; n++) {
    nodes[n].textContent = t(nodes[n].getAttribute('data-i18n'));
  }
  var ariaNodes = document.querySelectorAll('[data-i18n-aria]');
  for (var a = 0; a < ariaNodes.length; a++) {
    ariaNodes[a].setAttribute('aria-label', t(ariaNodes[a].getAttribute('data-i18n-aria')));
  }
  var placeholders = document.querySelectorAll('[data-i18n-placeholder]');
  for (var p = 0; p < placeholders.length; p++) {
    placeholders[p].setAttribute('placeholder', t(placeholders[p].getAttribute('data-i18n-placeholder')));
  }
  var meta = document.querySelector('meta[name="description"]');
  if (meta) meta.setAttribute('content', t('meta.description'));
}

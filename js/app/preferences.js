// Applique les préférences locales (thème, langue, rendu) au document.
import { initI18n, t } from './i18n.js';

var NAV_KEYS = {
  lobby: 'nav.play',
  arcade: 'nav.arcade',
  tournament: 'nav.tournaments',
  replay: 'nav.replay',
  dashboard: 'nav.stats'
};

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
  var links = document.querySelectorAll('.main-nav__link[data-route]');
  for (var i = 0; i < links.length; i++) {
    var route = links[i].getAttribute('data-route');
    if (NAV_KEYS[route]) links[i].textContent = t(NAV_KEYS[route]);
  }
  var brand = document.querySelector('.brand__link');
  if (brand) brand.setAttribute('aria-label', t('nav.homeAria'));
  var addLink = document.querySelector('.btn--primary[href="#/room/new"]');
  if (addLink) addLink.textContent = t('lobby.create');
}

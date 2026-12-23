import { t } from '../app/i18n.js';
import { CONFIG } from '../app/config.js';

export var KEYS = {
  profile: 'nim.profile',
  settings: 'nim.settings',
  session: 'nim.session',
  tournament: 'nim.tournament.active',
  arcade: 'nim.arcade'
};

export function read(key, fallback) {
  try {
    var raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    var value = JSON.parse(raw);
    return value === null || value === undefined ? fallback : value;
  } catch (e) {
    return fallback;
  }
}

export function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

export function remove(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch (e) {
    return false;
  }
}

export function defaultProfile() {
  return {
    peerId: '',
    pseudo: t('common.player'),
    avatar: 'A',
    score: CONFIG.SCORE_START,
    createdAt: Date.now(),
    dataVersion: CONFIG.DATA_VERSION
  };
}

export function defaultSettings() {
  return {
    theme: 'dark',
    lang: 'fr',
    sound: true,
    reducedMotion: false,
    stickStyle: 'classic',
    moveMs: CONFIG.MOVE_MS,
    graceMs: CONFIG.RECONNECT_MS
  };
}

function localizePseudo(pseudo) {
  if (pseudo === 'Joueur' || pseudo === 'Player') return t('common.player');
  return pseudo;
}

export function getProfile() {
  var p = read(KEYS.profile, defaultProfile());
  if (typeof p !== 'object' || Array.isArray(p)) return defaultProfile();
  var d = defaultProfile();
  return {
    peerId: typeof p.peerId === 'string' ? p.peerId : d.peerId,
    pseudo: typeof p.pseudo === 'string' && p.pseudo ? localizePseudo(p.pseudo.slice(0, 20)) : d.pseudo,
    avatar: typeof p.avatar === 'string' && p.avatar ? p.avatar.slice(0, 2) : d.avatar,
    score: Number.isFinite(p.score) ? p.score : d.score,
    createdAt: Number.isFinite(p.createdAt) ? p.createdAt : d.createdAt,
    dataVersion: p.dataVersion === CONFIG.DATA_VERSION ? p.dataVersion : d.dataVersion
  };
}

export function saveProfile(p) {
  return write(KEYS.profile, p);
}

export function getSettings() {
  var s = read(KEYS.settings, defaultSettings());
  if (typeof s !== 'object' || Array.isArray(s)) return defaultSettings();
  var d = defaultSettings();
  return {
    theme: s.theme === 'light' ? 'light' : 'dark',
    lang: typeof s.lang === 'string' ? s.lang : d.lang,
    sound: s.sound !== false,
    reducedMotion: s.reducedMotion === true,
    stickStyle: typeof s.stickStyle === 'string' ? s.stickStyle : d.stickStyle,
    moveMs: Number.isFinite(s.moveMs) ? s.moveMs : d.moveMs,
    graceMs: Number.isFinite(s.graceMs) ? s.graceMs : d.graceMs
  };
}

export function saveSettings(s) {
  return write(KEYS.settings, s);
}

export function saveSession(session) {
  return write(KEYS.session, session);
}

export function getSession() {
  return read(KEYS.session, null);
}

export function clearSession() {
  return remove(KEYS.session);
}

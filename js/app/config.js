/**
 * Paramètres centralisés (architecture §22).
 * Toute valeur sensible doit être lue depuis ce module.
 */

export var CONFIG = {
  // Réseau / PeerJS
  PEER_PREFIX_USER: 'u-',
  PEER_PREFIX_ROOM: 'nim-',
  PEER_PREFIX_TOURNAMENT: 'tnm-',
  CODE_ALPHABET: '23456789ABCDEFGHJKMNPQRSTUVWXYZ',
  CODE_LEN_ROOM: 6,
  CODE_LEN_USER: 10,
  PEER_DEBUG: 1,
  PEER_LABEL: 'nim-v1',
  PROTOCOL_V: 1,
  ICE_SERVERS: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' }
  ],

  // Partie
  MOVE_MS: 15000,
  RECONNECT_MS: 15000,
  MIN_B: 3,
  MAX_B: 9,
  LIGNES_MIN: 3,
  LIGNES_MAX: 5,
  MIN_TOTAL_STICKS: 10, // évite les plateaux triviaux

  // Score / Arcade
  SCORE_START: 1200,
  SCORE_DELTA: 5,
  SCORE_FLOOR: 0,
  ARCADE_THRESHOLD: 500, // A4 : <= 500 => Mboutman forcé + Joker coupé

  // Anti-triche (A12)
  FAST_MS: 150,
  FAST_WARN: 3,
  FAST_INVALID: 5,
  TOL_TIME: 400, // ms, écart max déclaré vs observé-RTT

  // Temps / résilience
  GRACE_NET_FACTOR: 1.5,
  GRACE_NET_MIN_MS: 1000,
  PING_MS: 1000,
  PING_MISS: 3,
  SPECTATOR_PING_MS: 5000,
  ACK_TIMEOUT_MS: 2000,
  ACK_MAX_RETRIES: 3,

  // Limites
  MAX_SPECT: 20,
  MATCH_START_DEADLINE_MS: 120000,
  ARCADE_TRIES: 5,
  ARCADE_TIMEOUT_MS: 8000,
  MSG_MAX_BYTES: 16 * 1024,
  RATE_MAX_PER_SEC: 20,
  MAX_VIOLATIONS: 3,
  MAX_DIR_ENTRIES: 20,
  MAX_REPLAY_BYTES: 2 * 1024 * 1024,
  MAX_GAMES_BEFORE_PURGE: 500,

  // Bot
  BOT_DELAY_MIN_MS: 1000,
  BOT_DELAY_MAX_MS: 5000,
  BOT_ERROR_RATE_MIN: 0.2,
  BOT_ERROR_RATE_MAX: 0.4,

  // UI
  TOAST_MS: 4000,
  TOAST_ERROR_MS: 8000,
  BANNER_JOKER_MS: 3000,
  CLOCK_TICK_MS: 100,

  // Versioning
  APP_VERSION: '0.1.0',
  DATA_VERSION: 1,
  EXPORT_VERSION: 1
};

export function clampMoveMs(value) {
  return clampInt(value, 5000, 120000, 15000);
}

export function clampReconnectMs(value) {
  return clampInt(value, 5000, 120000, 15000);
}

export function clampInt(value, min, max, fallback) {
  var n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  var i = Math.trunc(n);
  if (i < min || i > max) return fallback;
  return i;
}

export function validateConfig() {
  var errors = [];

  if (CONFIG.MIN_B < 3) errors.push('MIN_B doit être >= 3 (A1).');
  if (CONFIG.MAX_B < 8) errors.push('MAX_B doit être >= 8 (A1).');
  if (CONFIG.MIN_B > CONFIG.MAX_B) errors.push('MIN_B > MAX_B.');
  if (CONFIG.LIGNES_MIN < 3 || CONFIG.LIGNES_MAX > 5) errors.push('LIGNES doit être 3..5.');
  if (CONFIG.SCORE_START !== 1200) errors.push('SCORE_START doit être 1200.');
  if (CONFIG.SCORE_DELTA !== 5) errors.push('SCORE_DELTA doit être 5.');
  if (CONFIG.FAST_MS !== 150) errors.push('FAST_MS doit être 150 (sujet).');
  if (CONFIG.MAX_SPECT > 50) errors.push('MAX_SPECT trop élevé.');

  return { ok: errors.length === 0, errors: errors };
}

export function graceNetMs(rttMs) {
  var rtt = Number.isFinite(rttMs) && rttMs > 0 ? rttMs : 0;
  var value = Math.round(CONFIG.GRACE_NET_FACTOR * rtt);
  if (value < CONFIG.GRACE_NET_MIN_MS) return CONFIG.GRACE_NET_MIN_MS;
  return value;
}

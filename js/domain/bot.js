/** Adversaire simulé (A5) : nim-sum, taux d'erreur 20–40 %, délai 1–5 s. */
import { CONFIG } from '../app/config.js';

export function nimSum(lignes) {
  var x = 0;
  for (var i = 0; i < lignes.length; i++) x ^= lignes[i];
  return x;
}

export function optimalMove(lignes) {
  var xor = nimSum(lignes);
  if (xor === 0) {
    var best = 0;
    for (var k = 1; k < lignes.length; k++) if (lignes[k] > lignes[best]) best = k;
    return { ligne: best, qte: 1 };
  }
  for (var i = 0; i < lignes.length; i++) {
    var target = lignes[i] ^ xor;
    if (target < lignes[i]) return { ligne: i, qte: lignes[i] - target };
  }
  return { ligne: 0, qte: 1 };
}

export function botMove(lignes, options) {
  var o = options || {};
  var rng = o.rng || Math.random;
  var rate = o.errorRate;
  if (!Number.isFinite(rate)) {
    rate = CONFIG.BOT_ERROR_RATE_MIN + rng() * (CONFIG.BOT_ERROR_RATE_MAX - CONFIG.BOT_ERROR_RATE_MIN);
  }
  if (rng() < rate) {
    var choices = [];
    for (var i = 0; i < lignes.length; i++) {
      if (lignes[i] > 0) choices.push(i);
    }
    if (!choices.length) return null;
    var line = choices[Math.floor(rng() * choices.length)];
    var qte = 1 + Math.floor(rng() * lignes[line]);
    return { ligne: line, qte: qte };
  }
  return optimalMove(lignes);
}

export function botDelay(options) {
  var o = options || {};
  var rng = o.rng || Math.random;
  return Math.round(CONFIG.BOT_DELAY_MIN_MS + rng() * (CONFIG.BOT_DELAY_MAX_MS - CONFIG.BOT_DELAY_MIN_MS));
}

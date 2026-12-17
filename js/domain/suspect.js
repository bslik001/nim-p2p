/** Détecteur de temps de réponse suspect (archi §10.3, A12). */
import { CONFIG } from '../app/config.js';

export function effectiveTime(tempsMs, obsMs, rttMs) {
  var declared = Number.isFinite(tempsMs) ? tempsMs : 0;
  var observed = Number.isFinite(obsMs) ? obsMs : 0;
  var rtt = Number.isFinite(rttMs) ? rttMs : 0;
  return Math.min(declared, Math.max(0, observed - rtt));
}

export function inconsistentTime(tempsMs, obsMs, rttMs) {
  var declared = Number.isFinite(tempsMs) ? tempsMs : 0;
  var observed = Number.isFinite(obsMs) ? obsMs : 0;
  var rtt = Number.isFinite(rttMs) ? rttMs : 0;
  return Math.abs(observed - rtt - declared) > CONFIG.TOL_TIME;
}

/**
 * La série est propre à chaque joueur : les coups de l'adversaire ne la cassent pas.
 * Seul un coup lent (ou automatique) du même joueur remet son compteur à zéro.
 */
export function createSuspectTracker() {
  var streaks = { HOST: 0, GUEST: 0 };
  var warned = { HOST: false, GUEST: false };

  return {
    streak: function (joueur) { return streaks[joueur || 'HOST'] || 0; },
    reset: function (joueur) {
      if (joueur) {
        streaks[joueur] = 0;
        warned[joueur] = false;
      } else {
        streaks = { HOST: 0, GUEST: 0 };
        warned = { HOST: false, GUEST: false };
      }
    },
    observe: function (sample) {
      var s = sample || {};
      var joueur = s.joueur || 'HOST';
      if (s.auto) {
        streaks[joueur] = 0;
        warned[joueur] = false;
        return { joueur: joueur, effective: 0, streak: 0, warn: false, invalid: false, auto: true };
      }
      var eff = effectiveTime(s.tempsMs, s.obsMs, s.rttMs);
      var badTime = inconsistentTime(s.tempsMs, s.obsMs, s.rttMs);
      streaks[joueur] = eff < CONFIG.FAST_MS ? (streaks[joueur] || 0) + 1 : 0;
      var result = {
        joueur: joueur,
        effective: eff,
        streak: streaks[joueur],
        warn: !warned[joueur] && streaks[joueur] >= CONFIG.FAST_WARN,
        invalid: streaks[joueur] >= CONFIG.FAST_INVALID,
        inconsistent: badTime,
        auto: false
      };
      if (result.warn) warned[joueur] = true;
      return result;
    }
  };
}

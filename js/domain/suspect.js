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

export function createSuspectTracker() {
  var streak = 0;
  var warned = false;

  return {
    streak: function () { return streak; },
    reset: function () { streak = 0; warned = false; },
    observe: function (sample) {
      var s = sample || {};
      if (s.auto) {
        streak = 0;
        return { effective: 0, streak: 0, warn: false, invalid: false, auto: true };
      }
      var eff = effectiveTime(s.tempsMs, s.obsMs, s.rttMs);
      var badTime = inconsistentTime(s.tempsMs, s.obsMs, s.rttMs);
      streak = eff < CONFIG.FAST_MS ? streak + 1 : 0;
      var result = {
        effective: eff,
        streak: streak,
        warn: !warned && streak >= CONFIG.FAST_WARN,
        invalid: streak >= CONFIG.FAST_INVALID,
        inconsistent: badTime,
        auto: false
      };
      if (result.warn) warned = true;
      return result;
    }
  };
}

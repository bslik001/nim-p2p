import { CONFIG } from '../app/config.js';

export function applyScore(currentScore, result, options) {
  var opts = options || {};
  if (opts.invalidated) return { score: currentScore, delta: 0 };
  if (opts.arcadeBot) return { score: currentScore, delta: 0 }; // A5 : bot sans gain de score

  var delta = 0;
  if (result === 'WIN' || result === 'FORFEIT_WIN') {
    delta = CONFIG.SCORE_DELTA;
  } else if (result === 'LOSE' || result === 'FORFEIT_LOSE') {
    delta = -CONFIG.SCORE_DELTA;
  }

  var next = currentScore + delta;
  if (next < CONFIG.SCORE_FLOOR) next = CONFIG.SCORE_FLOOR;
  return { score: next, delta: delta };
}

export function forcedModeForScore(score) {
  if (score <= CONFIG.ARCADE_THRESHOLD) {
    return { mode: 'MBOUTMAN', jokerOff: true };
  }
  return { mode: null, jokerOff: false };
}

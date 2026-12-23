import { CONFIG } from '../app/config.js';
import { t } from '../app/i18n.js';
import { KEYS, read, write, getProfile, saveProfile } from '../storage/local.js';
import { applyScore, forcedModeForScore } from '../domain/scoring.js';

export function buildLadder(profile, pool, max) {
  var base = Number(profile && profile.score) || CONFIG.SCORE_START;
  var limit = Number.isInteger(max) && max > 0 ? max : 5;
  var list = Array.isArray(pool) ? pool : [];
  var chosen = [];

  for (var i = 0; i < list.length && chosen.length < limit; i++) {
    var p = list[i];
    if (!p || !p.peerId) continue;
    var score = Number(p.score);
    if (!Number.isFinite(score) || score <= base) score = base + (chosen.length + 1) * CONFIG.SCORE_DELTA;
    chosen.push({
      peerId: String(p.peerId).slice(0, 32),
      pseudo: String(p.pseudo || t('arcade.opponent')).slice(0, 20),
      score: score
    });
  }

  chosen.sort(function (a, b) { return a.score - b.score; });
  var nextScore = chosen.length ? chosen[chosen.length - 1].score : base;
  for (var j = chosen.length; j < limit; j++) {
    nextScore += CONFIG.SCORE_DELTA;
    chosen.push({
      peerId: null,
      pseudo: t('arcade.opponentNumbered', { n: j + 1 }),
      score: nextScore
    });
  }
  return chosen;
}

export function loadArcade() {
  var s = read(KEYS.arcade, null);
  if (!s || typeof s !== 'object' || !Array.isArray(s.ladder) || !s.ladder.length) return null;
  return s;
}

export function saveArcade(state) {
  return write(KEYS.arcade, {
    peerId: state.peerId || '',
    ladder: state.ladder,
    index: state.index,
    lastOutcome: state.lastOutcome || null
  });
}

export function takeLastOutcome() {
  var stored = loadArcade();
  if (!stored || !stored.lastOutcome) return null;
  var outcome = stored.lastOutcome;
  stored.lastOutcome = null;
  write(KEYS.arcade, stored);
  return outcome;
}

export function resetArcade() {
  return write(KEYS.arcade, null);
}

export function createArcadeController(options) {
  var o = options || {};
  var profile = o.profile || getProfile();
  var stored = o.ladder ? null : loadArcade();
  var ladder = stored && stored.ladder.length
    ? stored.ladder
    : buildLadder(profile, o.pool || [], o.max || 5);
  var index = stored ? clampIndex(stored.index, ladder.length) : 0;
  var signaling = o.signaling || null;

  function state() {
    return {
      peerId: profile.peerId,
      ladder: ladder.slice(),
      index: index,
      current: ladder[index] || null,
      forced: forcedModeForScore(profile.score)
    };
  }

  function current() { return ladder[index] || null; }

  function search() {
    var opponent = current();
    if (!opponent || !opponent.peerId || !signaling) {
      return Promise.resolve({ bot: true, opponent: opponent });
    }

    var start = index;
    var max = Math.min(CONFIG.ARCADE_TRIES, ladder.length - index);
    var i = 0;

    function tryNext() {
      if (i >= max) return Promise.resolve({ bot: true, opponent: opponent });
      var candidate = ladder[start + i];
      if (!candidate.peerId) return Promise.resolve({ bot: true, opponent: opponent });
      return signaling.challenge(candidate.peerId, profile).then(function (result) {
        if (result.ok) {
          index = start + i;
          saveArcade(state());
          return { bot: false, opponent: candidate, code: result.code, from: result.from };
        }
        i++;
        return tryNext();
      });
    }

    return tryNext();
  }

  function recordOutcome(result, usedBot, options) {
    var opts = options || {};
    var before = index;
    var delta = Number.isFinite(opts.delta) ? opts.delta : 0;
    if (!usedBot && !opts.skipScore) {
      var next = applyScore(profile.score, result);
      delta = next.delta;
      profile.score = next.score;
      saveProfile(profile);
    }

    var advanced = false;
    if ((result === 'WIN' || result === 'FORFEIT_WIN') && index < ladder.length - 1) {
      index += 1;
      advanced = true;
    }
    var outState = state();
    outState.lastOutcome = {
      result: result,
      usedBot: !!usedBot,
      advanced: advanced,
      before: before,
      after: index,
      delta: delta,
      at: Date.now()
    };
    saveArcade(outState);
    return {
      advanced: advanced,
      delta: delta,
      score: profile.score,
      index: index,
      forced: forcedModeForScore(profile.score),
      outcome: outState.lastOutcome
    };
  }

  function reset() {
    ladder = buildLadder(profile, o.pool || [], o.max || 5);
    index = 0;
    saveArcade(state());
    return state();
  }

  return {
    state: state,
    current: current,
    search: search,
    recordOutcome: recordOutcome,
    reset: reset
  };
}

function clampIndex(value, length) {
  var n = Number(value);
  if (!Number.isFinite(n)) return 0;
  var i = Math.trunc(n);
  if (i < 0) return 0;
  if (i >= length) return length - 1;
  return i;
}

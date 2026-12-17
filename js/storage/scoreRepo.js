/** Historique des variations de score (archi §14.2). */
import { add, getAll, getByIndex } from './db.js';

export function record(entry) {
  var e = entry || {};
  var t = Number(e.t);
  if (!Number.isFinite(t)) t = Date.now();
  return add('scoreHistory', {
    t: t,
    score: Number(e.score) || 0,
    delta: Number(e.delta) || 0,
    gameId: String(e.gameId || '')
  });
}

export function listScores() {
  return getAll('scoreHistory').then(function (rows) {
    return rows.sort(function (a, b) { return a.t - b.t || a.id - b.id; });
  });
}

export function latestScore() {
  return listScores().then(function (rows) {
    return rows.length ? rows[rows.length - 1] : null;
  });
}

export function scoresForGame(gameId) {
  return getByIndex('scoreHistory', 'gameId', String(gameId || ''));
}

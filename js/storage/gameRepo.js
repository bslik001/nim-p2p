/**
 * Dépôt des parties (archi §14.2). Une partie complète ≈ 3–5 Ko.
 * Le format stocké est celui de l'export v1 (js/domain/replayFormat.js).
 */
import { CONFIG } from '../app/config.js';
import { put, get, getAll, count, del } from './db.js';
import { buildGameExport } from '../domain/replayFormat.js';

export function saveGame(data) {
  var game = data && data.version ? data : buildGameExport(data);
  if (!game || !game.gameId) return Promise.reject(new Error('GAME_ID_REQUIRED'));
  return put('games', normalize(game));
}

export function getGame(gameId) {
  return get('games', String(gameId || ''));
}

export function listGames() {
  return getAll('games').then(function (rows) {
    return rows.sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
  });
}

export function countGames() {
  return count('games');
}

export function deleteGame(gameId) {
  return del('games', String(gameId || ''));
}

/** Conserve les CONFIG.MAX_GAMES_BEFORE_PURGE parties les plus récentes. */
export function purgeOld(keep) {
  var limit = Number.isInteger(keep) && keep > 0 ? keep : CONFIG.MAX_GAMES_BEFORE_PURGE;
  return listGames().then(function (rows) {
    var removed = [];
    var promises = [];
    for (var i = limit; i < rows.length; i++) {
      removed.push(rows[i].gameId);
      promises.push(del('games', rows[i].gameId));
    }
    return Promise.all(promises).then(function () { return removed; });
  });
}

export function saveResult(gameId, result) {
  return getGame(gameId).then(function (game) {
    if (!game) throw new Error('GAME_NOT_FOUND');
    game.resultat = normalizeResult(result);
    return put('games', game);
  });
}

function normalize(game) {
  var out = Object.assign({}, game);
  out.gameId = String(game.gameId || '');
  out.date = game.date || new Date().toISOString();
  out.version = Number(game.version) || CONFIG.EXPORT_VERSION;
  out.seed = String(game.seed || '');
  out.plateauInitial = Array.isArray(game.plateauInitial) ? game.plateauInitial.slice() : [];
  out.coups = Array.isArray(game.coups) ? game.coups.map(function (c) {
    return {
      idx: Number(c.idx) || 0,
      kind: c.kind,
      joueur: c.joueur,
      ligne: c.ligne === null || c.ligne === undefined ? null : Number(c.ligne),
      qte: c.qte === null || c.qte === undefined ? null : Number(c.qte),
      tempsMs: Number(c.tempsMs) || 0,
      auto: !!c.auto,
      joker: !!c.joker || c.kind === 'JOKER',
      modeApres: c.modeApres || null,
      plateauApres: Array.isArray(c.plateauApres) ? c.plateauApres.slice() : [],
      hash: String(c.hash || '').toUpperCase()
    };
  }) : [];
  out.resultat = normalizeResult(game.resultat);
  return out;
}

function normalizeResult(result) {
  var r = result || {};
  return {
    vainqueur: r.vainqueur || null,
    type: r.type || 'NORMAL',
    finalHash: String(r.finalHash || '').toUpperCase()
  };
}

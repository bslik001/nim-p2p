/**
 * Annuaire local (archi §13.1). Scores auto-déclarés : limite assumée.
 * Au plus CONFIG.MAX_DIR_ENTRIES entrées, les plus récentes.
 */
import { CONFIG } from '../app/config.js';
import { put, get, getAll, del } from './db.js';

export function upsert(entry) {
  var e = entry || {};
  if (!e.peerId) return Promise.reject(new Error('PEER_ID_REQUIRED'));
  return put('directory', normalize(e));
}

export function getPeer(peerId) {
  return get('directory', String(peerId || ''));
}

export function listDirectory() {
  return getAll('directory').then(function (rows) {
    return rows.sort(function (a, b) { return b.lastSeen - a.lastSeen; });
  });
}

/** Candidats : score strictement supérieur au mien, du plus proche au plus haut. */
export function candidates(myScore, limit) {
  var mine = Number.isFinite(myScore) ? myScore : CONFIG.SCORE_START;
  var max = Number.isInteger(limit) && limit > 0 ? limit : CONFIG.MAX_DIR_ENTRIES;
  return listDirectory().then(function (rows) {
    return rows.filter(function (r) { return r.score > mine; })
      .sort(function (a, b) { return a.score - b.score || b.lastSeen - a.lastSeen; })
      .slice(0, max);
  });
}

export function mergeEntries(entries) {
  var list = Array.isArray(entries) ? entries : [];
  var jobs = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].peerId) jobs.push(upsert(list[i]));
  }
  return Promise.all(jobs).then(function () { return prune(); });
}

export function prune(keep) {
  var limit = Number.isInteger(keep) && keep > 0 ? keep : CONFIG.MAX_DIR_ENTRIES;
  return listDirectory().then(function (rows) {
    var promises = [];
    for (var i = limit; i < rows.length; i++) promises.push(del('directory', rows[i].peerId));
    return Promise.all(promises).then(function () { return rows.length - limit > 0 ? rows.length - limit : 0; });
  });
}

function normalize(e) {
  return {
    peerId: String(e.peerId).slice(0, 32),
    pseudo: String(e.pseudo || 'Joueur').slice(0, 20),
    score: Number.isFinite(e.score) ? Math.max(0, e.score) : CONFIG.SCORE_START,
    lastSeen: Number.isFinite(e.lastSeen) ? e.lastSeen : Date.now()
  };
}

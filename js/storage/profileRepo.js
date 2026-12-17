/**
 * Sauvegarde du profil (archi §14.2, *Should*) : profil + réglages +
 * historique de score + annuaire dans un seul fichier JSON.
 * Aucun appel réseau : la sortie est un Blob via js/utils/files.js.
 */
import { CONFIG } from '../app/config.js';
var DATA_VERSION = CONFIG.DATA_VERSION;
import { getProfile, saveProfile, getSettings, saveSettings } from './local.js';
import { clear, add } from './db.js';
import { listScores } from './scoreRepo.js';
import { listDirectory } from './directoryRepo.js';

export function exportBackup() {
  return Promise.all([listScores(), listDirectory()]).then(function (rows) {
    return {
      kind: 'nim-backup',
      version: DATA_VERSION,
      exportedAt: new Date().toISOString(),
      profile: getProfile(),
      settings: getSettings(),
      scoreHistory: rows[0],
      directory: rows[1]
    };
  });
}

export function validateBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'NOT_OBJECT' };
  if (data.kind !== 'nim-backup') return { ok: false, reason: 'KIND' };
  if (data.version !== DATA_VERSION) return { ok: false, reason: 'VERSION' };
  if (!data.profile || typeof data.profile !== 'object') return { ok: false, reason: 'PROFILE' };
  if (!Array.isArray(data.scoreHistory) || !Array.isArray(data.directory)) return { ok: false, reason: 'ARRAYS' };
  return { ok: true };
}

export function importBackup(data) {
  var check = validateBackup(data);
  if (!check.ok) return Promise.resolve(check);

  saveProfile(data.profile);
  if (data.settings && typeof data.settings === 'object') saveSettings(data.settings);

  return Promise.all([clear('scoreHistory'), clear('directory')]).then(function () {
    var jobs = [];
    var scores = data.scoreHistory;
    for (var i = 0; i < scores.length; i++) {
      var s = scores[i];
      if (!s || typeof s !== 'object') continue;
      jobs.push(add('scoreHistory', {
        t: Number(s.t) || Date.now(),
        score: Number(s.score) || 0,
        delta: Number(s.delta) || 0,
        gameId: String(s.gameId || '')
      }));
    }
    var dir = data.directory;
    for (var j = 0; j < dir.length; j++) {
      var d = dir[j];
      if (!d || !d.peerId) continue;
      jobs.push(add('directory', {
        peerId: String(d.peerId).slice(0, 32),
        pseudo: String(d.pseudo || 'Joueur').slice(0, 20),
        score: Number.isFinite(d.score) ? d.score : 1200,
        lastSeen: Number(d.lastSeen) || Date.now()
      }));
    }
    return Promise.all(jobs);
  }).then(function () {
    return { ok: true, scores: data.scoreHistory.length, peers: data.directory.length };
  });
}

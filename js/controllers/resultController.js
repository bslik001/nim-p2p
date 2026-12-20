/**
 * Clôture d'une partie (archi §14.2, §15) : export v1 -> IndexedDB,
 * application du score local, historique des variations.
 * Les parties contre le bot et les parties invalidées ne modifient pas le score.
 */
import { buildGameExport } from '../domain/replayFormat.js';
import { saveGame } from '../storage/gameRepo.js';
import { record } from '../storage/scoreRepo.js';
import { getProfile, saveProfile } from '../storage/local.js';
import { applyScore } from '../domain/scoring.js';

export function typeForStatus(status) {
  if (status === 'INVALIDEE') return 'INVALIDEE';
  if (status === 'FORFAIT') return 'FORFAIT';
  if (status === 'ABANDON') return 'ABANDON';
  return 'NORMAL';
}

export function saveResult(input) {
  var i = input || {};
  var type = typeForStatus(i.status);
  var events = Array.isArray(i.events) ? i.events : [];

  var game = buildGameExport({
    gameId: i.gameId,
    roomCode: i.code,
    seed: i.seed,
    modeInitial: i.mode,
    plateauInitial: i.board,
    coups: events.map(function (e) {
      return {
        idx: e.idx, kind: e.kind, joueur: e.joueur, ligne: e.ligne, qte: e.qte,
        tempsMs: e.tempsMs, auto: e.auto, hash: e.hash
      };
    }),
    joueurs: [
      { role: 'HOST', peerId: i.hostId || '', pseudo: i.hostPseudo || 'Hôte' },
      { role: 'GUEST', peerId: i.guestId || '', pseudo: i.guestPseudo || 'Invité' }
    ],
    resultat: {
      vainqueur: i.winner || null,
      type: type,
      finalHash: String(i.finalHash || '').toUpperCase()
    },
    arcade: i.arcade || null,
    tournoi: i.tournoi || null
  });

  var profile = getProfile();
  var myRole = i.myRole || 'HOST';
  var won = !!i.winner && i.winner === myRole;
  var scoring = applyScore(profile.score, won ? 'WIN' : 'LOSE', {
    invalidated: type === 'INVALIDEE',
    arcadeBot: !!i.bot
  });

  var jobs = [saveGame(game)];

  if (!i.winner) {
    // Match sans vainqueur (abandon précoce) : on archive sans toucher au score.
    return Promise.all(jobs).then(function () {
      return { game: game, score: profile.score, delta: 0, type: type, recorded: false };
    });
  }

  if (scoring.delta !== 0) {
    profile.score = scoring.score;
    saveProfile(profile);
    jobs.push(record({ t: Date.now(), score: scoring.score, delta: scoring.delta, gameId: i.gameId }));
  }

  return Promise.all(jobs).then(function () {
    return {
      game: game,
      score: profile.score,
      delta: scoring.delta,
      type: type,
      recorded: scoring.delta !== 0
    };
  });
}

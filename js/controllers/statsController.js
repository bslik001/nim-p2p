/**
 * Statistiques du tableau de bord (archi §16). Ne dessine rien :
 * les données sont calculées à partir des parties VALIDES uniquement.
 */
import { listGames } from '../storage/gameRepo.js';
import { listScores } from '../storage/scoreRepo.js';
import { getProfile } from '../storage/local.js';

export function roleOf(game, myPeerId) {
  var players = Array.isArray(game.joueurs) ? game.joueurs : [];
  for (var i = 0; i < players.length; i++) {
    if (players[i] && players[i].peerId && players[i].peerId === myPeerId) return players[i].role || 'HOST';
  }
  return 'HOST';
}

export function computeStats(games, scores, myPeerId) {
  var list = Array.isArray(games) ? games : [];
  var valid = list.filter(function (g) {
    return g && g.resultat && g.resultat.type !== 'INVALIDEE';
  });

  var wins = 0;
  var losses = 0;
  var perGame = [];
  var decisionTimes = [];

  for (var i = 0; i < valid.length; i++) {
    var game = valid[i];
    var role = roleOf(game, myPeerId);
    var won = game.resultat.vainqueur === role;
    if (won) wins += 1;
    else losses += 1;

    var times = [];
    var coups = Array.isArray(game.coups) ? game.coups : [];
    for (var j = 0; j < coups.length; j++) {
      var c = coups[j];
      if (!c || c.joueur !== role || c.auto || c.kind !== 'MOVE') continue;
      var ms = Number(c.tempsMs);
      if (Number.isFinite(ms) && ms >= 0) times.push(ms);
    }
    var avg = times.length ? Math.round(times.reduce(function (a, b) { return a + b; }, 0) / times.length) : 0;
    if (avg) decisionTimes.push(avg);
    perGame.push({
      gameId: game.gameId,
      date: game.date,
      avgMs: avg,
      result: won ? 'WIN' : 'LOSE'
    });
  }

  var series = (Array.isArray(scores) ? scores : []).slice().sort(function (a, b) {
    return a.t - b.t;
  }).map(function (s) { return { t: s.t, score: s.score }; });

  var avgDecisionMs = decisionTimes.length
    ? Math.round(decisionTimes.reduce(function (a, b) { return a + b; }, 0) / decisionTimes.length)
    : 0;

  return {
    total: valid.length,
    wins: wins,
    losses: losses,
    winRate: valid.length ? Math.round((wins / valid.length) * 100) : 0,
    avgDecisionMs: avgDecisionMs,
    perGame: perGame,
    scoreSeries: series,
    scoreCurrent: series.length ? series[series.length - 1].score : 0,
    empty: valid.length === 0 && series.length === 0
  };
}

export function loadDashboard() {
  var profile = getProfile();
  return Promise.all([listGames(), listScores()]).then(function (rows) {
    return computeStats(rows[0], rows[1], profile.peerId);
  });
}

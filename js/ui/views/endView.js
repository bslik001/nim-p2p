import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';
import { getGame } from '../../storage/gameRepo.js';
import { scoresForGame } from '../../storage/scoreRepo.js';
import { verifyReplay } from '../../domain/replayFormat.js';
import { toCsv } from '../../domain/replayFormat.js';
import { download } from '../../utils/files.js';
import { setReplayGame } from './replayView.js';

export function renderEnd(container, params, ctx) {
  container.innerHTML =
    '<div class="end">' +
      '<h1 class="page-title">' + escapeHtml(t('end.title')) + '</h1>' +
      '<div class="mt-6" id="end-body"><section class="card"><p class="muted">' + escapeHtml(t('common.loading')) + '</p></section></div>' +
    '</div>';

  var body = container.querySelector('#end-body');
  var gameId = params && params.gameId ? params.gameId : '';

  getGame(gameId).then(function (game) {
    if (!game) {
      body.innerHTML = '<section class="card"><p class="muted">' + escapeHtml(t('end.notFound')) + '</p></section>';
      return;
    }
    return Promise.all([verifyReplay(game), scoresForGame(gameId)]).then(function (rows) {
      renderSummary(game, rows[0], rows[1]);
    });
  }).catch(function (err) {
    body.innerHTML = '<section class="card"><p class="muted">' + escapeHtml(String(err)) + '</p></section>';
  });

  function renderSummary(game, check, scoreRows) {
    var players = Array.isArray(game.joueurs) ? game.joueurs : [];
    var host = players[0] || { pseudo: t('room.host') };
    var guest = players[1] || { pseudo: t('end.guestFallback') };
    var localRole = game.localRole === 'GUEST' ? 'GUEST' : 'HOST';
    var won = game.resultat.vainqueur === localRole;
    var hostWon = game.resultat.vainqueur === 'HOST';
    var winner = hostWon ? host : guest;
    var loser = hostWon ? guest : host;

    var times = [];
    for (var i = 0; i < game.coups.length; i++) {
      var c = game.coups[i];
      if (!c.auto && Number.isFinite(c.tempsMs)) times.push(c.tempsMs);
    }
    var avg = times.length ? (times.reduce(function (a, b) { return a + b; }, 0) / times.length / 1000) : 0;

    var lastRow = scoreRows.length ? scoreRows[scoreRows.length - 1] : null;
    var scoreBefore = lastRow ? lastRow.score - lastRow.delta : null;
    var scoreAfter = lastRow ? lastRow.score : null;
    var delta = scoreRows.length
      ? scoreRows.reduce(function (a, b) { return a + b.delta; }, 0) : 0;

    body.innerHTML =
      '<section class="card">' +
        '<p class="kicker">' + escapeHtml(t('end.title')) + '</p>' +
        '<h2 class="card__title mt-3">' + (won ? escapeHtml(t('end.win')) : escapeHtml(t('end.lose'))) + '</h2>' +
        '<p class="mt-2">' + escapeHtml(t('end.summary', {
          winner: winner.pseudo, loser: loser.pseudo, mode: game.modeInitial || '—'
        })) + '</p>' +
        '<div class="stat-grid mt-4">' +
          tile(scoreBefore !== null ? scoreBefore + ' → ' + scoreAfter : '—', t('end.score')) +
          tile((delta >= 0 ? '+' : '') + delta, t('end.delta')) +
          tile(String(game.coups.length), t('end.moves')) +
          tile(avg ? avg.toFixed(1) + ' s' : '—', t('end.avgTime')) +
        '</div>' +
        '<p class="banner ' + (check.ok ? 'banner--ok' : 'banner--warn') + ' mt-4">' +
          (check.ok ? escapeHtml(t('end.integrityOk'))
                    : escapeHtml(t('replay.tampered', { n: check.at || '?' }))) +
        '</p>' +
        '<div class="game-actions mt-4">' +
          '<button class="btn btn--secondary" id="end-review" type="button">' + escapeHtml(t('end.review')) + '</button>' +
          '<button class="btn btn--secondary" id="end-json" type="button">' + escapeHtml(t('end.downloadJson')) + '</button>' +
          '<button class="btn btn--secondary" id="end-csv" type="button">' + escapeHtml(t('end.downloadCsv')) + '</button>' +
          '<a class="btn btn--primary" href="#/">' + escapeHtml(t('common.back')) + '</a>' +
        '</div>' +
      '</section>';

    container.querySelector('#end-review').addEventListener('click', function () {
      setReplayGame(game);
      location.hash = '#/replay';
    });
    container.querySelector('#end-json').addEventListener('click', function () {
      download(game.gameId + '.json', JSON.stringify(game, null, 2));
    });
    container.querySelector('#end-csv').addEventListener('click', function () {
      download(game.gameId + '.csv', toCsv(game), 'text/csv;charset=utf-8');
    });
  }

  function tile(value, label) {
    return '<div class="stat-tile"><span class="stat-tile__value">' + escapeHtml(String(value)) + '</span>' +
      '<span class="stat-tile__label">' + escapeHtml(label) + '</span></div>';
  }
}

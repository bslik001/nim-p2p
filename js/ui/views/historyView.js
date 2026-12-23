import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';
import { listGames, deleteGame } from '../../storage/gameRepo.js';
import { listScores } from '../../storage/scoreRepo.js';
import { confirmDialog, toast } from '../notify.js';
import { toCsv } from '../../domain/replayFormat.js';
import { download } from '../../utils/files.js';
import { setReplayGame } from './replayView.js';

var PAGE_SIZE = 6;
var FILTERS = [
  { id: 'all', labelKey: 'history.filter.all', test: function () { return true; } },
  { id: 'win', labelKey: 'history.filter.win', test: function (g, role) { return g.resultat.vainqueur === role; } },
  { id: 'lose', labelKey: 'history.filter.lose', test: function (g, role) { return g.resultat.vainqueur !== role; } },
  { id: 'arcade', labelKey: 'history.filter.arcade', test: function (g) { return !!g.arcade; } },
  { id: 'tournament', labelKey: 'history.filter.tournament', test: function (g) { return !!g.tournoi; } }
];

export function renderHistory(container) {
  container.innerHTML =
    '<div class="history">' +
      '<h1 class="page-title">' + escapeHtml(t('history.title')) + '</h1>' +
      '<div class="filter-row mt-4" id="history-filters"></div>' +
      '<p class="muted small mt-3">' + escapeHtml(t('history.note')) + '</p>' +
      '<div class="mt-4" id="history-list"></div>' +
      '<div class="pagination mt-4" id="history-pagination"></div>' +
    '</div>';

  var listEl = container.querySelector('#history-list');
  var pageEl = container.querySelector('#history-pagination');
  var filterEl = container.querySelector('#history-filters');
  var filter = 'all';
  var page = 0;
  var games = [];
  var deltas = {};

  filterEl.innerHTML = FILTERS.map(function (f) {
    return '<button class="btn btn--secondary' + (f.id === filter ? ' is-active' : '') + '" data-filter="' + f.id + '" type="button">' + escapeHtml(t(f.labelKey)) + '</button>';
  }).join('');

  filterEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-filter]') : null;
    if (!btn) return;
    filter = btn.getAttribute('data-filter');
    page = 0;
    Array.prototype.forEach.call(filterEl.querySelectorAll('[data-filter]'), function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-filter') === filter);
    });
    render();
  });

  function roleOf(game) {
    var players = Array.isArray(game.joueurs) ? game.joueurs : [];
    for (var i = 0; i < players.length; i++) {
      if (players[i] && players[i].role === 'HOST') return 'HOST';
    }
    return 'HOST';
  }

  function filtered() {
    var def = FILTERS.filter(function (f) { return f.id === filter; })[0] || FILTERS[0];
    return games.filter(function (g) { return def.test(g, roleOf(g)); });
  }

  function render() {
    var rows = filtered();
    if (!rows.length) {
      listEl.innerHTML = '<section class="card"><p class="muted">' + escapeHtml(t('lobby.empty')) + '</p></section>';
      pageEl.innerHTML = '';
      return;
    }
    var pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (page >= pages) page = pages - 1;
    var slice = rows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

    listEl.innerHTML = '<section class="card table-card"><div class="table-scroll"><table class="table">' +
      '<thead><tr><th>' + escapeHtml(t('history.col.date')) + '</th><th>' + escapeHtml(t('history.col.opponent')) +
      '</th><th>' + escapeHtml(t('history.col.mode')) + '</th><th>' + escapeHtml(t('history.col.result')) +
      '</th><th>' + escapeHtml(t('history.col.delta')) + '</th><th>' + escapeHtml(t('history.col.context')) +
      '</th><th>' + escapeHtml(t('history.col.actions')) + '</th></tr></thead>' +
      '<tbody>' +
      slice.map(function (g) {
        var role = roleOf(g);
        var won = g.resultat.vainqueur === role;
        var opponent = (g.joueurs || []).filter(function (p) { return p.role !== role; })[0];
        var context = g.arcade ? t('nav.arcade') : (g.tournoi ? t('lobby.tournament.title') : t('history.contextRoom'));
        var label = g.resultat.type === 'INVALIDEE' ? t('history.invalidated')
          : (g.resultat.type === 'FORFAIT' ? t('history.forfeit') : (won ? t('end.win') : t('end.lose')));
        var delta = Number.isFinite(deltas[g.gameId]) ? deltas[g.gameId] : 0;
        var deltaText = delta > 0 ? '+' + delta : String(delta);
        var badgeClass = g.resultat.type === 'INVALIDEE' ? 'badge badge--danger'
          : (won ? 'badge badge--accent' : 'badge');
        return '<tr>' +
          '<td class="mono small">' + escapeHtml(String(g.date || '').slice(0, 16).replace('T', ' ')) + '</td>' +
          '<td>' + escapeHtml((opponent && opponent.pseudo) || '—') + '</td>' +
          '<td>' + escapeHtml(g.modeInitial || '—') + '</td>' +
          '<td><span class="' + badgeClass + '">' + escapeHtml(label) + '</span></td>' +
          '<td class="mono small">' + escapeHtml(deltaText) + '</td>' +
          '<td>' + escapeHtml(context) + '</td>' +
          '<td class="table-actions">' +
            '<button class="link-btn" data-replay="' + escapeHtml(g.gameId) + '" type="button">' + escapeHtml(t('history.review')) + '</button>' +
            '<button class="link-btn" data-json="' + escapeHtml(g.gameId) + '" type="button">.json</button>' +
            '<button class="link-btn" data-csv="' + escapeHtml(g.gameId) + '" type="button">.csv</button>' +
            '<button class="link-btn link-btn--danger" data-del="' + escapeHtml(g.gameId) + '" type="button">' + escapeHtml(t('history.deleteShort')) + '</button>' +
          '</td>' +
          '</tr>';
      }).join('') +
      '</tbody></table></div></section>' +
      '<p class="muted small mt-3">' + escapeHtml(t('history.pageInfo', { count: rows.length, page: page + 1, pages: pages })) + '</p>';

    pageEl.innerHTML =
      '<button class="btn btn--secondary" id="hist-prev" type="button"' + (page === 0 ? ' disabled' : '') + '>' + escapeHtml(t('common.prev')) + '</button>' +
      '<button class="btn btn--secondary" id="hist-next" type="button"' + (page >= pages - 1 ? ' disabled' : '') + '>' + escapeHtml(t('common.next')) + '</button>';

    var prev = pageEl.querySelector('#hist-prev');
    var next = pageEl.querySelector('#hist-next');
    if (prev) prev.addEventListener('click', function () { page -= 1; render(); });
    if (next) next.addEventListener('click', function () { page += 1; render(); });
  }

  function findGame(id) {
    return games.filter(function (g) { return g.gameId === id; })[0];
  }

  function onRowClick(e) {
    var target = e.target;
    var id = target.getAttribute && (target.getAttribute('data-replay') || target.getAttribute('data-json') ||
      target.getAttribute('data-csv') || target.getAttribute('data-del'));
    if (!id) return;
    var game = findGame(id);
    if (!game) return;

    if (target.hasAttribute('data-replay')) {
      setReplayGame(game);
      location.hash = '#/replay';
    } else if (target.hasAttribute('data-json')) {
      download(game.gameId + '.json', JSON.stringify(game, null, 2));
    } else if (target.hasAttribute('data-csv')) {
      download(game.gameId + '.csv', toCsv(game), 'text/csv;charset=utf-8');
    } else if (target.hasAttribute('data-del')) {
      confirmDialog({
        title: t('history.deleteTitle'),
        message: t('history.deleteMessage', { id: game.gameId }),
        confirmLabel: t('history.deleteConfirm'),
        cancelLabel: t('common.cancel'),
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        deleteGame(game.gameId).then(function () {
          toast(t('history.deleted'), 'ok');
          load();
        });
      });
    }
  }

  listEl.addEventListener('click', onRowClick);

  function load() {
    return Promise.all([listGames(), listScores()]).then(function (rows) {
      games = rows[0] || [];
      deltas = {};
      var scores = rows[1] || [];
      for (var i = 0; i < scores.length; i++) {
        var row = scores[i];
        if (!row || !row.gameId) continue;
        deltas[row.gameId] = (deltas[row.gameId] || 0) + (Number(row.delta) || 0);
      }
      render();
    });
  }

  load();
}

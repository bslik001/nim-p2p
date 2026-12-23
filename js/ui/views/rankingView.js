import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';
import { getProfile } from '../../storage/local.js';
import { listDirectory } from '../../storage/directoryRepo.js';

export function renderRanking(container) {
  container.innerHTML =
    '<div class="ranking">' +
      '<h1 class="page-title">' + escapeHtml(t('ranking.title')) + '</h1>' +
      '<p class="page-sub mt-3">' + escapeHtml(t('ranking.subtitle')) + '</p>' +
      '<div class="mt-6" id="ranking-list"></div>' +
      '<p class="muted small mt-4">' + escapeHtml(t('ranking.note')) + '</p>' +
    '</div>';

  var listEl = container.querySelector('#ranking-list');
  var profile = getProfile();

  listDirectory().then(function (rows) {
    var entries = rows.slice();
    entries.push({
      peerId: profile.peerId || 'me',
      pseudo: t('ranking.self', { pseudo: profile.pseudo }),
      score: profile.score,
      lastSeen: Date.now(),
      self: true
    });
    entries.sort(function (a, b) { return b.score - a.score; });

    if (!entries.length) {
      listEl.innerHTML = '<section class="card"><p class="muted">' + escapeHtml(t('ranking.empty')) + '</p></section>';
      return;
    }

    listEl.innerHTML = '<section class="card table-card"><div class="table-scroll"><table class="table">' +
      '<thead><tr><th>' + escapeHtml(t('ranking.rank')) + '</th><th>' + escapeHtml(t('ranking.player')) +
      '</th><th>' + escapeHtml(t('ranking.score')) + '</th><th>' + escapeHtml(t('ranking.lastSeen')) +
      '</th><th></th></tr></thead><tbody>' +
      entries.map(function (e, i) {
        var when = formatWhen(e.lastSeen);
        return '<tr' + (e.self ? ' class="is-self"' : '') + '>' +
          '<td class="mono">' + (i + 1) + '</td>' +
          '<td><span class="avatar avatar--sm">' + escapeHtml(String(e.pseudo || '?').slice(0, 2)) + '</span> ' +
            '<b>' + escapeHtml(e.pseudo) + '</b></td>' +
          '<td class="mono">' + e.score + '</td>' +
          '<td class="muted small">' + escapeHtml(when) + '</td>' +
          '<td>' + (e.self || !(e.score > profile.score)
            ? ''
            : '<a class="link-btn" href="#/arcade">' + escapeHtml(t('ranking.challenge')) + '</a>') + '</td>' +
          '</tr>';
      }).join('') +
      '</tbody></table></div></section>';
  }).catch(function () {
    listEl.innerHTML = '<section class="card"><p class="muted">' + escapeHtml(t('ranking.unavailable')) + '</p></section>';
  });
}

function formatWhen(ts) {
  if (!Number.isFinite(ts)) return '—';
  var diff = Date.now() - ts;
  if (diff < 60000) return t('time.now');
  if (diff < 3600000) return t('time.minAgo', { n: Math.round(diff / 60000) });
  if (diff < 86400000) return t('time.hoursAgo', { n: Math.round(diff / 3600000) });
  return t('time.daysAgo', { n: Math.round(diff / 86400000) });
}

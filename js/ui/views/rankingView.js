import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';
import { getProfile } from '../../storage/local.js';
import { listDirectory } from '../../storage/directoryRepo.js';

export function renderRanking(container) {
  container.innerHTML =
    '<div class="ranking">' +
      '<h1 class="page-title">' + escapeHtml(t('ranking.title')) + '</h1>' +
      '<p class="page-sub mt-3">Classement des joueurs connus sur cet appareil.</p>' +
      '<div class="mt-6" id="ranking-list"></div>' +
      '<p class="muted small mt-4">Les scores sont déclarés par chaque joueur et ne sont pas vérifiés. ' +
        'Le classement ne contient que les joueurs rencontrés sur cet appareil.</p>' +
    '</div>';

  var listEl = container.querySelector('#ranking-list');
  var profile = getProfile();

  listDirectory().then(function (rows) {
    var entries = rows.slice();
    entries.push({
      peerId: profile.peerId || 'me',
      pseudo: profile.pseudo + ' (toi)',
      score: profile.score,
      lastSeen: Date.now(),
      self: true
    });
    entries.sort(function (a, b) { return b.score - a.score; });

    if (!entries.length) {
      listEl.innerHTML = '<section class="card"><p class="muted">' + escapeHtml(t('lobby.empty')) + '</p></section>';
      return;
    }

    listEl.innerHTML = '<section class="card table-card"><div class="table-scroll"><table class="table">' +
      '<thead><tr><th>Rang</th><th>Joueur</th><th>Score</th><th>Dernière activité</th><th></th></tr></thead><tbody>' +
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
            : '<a class="link-btn" href="#/arcade">Défier en Arcade</a>') + '</td>' +
          '</tr>';
      }).join('') +
      '</tbody></table></div></section>';
  }).catch(function () {
    listEl.innerHTML = '<section class="card"><p class="muted">Classement indisponible.</p></section>';
  });
}

function formatWhen(ts) {
  if (!Number.isFinite(ts)) return '—';
  var diff = Date.now() - ts;
  if (diff < 60000) return "à l'instant";
  if (diff < 3600000) return 'il y a ' + Math.round(diff / 60000) + ' min';
  if (diff < 86400000) return 'il y a ' + Math.round(diff / 3600000) + ' h';
  return 'il y a ' + Math.round(diff / 86400000) + ' j';
}

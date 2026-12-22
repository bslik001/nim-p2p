import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';
import { loadDashboard } from '../../controllers/statsController.js';
import { createDoughnut, createBars, createLine, destroyAll, available } from '../charts.js';

export function renderDashboard(container) {
  container.innerHTML =
    '<div class="dashboard">' +
      '<h1 class="page-title">' + escapeHtml(t('nav.stats')) + '</h1>' +
      '<p class="page-sub mt-3">' + escapeHtml(t('dashboard.subtitle')) + '</p>' +

      '<div class="stat-grid mt-6">' +
        '<div class="stat-tile"><span class="stat-tile__value" id="stat-total">—</span>' +
          '<span class="stat-tile__label">' + escapeHtml(t('dashboard.games')) + '</span></div>' +
        '<div class="stat-tile"><span class="stat-tile__value" id="stat-rate">—</span>' +
          '<span class="stat-tile__label">' + escapeHtml(t('dashboard.winrate')) + '</span></div>' +
        '<div class="stat-tile"><span class="stat-tile__value" id="stat-speed">—</span>' +
          '<span class="stat-tile__label">' + escapeHtml(t('dashboard.speed')) + '</span></div>' +
        '<div class="stat-tile"><span class="stat-tile__value" id="stat-score">—</span>' +
          '<span class="stat-tile__label">' + escapeHtml(t('dashboard.score')) + '</span></div>' +
      '</div>' +

      '<p class="banner banner--warn" id="dashboard-empty" hidden>' + escapeHtml(t('dashboard.empty')) + '</p>' +

      '<div class="chart-grid mt-6">' +
        '<section class="card chart-card"><h2 class="card__title">' + escapeHtml(t('dashboard.winrate')) + '</h2>' +
          '<div class="chart-box"><canvas id="chart-win" role="img" aria-label="Répartition victoires et défaites" aria-describedby="summary-win"></canvas></div>' +
          '<p class="muted small mt-2" id="summary-win"></p></section>' +
        '<section class="card chart-card"><h2 class="card__title">' + escapeHtml(t('dashboard.speedByGame')) + '</h2>' +
          '<div class="chart-box"><canvas id="chart-speed" role="img" aria-label="Temps de décision par partie" aria-describedby="summary-speed"></canvas></div>' +
          '<p class="muted small mt-2" id="summary-speed"></p></section>' +
        '<section class="card chart-card chart-card--wide"><h2 class="card__title">' + escapeHtml(t('dashboard.scoreTrend')) + '</h2>' +
          '<div class="chart-box"><canvas id="chart-score" role="img" aria-label="Évolution du score" aria-describedby="summary-score"></canvas></div>' +
          '<p class="muted small mt-2" id="summary-score"></p></section>' +
      '</div>' +
    '</div>';

  var charts = [];
  var mounted = true;

  loadDashboard().then(function (stats) {
    if (!mounted) return;
    container.querySelector('#stat-total').textContent = String(stats.total);
    container.querySelector('#stat-rate').textContent = stats.winRate + ' %';
    container.querySelector('#stat-speed').textContent = stats.avgDecisionMs
      ? (stats.avgDecisionMs / 1000).toFixed(1) + ' s' : '—';
    container.querySelector('#stat-score').textContent = String(stats.scoreCurrent);

    container.querySelector('#summary-win').textContent =
      stats.wins + ' victoire(s), ' + stats.losses + ' défaite(s) sur ' + stats.total +
      ' partie(s) valide(s) — taux de victoire ' + stats.winRate + ' %.';
    container.querySelector('#summary-speed').textContent = stats.avgDecisionMs
      ? 'Temps moyen de décision : ' + (stats.avgDecisionMs / 1000).toFixed(1) + ' s sur ' +
        stats.perGame.length + ' partie(s).'
      : 'Aucun temps de décision enregistré.';
    container.querySelector('#summary-score').textContent = stats.scoreSeries.length
      ? 'Score actuel : ' + stats.scoreCurrent + ' après ' + stats.scoreSeries.length + ' variation(s).'
      : 'Aucune variation de score enregistrée.';

    if (stats.empty) {
      container.querySelector('#dashboard-empty').hidden = false;
      return;
    }
    if (!available()) return;

    charts.push(createDoughnut(container.querySelector('#chart-win'), stats.wins, stats.losses));
    charts.push(createBars(container.querySelector('#chart-speed'), stats.perGame));
    charts.push(createLine(container.querySelector('#chart-score'), stats.scoreSeries));
  }).catch(function (err) {
    if (!mounted) return;
    container.querySelector('#dashboard-empty').hidden = false;
    console.warn('[dashboard]', err);
  });

  return function () {
    mounted = false;
    destroyAll(charts);
  };
}

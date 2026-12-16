import { CONFIG, validateConfig } from './app/config.js';
import { initI18n, t } from './app/i18n.js';
import { addRoute, start as startRouter, setNotFound } from './app/router.js';
import { setState } from './app/store.js';

function boot() {
  var cfg = validateConfig();
  if (!cfg.ok) {
    console.error('[config] invalide', cfg.errors);
  }

  var lang = initI18n('fr');
  setState({ ui: { route: null, loading: false, banner: null, modal: null } });

  // Routes placeholders (écrans branchés progressivement S5+).
  addRoute('/', renderPlaceholder('lobby', 'lobby.title'));
  addRoute('/join/:code', renderPlaceholder('join', 'lobby.join'));
  addRoute('/room/:code', renderPlaceholder('room', 'room.code'));
  addRoute('/game', renderPlaceholder('game', 'nav.play'));
  addRoute('/end/:gameId', renderPlaceholder('end', 'end.review'));
  addRoute('/arcade', renderPlaceholder('arcade', 'nav.arcade'));
  addRoute('/tournament', renderPlaceholder('tournament', 'nav.tournaments'));
  addRoute('/tournament/:code', renderPlaceholder('tournament', 'nav.tournaments'));
  addRoute('/replay', renderPlaceholder('replay', 'nav.replay'));
  addRoute('/dashboard', renderPlaceholder('dashboard', 'nav.stats'));
  addRoute('/history', renderPlaceholder('history', 'nav.history'));
  addRoute('/ranking', renderPlaceholder('ranking', 'nav.ranking'));
  addRoute('/settings', renderPlaceholder('settings', 'nav.settings'));
  addRoute('/about', renderAbout);

  setNotFound(function () {
    mount(
      '<section class="card">' +
        '<p class="card__kicker">404</p>' +
        '<h1 class="card__title">' + escapeHtml(t('404.title')) + '</h1>' +
        '<p class="muted mt-2"><a class="btn btn--primary" href="#/">' + escapeHtml(t('common.back')) + '</a></p>' +
      '</section>'
    );
  });

  startRouter();
  console.info('[nim] boot v' + CONFIG.APP_VERSION + ' (' + lang + ')');
}

function renderPlaceholder(name, titleKey) {
  return function () {
    mount(
      '<section class="card">' +
        '<p class="card__kicker">' + escapeHtml(name) + '</p>' +
        '<h1 class="card__title">' + escapeHtml(t(titleKey)) + '</h1>' +
        '<p class="muted mt-3">Écran en cours de construction (Sprint S5).</p>' +
      '</section>'
    );
  };
}

function renderAbout() {
  mount(
    '<section class="card">' +
      '<p class="card__kicker">À propos</p>' +
      '<h1 class="card__title">Nim P2P</h1>' +
      '<p class="mt-3">Jeu de Nim en pair-à-pair. Aucune donnée de partie n\'est envoyée à un serveur applicatif.</p>' +
      '<p class="muted mt-3">La mise en relation utilise PeerJS (signalisation publique) ; les données de jeu transitent ensuite directement entre les deux navigateurs.</p>' +
      '<p class="muted small mt-3">Version ' + escapeHtml(CONFIG.APP_VERSION) + '</p>' +
    '</section>'
  );
}

function mount(html) {
  var root = document.getElementById('view-root');
  if (!root) return;
  root.innerHTML = html;
}

function escapeHtml(str) {
  return String(str)
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;')
    .split("'").join('&#39;');
}

boot();

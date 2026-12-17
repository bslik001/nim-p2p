import { CONFIG, validateConfig } from './app/config.js';
import { initI18n, t } from './app/i18n.js';
import { addRoute, start as startRouter, setNotFound } from './app/router.js';
import { setState } from './app/store.js';
import { escapeHtml } from './utils/dom.js';
import { renderLobby } from './ui/views/lobbyView.js';
import { renderJoin } from './ui/views/joinView.js';
import { renderRoom } from './ui/views/roomView.js';

function boot() {
  var cfg = validateConfig();
  if (!cfg.ok) {
    console.error('[config] invalide', cfg.errors);
  }

  var lang = initI18n('fr');
  setState({ ui: { route: null, loading: false, banner: null, modal: null } });

  addRoute('/', function () {
    mount(renderLobby);
    setActiveNav('lobby');
  });
  addRoute('/join/:code', function (params) {
    mount(function (root) { renderJoin(root, params); });
    setActiveNav('lobby');
  });
  addRoute('/room/:code', function (params) {
    mount(function (root) { renderRoom(root, params); });
    setActiveNav('lobby');
  });
  addRoute('/game', function () { mount(renderPlaceholder('game', 'nav.play')); });
  addRoute('/end/:gameId', function () { mount(renderPlaceholder('end', 'end.review')); });
  addRoute('/arcade', function () { mount(renderPlaceholder('arcade', 'nav.arcade')); setActiveNav('arcade'); });
  addRoute('/tournament', function () { mount(renderPlaceholder('tournament', 'nav.tournaments')); setActiveNav('tournament'); });
  addRoute('/tournament/:code', function () { mount(renderPlaceholder('tournament', 'nav.tournaments')); setActiveNav('tournament'); });
  addRoute('/replay', function () { mount(renderPlaceholder('replay', 'nav.replay')); setActiveNav('replay'); });
  addRoute('/dashboard', function () { mount(renderPlaceholder('dashboard', 'nav.stats')); setActiveNav('dashboard'); });
  addRoute('/history', function () { mount(renderPlaceholder('history', 'nav.history')); });
  addRoute('/ranking', function () { mount(renderPlaceholder('ranking', 'nav.ranking')); });
  addRoute('/settings', function () { mount(renderPlaceholder('settings', 'nav.settings')); });
  addRoute('/about', renderAbout);

  setNotFound(function () {
    mount(function (root) {
      root.innerHTML =
        '<section class="card">' +
          '<p class="kicker">404</p>' +
          '<h1 class="card__title">' + escapeHtml(t('404.title')) + '</h1>' +
          '<p class="muted mt-2"><a class="btn btn--primary" href="#/">' + escapeHtml(t('common.back')) + '</a></p>' +
        '</section>';
    });
  });

  startRouter();
  console.info('[nim] boot v' + CONFIG.APP_VERSION + ' (' + lang + ')');
}

function mount(render) {
  var root = document.getElementById('view-root');
  if (!root) return;
  render(root);
}

function setActiveNav(route) {
  var links = document.querySelectorAll('.main-nav__link');
  for (var i = 0; i < links.length; i++) {
    var link = links[i];
    if (link.getAttribute('data-route') === route) {
      link.classList.add('is-active');
    } else {
      link.classList.remove('is-active');
    }
  }
}

function renderPlaceholder(name, titleKey) {
  return function (root) {
    root.innerHTML =
      '<section class="card">' +
        '<p class="kicker">' + escapeHtml(name) + '</p>' +
        '<h1 class="card__title">' + escapeHtml(t(titleKey)) + '</h1>' +
        '<p class="muted mt-3">Écran en cours de construction (Sprint S5).</p>' +
      '</section>';
  };
}

function renderAbout(root) {
  root.innerHTML =
    '<section class="card">' +
      '<p class="kicker">À propos</p>' +
      '<h1 class="card__title">Nim P2P</h1>' +
      '<p class="mt-3">Jeu de Nim en pair-à-pair. Aucune donnée de partie n\'est envoyée à un serveur applicatif.</p>' +
      '<p class="muted mt-3">La mise en relation utilise PeerJS (signalisation publique) ; les données de jeu transitent ensuite directement entre les deux navigateurs.</p>' +
      '<p class="muted small mt-3">Version ' + escapeHtml(CONFIG.APP_VERSION) + '</p>' +
    '</section>';
}

boot();

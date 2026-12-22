import { CONFIG, validateConfig } from './app/config.js';
import { initI18n, t, getLang } from './app/i18n.js';
import { applyPreferences } from './app/preferences.js';
import { addRoute, start as startRouter, setNotFound } from './app/router.js';
import { setState } from './app/store.js';
import { createRoom, joinRoom, closeSession, getSession, startBotGame, getResumableSession, resumeSession, discardSavedSession, openArcadeIdentity, closeArcadeIdentity, acceptArcadeChallenge, joinArcadeRoom } from './app/session.js';
import { renderArcade } from './ui/views/arcadeView.js';
import { getProfile, saveProfile, getSettings } from './storage/local.js';
import { toast, setGlobalBanner } from './ui/notify.js';
import { escapeHtml } from './utils/dom.js';
import { renderLobby } from './ui/views/lobbyView.js';
import { renderJoin } from './ui/views/joinView.js';
import { renderRoom } from './ui/views/roomView.js';
import { renderGame } from './ui/views/gameView.js';
import { renderDashboard } from './ui/views/dashboardView.js';
import { renderReplay } from './ui/views/replayView.js';
import { renderTournament } from './ui/views/tournamentView.js';
import { renderSettings } from './ui/views/settingsView.js';
import { renderHistory } from './ui/views/historyView.js';
import { renderRanking } from './ui/views/rankingView.js';
import { renderEnd } from './ui/views/endView.js';
import { installResultWatcher } from './app/resultWatcher.js';
import { installDiagnostics } from './ui/diagnostics.js';

var cleanupView = null;

function boot() {
  var cfg = validateConfig();
  if (!cfg.ok) console.error('[config] invalide', cfg.errors);

  var settings = applyPreferences(getSettings());
  var lang = getLang();
  var profile = getProfile();
  if (!profile.peerId) {
    profile.peerId = 'u-' + Math.random().toString(36).slice(2, 12).toUpperCase();
    saveProfile(profile);
  }
  setState({ profile: profile, ui: { route: null, loading: false, banner: null, modal: null } });
  var peerEl = document.getElementById('header-peer-id');
  if (peerEl) peerEl.textContent = profile.peerId;
  var avatarEl = document.getElementById('header-avatar');
  if (avatarEl) avatarEl.textContent = String(profile.avatar || profile.pseudo || '?').slice(0, 1).toUpperCase();

  addRoute('/', function () {
    mount(function (root) { renderLobby(root); });
    setActiveNav('lobby');
  });

  addRoute('/room/new', function () {
    var result = createRoom(profile);
    if (!result.ok) {
      mount(function (root) { renderError(root, result.reason); });
      return;
    }
    location.hash = '#/room/' + encodeURIComponent(result.code);
  });

  addRoute('/join/:code', function (params) {
    mount(function (root) {
      renderJoin(root, params, {
        join: function (code, p) {
          return joinRoom(code, p, 'JOIN');
        }
      });
    });
    setActiveNav('lobby');
  });

  addRoute('/room/:code', function (params) {
    var s = getSession();
    if (!s.room || s.code !== params.code) {
      mount(function (root) { renderError(root, 'Salon introuvable. Crée ou rejoins un salon depuis l\'accueil.'); });
      return;
    }
    mount(function (root) {
      return renderRoom(root, params, {
        session: getSession,
        leave: closeSession
      });
    });
    setActiveNav('lobby');
  });

  addRoute('/game', function () {
    if (!getSession().game) {
      mount(function (root) { renderError(root, 'Aucune partie en cours.'); });
      return;
    }
    mount(function (root) {
      return renderGame(root, null, { session: getSession, leave: closeSession });
    });
    setActiveNav('lobby');
  });

  addRoute('/end/:gameId', function (params) {
    mount(function (root) { return renderEnd(root, params); });
  });
  addRoute('/arcade', function () {
    var identity = openArcadeIdentity(getProfile());
    mount(function (root) {
      return renderArcade(root, null, {
        arcadeTransport: function () { return identity; },
        closeIdentity: closeArcadeIdentity,
        startBot: function (p, options) {
          var res = startBotGame(p, options || {});
          if (res && res.ok) location.hash = '#/game';
        },
        joinArcade: function (code) {
          var res = joinArcadeRoom(code, getProfile());
          if (res && res.ok) location.hash = '#/room/' + encodeURIComponent(res.code);
        },
        acceptArcadeChallenge: function () {
          var s = getSession();
          if (s.room || s.tournament) return { ok: false, reason: 'BUSY' };
          var res = acceptArcadeChallenge(getProfile());
          if (res && res.ok) {
            setTimeout(function () {
              location.hash = '#/room/' + encodeURIComponent(res.code);
            }, 350);
          }
          return res;
        }
      });
    });
    setActiveNav('arcade');
  });
  addRoute('/tournament', function () {
    mount(function (root) { return renderTournament(root); });
    setActiveNav('tournament');
  });
  addRoute('/tournament/:code', function () {
    mount(function (root) { return renderTournament(root); });
    setActiveNav('tournament');
  });
  addRoute('/replay', function () {
    mount(function (root) { return renderReplay(root); });
    setActiveNav('replay');
  });
  addRoute('/dashboard', function () {
    mount(function (root) { return renderDashboard(root); });
    setActiveNav('dashboard');
  });
  addRoute('/history', function () {
    mount(function (root) { return renderHistory(root); });
  });
  addRoute('/ranking', function () {
    mount(function (root) { return renderRanking(root); });
  });
  addRoute('/settings', function () {
    mount(function (root) { return renderSettings(root); });
  });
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

  installResultWatcher();
  installDiagnostics();

  var saved = getResumableSession();
  if (saved) {
    var hash = location.hash || '';
    if (hash.indexOf('#/game') === 0 || hash.indexOf('#/room/') === 0) {
      var resumed = resumeSession(profile);
      if (!resumed.ok) {
        discardSavedSession();
        toast('Reprise de session impossible : ' + resumed.reason, 'danger');
      }
    } else {
      setGlobalBanner('Une partie en cours peut être reprise.', 'warn', {
        id: 'banner-resume-session',
        label: 'Reprendre la partie',
        onClick: function () {
          var r = resumeSession(getProfile());
          setGlobalBanner('');
          if (r.ok) location.hash = '#/game';
          else toast('Reprise impossible : ' + r.reason, 'danger');
        }
      });
    }
  }

  window.addEventListener('error', function (ev) {
    var msg = ev && ev.message ? ev.message : 'erreur inconnue';
    toast('Erreur inattendue : ' + msg, 'danger');
  });
  window.addEventListener('unhandledrejection', function (ev) {
    var reason = ev && ev.reason ? (ev.reason.message || String(ev.reason)) : 'promesse rejetée';
    toast('Erreur inattendue : ' + reason, 'danger');
  });

  startRouter();
  console.info('[nim] boot v' + CONFIG.APP_VERSION + ' (' + lang + ')');
}

function mount(render) {
  var root = document.getElementById('view-root');
  if (!root) return;
  if (cleanupView) {
    cleanupView();
    cleanupView = null;
  }
  cleanupView = render(root) || null;
}

function setActiveNav(route) {
  var links = document.querySelectorAll('.main-nav__link');
  for (var i = 0; i < links.length; i++) {
    var link = links[i];
    if (link.getAttribute('data-route') === route) link.classList.add('is-active');
    else link.classList.remove('is-active');
  }
}

function renderPlaceholder(name, titleKey) {
  return function (root) {
    root.innerHTML =
      '<section class="card">' +
        '<p class="kicker">' + escapeHtml(name) + '</p>' +
        '<h1 class="card__title">' + escapeHtml(t(titleKey)) + '</h1>' +
        '<p class="muted mt-3">Écran en cours de construction.</p>' +
      '</section>';
  };
}

function renderError(root, message) {
  root.innerHTML =
    '<section class="card">' +
      '<p class="kicker">Erreur</p>' +
      '<h1 class="card__title">Impossible de continuer</h1>' +
      '<p class="muted mt-3">' + escapeHtml(message) + '</p>' +
      '<a class="btn btn--primary mt-4" href="#/">Retour à l\'accueil</a>' +
    '</section>';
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

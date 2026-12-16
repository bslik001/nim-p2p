import { CONFIG, validateConfig } from './app/config.js';
import { initI18n, t } from './app/i18n.js';
import { addRoute, start as startRouter, setNotFound } from './app/router.js';
import { getState, setState, subscribe } from './app/store.js';
import { bus } from './app/eventBus.js';

function boot() {
  const cfg = validateConfig();
  if (!cfg.ok) {
    console.error('[config] invalide', cfg.errors);
  }

  const lang = initI18n('fr');
  setState({ ui: { ...getState().ui, route: null, loading: false } });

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

  setNotFound(() => {
    mount(`<section class="card"><p class="card__kicker">404</p><h1 class="card__title">${escapeHtml(t('404.title'))}</h1><p class="muted" style="margin-top:8px"><a class="btn btn--primary" href="#/">${escapeHtml(t('common.back'))}</a></p></section>`);
  });

  subscribe((state) => {
    // point d'accroche futur (header, badges, etc.)
    void state;
  });

  // Expose minimal pour debug local (pas d'API réseau).
  window.__nim = { version: CONFIG.APP_VERSION, getState, bus };

  startRouter();
  console.info(`[nim] boot v${CONFIG.APP_VERSION} (${lang})`);
}

function renderPlaceholder(name, titleKey) {
  return () => {
    mount(`
      <section class="card">
        <p class="card__kicker">${escapeHtml(name)}</p>
        <h1 class="card__title">${escapeHtml(t(titleKey))}</h1>
        <p class="muted" style="margin-top:12px">Écran en cours de construction (Sprint S5).</p>
      </section>
    `);
  };
}

function renderAbout() {
  mount(`
    <section class="card">
      <p class="card__kicker">À propos</p>
      <h1 class="card__title">Nim P2P</h1>
      <p style="margin-top:12px">Jeu de Nim en pair-à-pair. Aucune donnée de partie n'est envoyée à un serveur applicatif.</p>
      <p class="muted" style="margin-top:12px">La mise en relation PeerJS utilise un serveur de signalisation public ; les données de jeu transitent ensuite directement entre navigateurs (WebRTC, encapsulé par PeerJS). Les adresses IP peuvent être visibles des pairs.</p>
      <p class="muted small" style="margin-top:12px">Version ${escapeHtml(CONFIG.APP_VERSION)}</p>
    </section>
  `);
}

function mount(html) {
  const root = document.getElementById('view-root');
  if (!root) return;
  root.innerHTML = html;
  const h1 = root.querySelector('h1');
  if (h1) h1.focus?.();
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

boot();

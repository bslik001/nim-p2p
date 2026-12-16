/**
 * Routeur hash (#/...).
 * Routes: /, /join/:code, /room/:code, /game, /end/:gameId,
 * /arcade, /tournament, /tournament/:code, /replay, /dashboard,
 * /history, /ranking, /settings, /about
 */

const routes = [];
let current = null;
let beforeEachHook = null;

export function addRoute(pattern, handler) {
  routes.push({ pattern, handler, keys: keysOf(pattern), re: toRegex(pattern) });
}

export function beforeEach(fn) {
  beforeEachHook = fn;
}

export function navigate(hash) {
  if (!hash.startsWith('#')) hash = `#${hash}`;
  if (location.hash === hash) {
    void resolve();
  } else {
    location.hash = hash;
  }
}

export function start() {
  window.addEventListener('hashchange', () => { void resolve(); });
  void resolve();
}

export function getCurrentRoute() {
  return current;
}

function toRegex(pattern) {
  const escaped = pattern
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/:([A-Za-z0-9_]+)/g, '([^/]+)');
  return new RegExp(`^${escaped}$`);
}

function keysOf(pattern) {
  const keys = [];
  const re = /:([A-Za-z0-9_]+)/g;
  let m;
  while ((m = re.exec(pattern)) !== null) keys.push(m[1]);
  return keys;
}

function parseHash() {
  const raw = location.hash || '#/';
  const path = raw.slice(1) || '/';
  return path.startsWith('/') ? path : `/${path}`;
}

async function resolve() {
  const path = parseHash();
  let match = null;
  for (const route of routes) {
    const m = path.match(route.re);
    if (m) {
      const params = {};
      route.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1] || ''); });
      match = { route, params, path };
      break;
    }
  }

  if (!match) {
    match = { route: { handler: notFoundHandler, pattern: '*', keys: [] }, params: {}, path };
  }

  if (beforeEachHook) {
    const redirect = await beforeEachHook(match, current);
    if (typeof redirect === 'string') {
      navigate(redirect);
      return;
    }
    if (redirect === false) return;
  }

  current = { path: match.path, params: match.params, pattern: match.route.pattern };
  await match.route.handler(match.params, current);
}

let notFoundHandler = () => {
  const root = document.getElementById('view-root');
  if (root) root.textContent = 'Page introuvable.';
};

export function setNotFound(handler) {
  notFoundHandler = handler;
}

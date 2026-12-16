/**
 * Routeur hash (#/...).
 * Routes: /, /join/:code, /room/:code, /game, /end/:gameId,
 * /arcade, /tournament, /tournament/:code, /replay, /dashboard,
 * /history, /ranking, /settings, /about
 */

var routes = [];
var notFoundHandler = null;

export function addRoute(pattern, handler) {
  routes.push({ pattern: pattern, handler: handler });
}

export function setNotFound(handler) {
  notFoundHandler = handler;
}

export function navigate(hash) {
  if (hash.charAt(0) !== '#') {
    hash = '#' + hash;
  }
  location.hash = hash;
}

export function start() {
  window.addEventListener('hashchange', function () {
    resolve();
  });
  resolve();
}

function parseHash() {
  var raw = location.hash || '#/';
  var path = raw.slice(1);
  if (!path) path = '/';
  if (path.charAt(0) !== '/') path = '/' + path;
  return path;
}

function splitPath(path) {
  var clean = path;
  if (clean.length > 1 && clean.charAt(clean.length - 1) === '/') {
    clean = clean.slice(0, -1);
  }
  var parts = clean.split('/');
  // parts[0] est '' car le chemin commence par '/'
  return parts;
}

function matchRoute(pattern, parts) {
  var patternParts = splitPath(pattern);
  if (patternParts.length !== parts.length) return null;

  var params = {};
  for (var i = 0; i < patternParts.length; i++) {
    var pp = patternParts[i];
    var value = parts[i];
    if (pp.charAt(0) === ':') {
      var name = pp.slice(1);
      params[name] = decodeURIComponent(value || '');
    } else if (pp !== value) {
      return null;
    }
  }
  return params;
}

function resolve() {
  var path = parseHash();
  var parts = splitPath(path);

  for (var i = 0; i < routes.length; i++) {
    var route = routes[i];
    var params = matchRoute(route.pattern, parts);
    if (params) {
      route.handler(params);
      return;
    }
  }

  if (notFoundHandler) {
    notFoundHandler(path);
  } else {
    var root = document.getElementById('view-root');
    if (root) root.textContent = 'Page introuvable.';
  }
}

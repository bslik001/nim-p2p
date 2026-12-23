// Panneau de diagnostic (Ctrl+Shift+D) et tampon circulaire local.
import { t } from '../app/i18n.js';
import { on } from '../app/eventBus.js';
import { getSession } from '../app/session.js';
import { download } from '../utils/files.js';
import { escapeHtml } from '../utils/dom.js';

var RING_MAX = 200;
var ring = [];
var panel = null;
var installed = false;
var lastSeq = 0;

export function logDiag(kind, data) {
  var entry = {
    t: new Date().toISOString(),
    kind: kind,
    data: data || null
  };
  ring.push(entry);
  if (ring.length > RING_MAX) ring.shift();
  if (panel) renderPanel();
  return entry;
}

export function getDiagLog() {
  return ring.slice();
}

function capture() {
  on('room:message', function (e) {
    var d = (e && e.detail) || {};
    var msg = d.message || {};
    if (Number.isFinite(msg.seq)) lastSeq = Math.max(lastSeq, msg.seq);
    logDiag('room:message', { from: d.from, type: msg.t, seq: msg.seq });
  });
  on('game:event', function (e) {
    var d = (e && e.detail) || {};
    var evt = d.event || {};
    logDiag('game:event', { idx: evt.idx, kind: evt.kind, joueur: evt.joueur, hash: evt.hash });
  });
  on('game:pause', function (e) {
    var d = (e && e.detail) || {};
    logDiag('game:pause', { who: d.who, deadline: d.deadline });
  });
  on('game:resume', function () { logDiag('game:resume', {}); });
  on('game:forfeit', function (e) {
    var d = (e && e.detail) || {};
    logDiag('game:forfeit', { winner: d.winner, reason: d.reason });
  });
  on('net:peerLost', function (e) {
    var d = (e && e.detail) || {};
    logDiag('net:peerLost', { code: d.code, role: d.role, from: d.from });
  });
  on('session:gameStart', function (e) {
    var d = (e && e.detail) || {};
    logDiag('session:gameStart', { role: d.role, game: d.payload && d.payload.game, bot: !!d.bot });
  });
  on('session:result', function (e) {
    var d = (e && e.detail) || {};
    logDiag('session:result', { gameId: d.game && d.game.gameId, delta: d.delta, error: d.error || null });
  });
  on('session:tournament', function () {
    var s = getSession();
    var st = s.tournament ? s.tournament.state() : null;
    logDiag('session:tournament', { code: s.code, status: st ? st.status : null });
  });
}

function snapshot() {
  var s = getSession();
  var roomState = s.room ? s.room.state() : null;
  var violations = s.room && s.room.violations ? s.room.violations() : {};
  var violationCount = 0;
  for (var k in violations) {
    if (Object.prototype.hasOwnProperty.call(violations, k)) violationCount += violations[k];
  }
  var gameState = s.game ? s.game.state() : null;
  var conns = {};
  if (s.transport && s.transport.connections) {
    var ids = Object.keys(s.transport.connections);
    for (var i = 0; i < ids.length; i++) {
      conns[ids[i]] = !!(s.transport.connections[ids[i]] && s.transport.connections[ids[i]].open);
    }
  }
  return {
    rttMs: roomState ? roomState.rttMs : null,
    role: s.role || (roomState && roomState.role) || null,
    status: roomState ? roomState.status : s.status,
    code: s.code,
    seq: lastSeq,
    violations: violationCount,
    lastHash: gameState ? gameState.lastHash : null,
    gameStatus: gameState ? gameState.status : null,
    connections: conns
  };
}

function renderPanel() {
  if (!panel) return;
  var body = panel.querySelector('#diag-body');
  var logEl = panel.querySelector('#diag-log');
  if (body) body.textContent = JSON.stringify(snapshot(), null, 2);
  if (logEl) {
    var lines = [];
    for (var i = Math.max(0, ring.length - 40); i < ring.length; i++) {
      var e = ring[i];
      lines.push(e.t.slice(11, 19) + ' ' + e.kind + (e.data ? ' ' + JSON.stringify(e.data) : ''));
    }
    logEl.textContent = lines.join('\n');
  }
}

export function openDiagnostics() {
  if (panel) {
    renderPanel();
    return;
  }
  panel = document.createElement('aside');
  panel.id = 'diag-panel';
  panel.className = 'diag-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', t('diag.aria'));
  panel.innerHTML =
    '<div class="diag-panel__head">' +
      '<b>' + escapeHtml(t('diag.title')) + '</b>' +
      '<span>' +
        '<button class="btn btn--small btn--secondary" id="diag-export" type="button">' + escapeHtml(t('diag.export')) + '</button> ' +
        '<button class="btn btn--small btn--secondary" id="diag-close" type="button">' + escapeHtml(t('common.close')) + '</button>' +
      '</span>' +
    '</div>' +
    '<pre id="diag-body"></pre>' +
    '<pre id="diag-log"></pre>';
  document.body.appendChild(panel);
  panel.querySelector('#diag-close').addEventListener('click', closeDiagnostics);
  panel.querySelector('#diag-export').addEventListener('click', function () {
    download('nim-diagnostic.json', JSON.stringify({
      exportedAt: new Date().toISOString(),
      snapshot: snapshot(),
      log: getDiagLog()
    }, null, 2));
  });
  renderPanel();
}

export function closeDiagnostics() {
  if (!panel) return;
  if (panel.parentNode) panel.parentNode.removeChild(panel);
  panel = null;
}

export function toggleDiagnostics() {
  if (panel) closeDiagnostics();
  else openDiagnostics();
}

export function installDiagnostics() {
  if (installed) return;
  installed = true;
  capture();
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
        e.preventDefault();
        toggleDiagnostics();
      } else if (e.key === 'Escape' && panel) {
        closeDiagnostics();
      }
    });
  }
}

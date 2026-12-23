import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';
import { getProfile, getSettings } from '../../storage/local.js';
import { listDirectory, mergeEntries, upsert as upsertDirectory } from '../../storage/directoryRepo.js';
import { createArcadeController, takeLastOutcome } from '../../controllers/arcadeController.js';
import { createArcadeSignaling } from '../../network/arcadeSignaling.js';
import { toast } from '../notify.js';

var SVG_NS = 'http://www.w3.org/2000/svg';
var PATH_D = 'M 40 130 C 150 20, 210 165, 300 90 S 460 20, 560 110';

function svg(tag, attrs) {
  var node = document.createElementNS(SVG_NS, tag);
  for (var key in attrs) {
    if (Object.prototype.hasOwnProperty.call(attrs, key)) node.setAttribute(key, String(attrs[key]));
  }
  return node;
}

function easeInOutCubic(p) {
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}

export function renderArcade(container, params, ctx) {
  container.innerHTML =
    '<div class="arcade">' +
      '<h1 class="page-title">' + escapeHtml(t('nav.arcade')) + '</h1>' +
      '<p class="page-sub mt-3">' + escapeHtml(t('arcade.subtitle')) + '</p>' +
      '<p class="banner banner--warn mt-4">' + escapeHtml(t('arcade.forced')) + '</p>' +
      '<div class="banner banner--ok mt-4" id="arcade-result" role="status" hidden></div>' +

      '<div class="card mt-6">' +
        '<p class="kicker">' + escapeHtml(t('arcade.ladder')) + '</p>' +
        '<div id="arcade-map-host" class="arcade-map-host mt-3"></div>' +
        '<div id="arcade-names" class="arcade-names mt-3"></div>' +
      '</div>' +

      '<div class="card mt-4">' +
        '<p class="kicker">' + escapeHtml(t('arcade.next')) + '</p>' +
        '<p class="arcade-current" id="arcade-current">—</p>' +
        '<p class="muted small" id="arcade-note">' + escapeHtml(t('arcade.botNoScore')) + '</p>' +
        '<div class="game-actions mt-4">' +
          '<button class="btn btn--primary" id="arcade-challenge" type="button">' + escapeHtml(t('arcade.challenge')) + '</button>' +
          '<button class="btn btn--secondary" id="arcade-play" type="button" disabled>' + escapeHtml(t('arcade.start')) + '</button>' +
          '<button class="btn btn--secondary" id="arcade-reset" type="button">' + escapeHtml(t('common.retry')) + '</button>' +
        '</div>' +
        '<p class="field__error" id="arcade-status" aria-live="polite"></p>' +
      '</div>' +
    '</div>';

  var profile = getProfile();
  var nodes = [];
  var points = [];
  var pathEl = null;
  var pion = null;
  var found = null;
  var ctrl = null;
  var pendingSearch = false;
  var closed = false;
  var transport = ctx && ctx.arcadeTransport ? ctx.arcadeTransport() : null;
  var knownPool = [];

  function directoryEntries() {
    var now = Date.now();
    var entries = [
      { peerId: profile.peerId, pseudo: profile.pseudo, score: profile.score, lastSeen: now }
    ];
    for (var i = 0; i < knownPool.length; i++) {
      entries.push({
        peerId: knownPool[i].peerId, pseudo: knownPool[i].pseudo,
        score: knownPool[i].score, lastSeen: now
      });
    }
    return entries;
  }

  function acceptChallenge(from, payload) {
    var challengerId = payload && payload.peerId ? payload.peerId : from;
    if (challengerId) {
      upsertDirectory({
        peerId: String(challengerId).slice(0, 32),
        pseudo: String((payload && payload.pseudo) || t('common.player')).slice(0, 20),
        score: Number.isFinite(payload && payload.score) ? payload.score : 1200,
        lastSeen: Date.now()
      }).catch(function () {});
    }
    if (!ctx || typeof ctx.acceptArcadeChallenge !== 'function') return { accept: false };
    var res = ctx.acceptArcadeChallenge(from, payload);
    if (!res || !res.ok) return { accept: false };
    toast(t('arcade.challengeAcceptedRoom', { code: res.code }), 'ok');
    return { accept: true, code: res.code, entries: directoryEntries() };
  }

  function mergeSharedDirectory(entries) {
    if (!Array.isArray(entries) || !entries.length) return;
    mergeEntries(entries).catch(function () {});
  }

  var signaling = transport
    ? createArcadeSignaling(transport, { onChallenge: acceptChallenge, onDirectory: mergeSharedDirectory })
    : null;

  function buildMap() {
    var host = container.querySelector('#arcade-map-host');
    if (!host) return;
    host.innerHTML = '';
    nodes = [];
    points = [];
    var map = svg('svg', { class: 'arcade-map', viewBox: '0 0 600 170', role: 'img', 'aria-label': t('arcade.ladder') });
    pathEl = svg('path', { d: PATH_D, class: 'arcade-map__path', fill: 'none' });
    map.appendChild(pathEl);
    host.appendChild(map);

    var state = ctrl ? ctrl.state() : null;
    var total = state ? state.ladder.length : 0;
    try {
      var length = pathEl.getTotalLength();
      for (var i = 0; i < total; i++) {
        var pt = pathEl.getPointAtLength((length * i) / Math.max(1, total - 1));
        points.push(pt);
        var dot = svg('circle', { cx: pt.x, cy: pt.y, r: 10, class: 'arcade-map__node' });
        var label = svg('text', { x: pt.x, y: pt.y - 18, class: 'arcade-map__label', 'text-anchor': 'middle' });
        label.textContent = String(i + 1);
        map.appendChild(dot);
        map.appendChild(label);
        nodes.push(dot);
      }
      pion = svg('circle', { cx: 0, cy: 0, r: 6, class: 'arcade-map__pion' });
      map.appendChild(pion);
      place(state.index);
    } catch (e) {
      // getTotalLength indisponible (environnement de test) : carte sans points.
    }

    var names = container.querySelector('#arcade-names');
    names.innerHTML = '';
    if (!state) return;
    for (var j = 0; j < total; j++) {
      var item = document.createElement('span');
      item.className = 'arcade-name' + (j === state.index ? ' is-current' : '');
      item.textContent = state.ladder[j].pseudo + ' · ' + state.ladder[j].score;
      names.appendChild(item);
    }
  }

  function place(index) {
    if (!pion || !points.length) return;
    var pt = points[Math.max(0, Math.min(points.length - 1, index))];
    pion.setAttribute('cx', pt.x);
    pion.setAttribute('cy', pt.y);
  }

  function animate(from, to) {
    var reduced = getSettings().reducedMotion ||
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduced || !pion || points.length < 2 || from === to) {
      place(to);
      return;
    }
    var a = points[Math.max(0, Math.min(points.length - 1, from))];
    var b = points[Math.max(0, Math.min(points.length - 1, to))];
    var start = performance.now();
    function frame(now) {
      if (closed || !pion || !pion.isConnected) return;
      var p = Math.min(1, (now - start) / 1500);
      var e = easeInOutCubic(p);
      pion.setAttribute('cx', a.x + (b.x - a.x) * e);
      pion.setAttribute('cy', a.y + (b.y - a.y) * e);
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function refresh() {
    if (!ctrl) return;
    var state = ctrl.state();
    container.querySelector('#arcade-current').textContent = state.current
      ? t('arcade.currentScore', { pseudo: state.current.pseudo, score: state.current.score })
      : '—';
    var note = container.querySelector('#arcade-note');
    note.textContent = t('arcade.botNoScore') +
      (state.forced && state.forced.mode ? t('arcade.forcedNote') : '');
    buildMap();
    var dots = container.querySelectorAll('.arcade-map__node');
    for (var i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('is-current', i === state.index);
    }
  }

  function runSearch() {
    var status = container.querySelector('#arcade-status');
    if (!ctrl) {
      pendingSearch = true;
      status.textContent = t('arcade.searching');
      return;
    }
    status.textContent = t('arcade.searching');
    container.querySelector('#arcade-play').disabled = true;
    ctrl.search().then(function (result) {
      if (closed) return;
      found = result;
      if (found.bot) {
        status.textContent = t('arcade.bot');
      } else {
        status.textContent = t('arcade.challengeAccepted', { code: found.code });
      }
      container.querySelector('#arcade-play').disabled = false;
    }).catch(function (err) {
      status.textContent = String(err);
    });
  }

  function showOutcome(outcome) {
    var banner = container.querySelector('#arcade-result');
    if (!banner || !outcome) return;
    var won = outcome.result === 'WIN' || outcome.result === 'FORFEIT_WIN';
    banner.hidden = false;
    banner.className = 'banner mt-4 ' + (won ? 'banner--ok' : 'banner--warn');
    banner.textContent = (won ? t('arcade.win') : t('arcade.lose')) +
      (outcome.delta ? ' (' + (outcome.delta > 0 ? '+' : '') + outcome.delta + ')' : '');
  }

  function afterReady() {
    refresh();
    var outcome = takeLastOutcome();
    if (outcome && Date.now() - outcome.at < 10 * 60 * 1000) {
      showOutcome(outcome);
      if (outcome.advanced) {
        place(outcome.before);
        animate(outcome.before, ctrl.state().index);
      }
    }
    if (pendingSearch) {
      pendingSearch = false;
      runSearch();
    }
  }

  listDirectory().then(function (rows) {
    if (closed) return;
    var pool = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r || !r.peerId || r.peerId === profile.peerId) continue;
      pool.push({ peerId: r.peerId, pseudo: r.pseudo, score: r.score });
    }
    knownPool = pool;
    ctrl = createArcadeController({ signaling: signaling, profile: profile, pool: pool });
    afterReady();
  }).catch(function () {
    if (closed) return;
    ctrl = createArcadeController({ signaling: signaling, profile: profile, pool: [] });
    afterReady();
  });

  container.querySelector('#arcade-challenge').addEventListener('click', function () {
    runSearch();
  });

  container.querySelector('#arcade-play').addEventListener('click', function () {
    if (!found) return;
    if (!found.bot && found.code) {
      if (ctx && ctx.joinArcade) ctx.joinArcade(found.code);
      return;
    }
    if (ctx && ctx.startBot) ctx.startBot(profile, { arcade: true });
  });

  container.querySelector('#arcade-reset').addEventListener('click', function () {
    if (!ctrl) return;
    var before = ctrl.state().index;
    ctrl.reset();
    found = null;
    container.querySelector('#arcade-play').disabled = true;
    container.querySelector('#arcade-status').textContent = '';
    container.querySelector('#arcade-result').hidden = true;
    refresh();
    animate(before, 0);
  });

  return function () {
    closed = true;
    if (signaling) signaling.close();
    if (ctx && typeof ctx.closeIdentity === 'function') ctx.closeIdentity();
  };
}

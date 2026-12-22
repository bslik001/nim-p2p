import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';
import { getSettings } from '../../storage/local.js';
import { createArcadeController } from '../../controllers/arcadeController.js';
import { createArcadeSignaling } from '../../network/arcadeSignaling.js';
import { getProfile } from '../../storage/local.js';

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

      '<div class="card mt-6">' +
        '<p class="kicker">' + escapeHtml(t('arcade.ladder')) + '</p>' +
        '<div id="arcade-map-host" class="arcade-map-host mt-3"></div>' +
        '<div id="arcade-names" class="arcade-names mt-3"></div>' +
      '</div>' +

      '<div class="card mt-4">' +
        '<p class="kicker">' + escapeHtml(t('arcade.next')) + '</p>' +
        '<p class="arcade-current" id="arcade-current"></p>' +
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
  var signaling = null;
  var transport = ctx && ctx.arcadeTransport ? ctx.arcadeTransport() : null;
  if (transport) signaling = createArcadeSignaling(transport);

  var ctrl = createArcadeController({ signaling: signaling, profile: profile });

  function buildMap() {
    var host = container.querySelector('#arcade-map-host');
    host.innerHTML = '';
    nodes = [];
    points = [];
    var map = svg('svg', { class: 'arcade-map', viewBox: '0 0 600 170', role: 'img', 'aria-label': t('arcade.ladder') });
    pathEl = svg('path', { d: PATH_D, class: 'arcade-map__path', fill: 'none' });
    map.appendChild(pathEl);
    host.appendChild(map);

    var state = ctrl.state();
    var total = state.ladder.length;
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
      // getTotalLength indisponible (tests Node) : on garde la carte vide.
    }

    var names = container.querySelector('#arcade-names');
    names.innerHTML = '';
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
    var a = points[from];
    var b = points[to];
    var start = performance.now();
    function frame(now) {
      var p = Math.min(1, (now - start) / 1500);
      var e = easeInOutCubic(p);
      pion.setAttribute('cx', a.x + (b.x - a.x) * e);
      pion.setAttribute('cy', a.y + (b.y - a.y) * e);
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function refresh() {
    var state = ctrl.state();
    container.querySelector('#arcade-current').textContent = state.current
      ? state.current.pseudo + ' · score ' + state.current.score
      : '—';
    var dots = container.querySelectorAll('.arcade-map__node');
    for (var i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('is-current', i === state.index);
    }
    var names = container.querySelectorAll('.arcade-name');
    for (var j = 0; j < names.length; j++) names[j].classList.toggle('is-current', j === state.index);
    buildMap();
  }

  container.querySelector('#arcade-challenge').addEventListener('click', function () {
    var status = container.querySelector('#arcade-status');
    status.textContent = t('arcade.searching');
    ctrl.search().then(function (result) {
      found = result;
      if (found.bot) {
        status.textContent = t('arcade.bot');
        container.querySelector('#arcade-play').disabled = false;
      } else {
        status.textContent = t('common.copied') + ' — ' + found.code;
        container.querySelector('#arcade-play').disabled = false;
      }
    }).catch(function (err) {
      status.textContent = String(err);
    });
  });

  container.querySelector('#arcade-play').addEventListener('click', function () {
    if (!found) return;
    if (!found.bot && found.code) {
      location.hash = '#/join/' + encodeURIComponent(found.code);
      return;
    }
    // Repli bot : on ouvre un salon local, la logique du bot est branchée côté session.
    if (ctx && ctx.startBot) ctx.startBot(profile, ctrl);
  });

  container.querySelector('#arcade-reset').addEventListener('click', function () {
    var before = ctrl.state().index;
    ctrl.reset();
    found = null;
    container.querySelector('#arcade-play').disabled = true;
    container.querySelector('#arcade-status').textContent = '';
    buildMap();
    animate(before, 0);
  });

  buildMap();
  refresh();

  return function () {
    if (signaling) signaling.close();
  };
}

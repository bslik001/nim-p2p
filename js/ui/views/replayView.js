// Tous les textes importes passent par textContent.
import { t, reasonText } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';
import { createReplayController } from '../../controllers/replayController.js';

var pendingGame = null;

export function setReplayGame(game) {
  pendingGame = game || null;
}

function el(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function drawBoard(host, lines, before, after) {
  host.innerHTML = '';
  for (var i = 0; i < lines.length; i++) {
    var row = el('div', 'board__row');
    row.appendChild(el('span', 'board__label', t('game.lineShort') + (i + 1)));
    var sticks = el('div', 'board__sticks');
    for (var j = 0; j < lines[i]; j++) {
      var removed = after && j >= after[i];
      var added = before && j >= before[i];
      var stick = el('button', 'stick' + (removed ? ' is-removed' : added ? ' is-preview' : ''));
      stick.type = 'button';
      stick.disabled = true;
      sticks.appendChild(stick);
    }
    row.appendChild(sticks);
    host.appendChild(row);
  }
}

export function renderReplay(container) {
  container.innerHTML =
    '<div class="replay">' +
      '<h1 class="page-title">' + escapeHtml(t('nav.replay')) + '</h1>' +
      '<p class="page-sub mt-3">' + escapeHtml(t('replay.subtitle')) + '</p>' +

      '<div class="card mt-6">' +
        '<label class="btn btn--secondary" for="replay-file">' + escapeHtml(t('replay.choose')) + '</label>' +
        '<input type="file" id="replay-file" accept=".json,.csv,application/json,text/csv" hidden>' +
        '<span class="muted small mt-3" id="replay-filename"></span>' +
      '</div>' +

      '<div class="banner banner--warn mt-4" id="replay-status" role="status">' + escapeHtml(t('replay.choose')) + '</div>' +

      '<section class="card replay-review mt-4" id="replay-review" hidden>' +
        '<div class="replay-meta mono small" id="replay-meta"></div>' +
        '<div class="replay-boards mt-4">' +
          '<div><p class="kicker">' + escapeHtml(t('replay.before')) + '</p><div class="board" id="replay-before"></div></div>' +
          '<div><p class="kicker">' + escapeHtml(t('replay.after')) + '</p><div class="board" id="replay-after"></div></div>' +
        '</div>' +
        '<div class="replay-nav mt-4">' +
          '<button class="btn btn--secondary" id="replay-first" type="button">' + escapeHtml(t('replay.first')) + '</button>' +
          '<button class="btn btn--secondary" id="replay-prev" type="button">' + escapeHtml(t('replay.prev')) + '</button>' +
          '<button class="btn btn--secondary" id="replay-next" type="button">' + escapeHtml(t('replay.next')) + '</button>' +
          '<button class="btn btn--secondary" id="replay-last" type="button">' + escapeHtml(t('replay.last')) + '</button>' +
          '<button class="btn btn--secondary" id="replay-auto" type="button">' + escapeHtml(t('replay.auto')) + '</button>' +
          '<button class="btn btn--primary" id="replay-export" type="button">' + escapeHtml(t('replay.export')) + '</button>' +
        '</div>' +
        '<p class="muted small mt-3" id="replay-counter" aria-live="polite"></p>' +
      '</section>' +
    '</div>';

  var statusEl = container.querySelector('#replay-status');
  var reviewEl = container.querySelector('#replay-review');
  var metaEl = container.querySelector('#replay-meta');
  var beforeEl = container.querySelector('#replay-before');
  var afterEl = container.querySelector('#replay-after');
  var counterEl = container.querySelector('#replay-counter');
  var filenameEl = container.querySelector('#replay-filename');

  function draw() {
    var s = ctrl.state();
    if (s.error) {
      statusEl.textContent = t('replay.importFailed', { reason: reasonText(s.error) });
      statusEl.className = 'banner banner--warn';
      reviewEl.hidden = true;
      return;
    }
    if (!s.game) {
      statusEl.textContent = t('replay.choose');
      statusEl.className = 'banner banner--warn';
      reviewEl.hidden = true;
      return;
    }

    var ok = s.check && s.check.ok;
    statusEl.textContent = ok
      ? t('replay.integrityOk')
      : t('replay.tampered', { n: s.check && s.check.at ? s.check.at : '?' });
    statusEl.className = 'banner ' + (ok ? 'banner--ok' : 'banner--warn');
    reviewEl.hidden = false;

    var slide = ctrl.current();
    metaEl.innerHTML = '';
    metaEl.appendChild(el('span', '', t('replay.metaGame', { id: s.game.gameId })));
    metaEl.appendChild(document.createTextNode(' · '));
    metaEl.appendChild(el('span', '', t('replay.metaSeed', { seed: s.game.seed })));
    if (s.game.config) {
      metaEl.appendChild(document.createTextNode(' · '));
      metaEl.appendChild(el('span', '', t('replay.metaTiming', {
        move: Math.round((s.game.config.moveMs || 0) / 1000),
        grace: Math.round((s.game.config.graceMs || 0) / 1000)
      })));
    }
    if (s.game.arcade) {
      metaEl.appendChild(document.createTextNode(' · '));
      metaEl.appendChild(el('span', 'badge', t('nav.arcade')));
    }
    if (s.game.tournoi) {
      metaEl.appendChild(document.createTextNode(' · '));
      metaEl.appendChild(el('span', 'badge', t('replay.metaTournament', { id: s.game.tournoi.matchId || '' })));
    }
    if (slide) {
      var evt = slide.event;
      var label = evt.kind === 'JOKER' ? 'Joker' : t('game.lineShort') + (evt.ligne + 1) + ' −' + evt.qte;
      metaEl.appendChild(document.createTextNode(' · '));
      metaEl.appendChild(el('span', '', evt.joueur + ' : ' + label + ' (' + (evt.tempsMs / 1000).toFixed(1) + ' s)'));
      drawBoard(beforeEl, slide.before, null, slide.after);
      drawBoard(afterEl, slide.after, slide.before, null);
      counterEl.textContent = t('replay.slide', { n: s.index + 1, total: s.slides.length }) +
        ' · ' + slide.hash;
    } else {
      drawBoard(beforeEl, s.game.plateauInitial, null, null);
      drawBoard(afterEl, s.game.plateauInitial, null, null);
      counterEl.textContent = t('lobby.empty');
    }
  }

  var ctrl = createReplayController({ onChange: draw });

  container.querySelector('#replay-file').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    ctrl.stop();
    filenameEl.textContent = file.name;
    ctrl.loadFile(file);
  });
  container.querySelector('#replay-first').addEventListener('click', function () { ctrl.stop(); ctrl.first(); });
  container.querySelector('#replay-prev').addEventListener('click', function () { ctrl.stop(); ctrl.prev(); });
  container.querySelector('#replay-next').addEventListener('click', function () { ctrl.stop(); ctrl.next(); });
  container.querySelector('#replay-last').addEventListener('click', function () { ctrl.stop(); ctrl.last(); });
  container.querySelector('#replay-auto').addEventListener('click', function () {
    if (ctrl.state().playing) ctrl.stop();
    else ctrl.play();
    draw();
  });
  container.querySelector('#replay-export').addEventListener('click', function () {
    ctrl.exportJson();
  });

  function onKey(e) {
    if (reviewEl.hidden) return;
    if (e.key === 'ArrowLeft') { ctrl.stop(); ctrl.prev(); }
    else if (e.key === 'ArrowRight') { ctrl.stop(); ctrl.next(); }
    else return;
    e.preventDefault();
  }
  document.addEventListener('keydown', onKey);

  draw();

  if (pendingGame) {
    var game = pendingGame;
    pendingGame = null;
    filenameEl.textContent = (game.gameId || t('replay.defaultName')) + '.json';
    ctrl.loadText(JSON.stringify(game), filenameEl.textContent);
  }

  return function () {
    ctrl.destroy();
    document.removeEventListener('keydown', onKey);
  };
}

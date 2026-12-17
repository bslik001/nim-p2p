import { t } from '../../app/i18n.js';
import { on, off } from '../../app/eventBus.js';
import { getProfile, getSettings } from '../../storage/local.js';
import { escapeHtml } from '../../utils/dom.js';

export function renderGame(container, params, ctx) {
  var s = ctx.session();
  var game = s.game;
  var profile = getProfile();
  var settings = getSettings();
  var moveMs = settings.moveMs || 15000;
  var turnStart = Date.now();
  var autoDone = false;
  var selection = { ligne: -1, qte: 0 };

  function other() {
    return s.role === 'HOST' ? 'Adversaire' : 'Hôte';
  }

  function timerText() {
    var left = Math.max(0, moveMs - (Date.now() - turnStart));
    var sec = Math.ceil(left / 1000);
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }

  function renderBoard(lines) {
    var html = '';
    for (var i = 0; i < lines.length; i++) {
      html += '<div class="board__row"><span class="board__label">L' + (i + 1) + '</span><div class="board__sticks">';
      for (var j = 0; j < lines[i]; j++) {
        var selected = i === selection.ligne && j >= lines[i] - selection.qte;
        html += '<button type="button" class="stick' + (selected ? ' is-selected' : '') + '"' +
          ' data-line="' + i + '" data-index="' + j + '"' +
          ' aria-label="Ligne ' + (i + 1) + ', bâtonnet ' + (j + 1) + '"' +
          ' aria-pressed="' + (selected ? 'true' : 'false') + '"></button>';
      }
      html += '</div></div>';
    }
    return html;
  }

  function renderMoves(events) {
    if (!events.length) return '<p class="muted small">Aucun coup pour le moment.</p>';
    var html = '';
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      var who = e.joueur === s.role ? profile.pseudo : other();
      var line = e.kind === 'MOVE' ? 'L' + (e.ligne + 1) + ' −' + e.qte : 'Joker';
      html += '<div>' + (i + 1) + '. ' + escapeHtml(who) + ' ' + escapeHtml(line) +
        ' · ' + (Number(e.tempsMs) / 1000).toFixed(1) + ' s</div>';
    }
    return html;
  }

  function draw() {
    var st = game.state();
    var local = st.local;
    var myTurn = local.tour === s.role && st.status === 'EN_COURS';
    var html = '<div class="game">';

    if (st.incident) {
      html += '<div class="banner banner--warn" role="status">Incident : ' + escapeHtml(st.incident) + '</div>';
    }

    html +=
      '<section class="game__main">' +
        '<div class="card pl turn-card' + (myTurn ? ' turn-card--active' : '') + '">' +
          '<span class="avatar">' + escapeHtml(other().slice(0, 1)) + '</span>' +
          '<div><b>' + escapeHtml(other()) + '</b><div class="mut small">' +
            (myTurn ? 'En attente de ton coup' : 'À son tour') + '</div></div>' +
          '<span class="timer" id="opponent-timer">' + timerText() + '</span>' +
        '</div>' +

        '<div class="card board-card">' +
          '<span class="mode-badge">' + escapeHtml(local.mode === 'MBOUTMAN'
            ? 'MBOUTMAN : prendre le dernier bâtonnet fait perdre'
            : 'DONMAN : prendre le dernier bâtonnet fait gagner') + '</span>' +
          '<div class="board mt-4">' + renderBoard(local.lignes) + '</div>' +
          '<p class="muted small mt-3" id="selection-hint">' +
            (selection.qte ? selection.qte + ' bâtonnet(s) sélectionné(s) sur L' + (selection.ligne + 1) : 'Sélectionne des bâtonnets sur une ligne.') +
          '</p>' +
        '</div>' +

        '<div class="card pl turn-card' + (myTurn ? ' turn-card--active' : '') + '">' +
          '<span class="avatar">' + escapeHtml((profile.avatar || 'A').slice(0, 1)) + '</span>' +
          '<div><b>' + escapeHtml(profile.pseudo) + '</b> <span class="mut">' + escapeHtml(profile.score) + '</span>' +
            '<div class="mut small">' + (myTurn ? 'À toi de jouer' : 'En attente de l\'adversaire') + '</div></div>' +
          '<span class="timer" id="my-timer">' + timerText() + '</span>' +
        '</div>' +

        '<div class="game-actions">' +
          '<button class="btn btn--primary" id="btn-validate" type="button"' + (myTurn && selection.qte ? '' : ' disabled') + '>Valider le coup</button>' +
          '<button class="btn btn--secondary" id="btn-joker" type="button"' + (myTurn ? '' : ' disabled') + '>Utiliser Joker</button>' +
          '<button class="btn btn--danger" id="btn-resign" type="button">Abandonner</button>' +
        '</div>' +

        (st.status === 'TERMINEE'
          ? '<div class="banner banner--ok" role="status">Partie terminée — vainqueur : ' +
              escapeHtml(st.winner === s.role ? profile.pseudo : other()) + '</div>'
          : '') +
      '</section>' +

      '<aside class="game__side">' +
        '<div class="card"><b>Coups</b><div class="move-list mono small mt-3">' + renderMoves(game.events()) + '</div>' +
          '<div class="mut small mt-4">Empreinte : ' + escapeHtml(st.lastHash) + '</div></div>' +
        '<div class="card"><b>Salon</b><div class="mut small mt-3">' +
          'Code : ' + escapeHtml(s.code) + '<br>Chrono : ' + Math.round(moveMs / 1000) + ' s<br>Empreintes vérifiées' +
        '</div></div>' +

    '</div>';

    container.innerHTML = html;
  }

  function onState() { draw(); }

  function onEvent(detail) {
    turnStart = Date.now();
    autoDone = false;
    selection = { ligne: -1, qte: 0 };
    draw();
  }

  container.addEventListener('click', function (e) {
    var target = e.target;
    if (target.classList && target.classList.contains('stick')) {
      var line = Number(target.getAttribute('data-line'));
      var st = game.state();
      if (st.local.tour !== s.role || st.status !== 'EN_COURS') return;
      if (selection.ligne === line && selection.qte === st.local.lignes[line]) {
        selection = { ligne: -1, qte: 0 };
      } else {
        selection = { ligne: line, qte: selection.ligne === line ? selection.qte + 1 : 1 };
      }
      draw();
      return;
    }
    if (target.id === 'btn-validate') {
      if (selection.qte) game.play({ ligne: selection.ligne, qte: selection.qte });
      return;
    }
    if (target.id === 'btn-joker') {
      game.joker();
      return;
    }
    if (target.id === 'btn-resign') {
      game.sendRaw('RESIGN', {});
    }
  });

  on('game:state', onState);
  on('game:event', onEvent);

  var ticker = setInterval(function () {
    var a = container.querySelector('#my-timer');
    var b = container.querySelector('#opponent-timer');
    if (a) a.textContent = timerText();
    if (b) b.textContent = timerText();
    var st = game.state();
    if (st.status === 'EN_COURS' && st.local.tour === s.role && !autoDone && Date.now() - turnStart >= moveMs) {
      autoDone = true;
      game.auto();
    }
  }, 200);

  draw();

  return function () {
    clearInterval(ticker);
    off('game:state', onState);
    off('game:event', onEvent);
  };
}

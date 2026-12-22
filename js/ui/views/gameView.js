import { t } from '../../app/i18n.js';
import { on, off } from '../../app/eventBus.js';
import { getProfile, getSettings } from '../../storage/local.js';
import { escapeHtml } from '../../utils/dom.js';
import { toast, confirmDialog } from '../notify.js';
import { beep } from '../sound.js';

export function renderGame(container, params, ctx) {
  var s = ctx.session();
  var game = s.game;
  var profile = getProfile();
  var settings = getSettings();
  var payloadConfig = s.payload && s.payload.config ? s.payload.config : null;
  var moveMs = payloadConfig && payloadConfig.moveMs ? payloadConfig.moveMs : (settings.moveMs || 15000);
  var graceMs = payloadConfig && payloadConfig.graceMs ? payloadConfig.graceMs : (settings.graceMs || 15000);
  var selection = { ligne: -1, qte: 0 };
  var winSoundDone = false;

  function other() {
    var room = s.room && s.room.state ? s.room.state() : null;
    if (room && room.participants) {
      for (var i = 0; i < room.participants.length; i++) {
        var p = room.participants[i];
        if (p.role && p.role !== s.role && p.pseudo) return p.pseudo;
      }
    }
    var forced = s.payload && s.payload.forced;
    if (forced && forced.mode) return 'Adversaire';
    return s.role === 'HOST' ? 'Adversaire' : 'Hôte';
  }

  function formatTimer(ms) {
    var left = Math.max(0, Number.isFinite(ms) ? ms : 0);
    var sec = Math.ceil(left / 1000);
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }

  function timerText() {
    return formatTimer(game.remainingMs());
  }

  function fullTimerText() {
    return formatTimer(moveMs);
  }

  function clockStateFor(role, st, running, paused) {
    var activeRole = st.local ? st.local.tour : null;
    var isTurn = activeRole === role;
    var active = running && isTurn;
    var text = fullTimerText();
    if (active || (paused && isTurn)) text = timerText();
    return {
      active: active,
      text: text,
      className: active ? 'timer timer--active' : 'timer timer--idle'
    };
  }

  function cardLabel(role, info, isSelf, st) {
    if (st.status === 'PAUSE') return 'Partie en pause';
    if (st.status !== 'EN_COURS') return 'Partie terminée';
    if (info.active) return isSelf ? 'À toi de jouer' : 'À son tour';
    return isSelf ? 'En attente de l\'adversaire' : 'En attente de ton coup';
  }

  function pauseInfo() {
    var st = game.state();
    var deadline = st.pauseDeadline || 0;
    var left = Math.max(0, deadline - Date.now());
    var sec = Math.ceil(left / 1000);
    var pct = graceMs > 0 ? Math.max(0, Math.min(100, (left / graceMs) * 100)) : 0;
    return { sec: sec, pct: pct };
  }

  function renderBoard(lines, interactive) {
    var html = '';
    for (var i = 0; i < lines.length; i++) {
      html += '<div class="board__row"><span class="board__label">L' + (i + 1) + '</span><div class="board__sticks">';
      for (var j = 0; j < lines[i]; j++) {
        var selected = i === selection.ligne && j >= lines[i] - selection.qte;
        html += '<button type="button" class="stick' + (selected ? ' is-selected' : '') + '"' +
          ' data-line="' + i + '" data-index="' + j + '"' +
          (interactive ? '' : ' disabled') +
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
      var line = e.kind === 'MOVE'
        ? 'L' + (e.ligne + 1) + ' −' + e.qte + (e.auto ? ' (auto)' : '')
        : 'Joker : mode inversé';
      html += '<div class="move-row' + (i === events.length - 1 ? ' is-last' : '') + '">' +
        (i + 1) + '. ' + escapeHtml(who) + ' ' + escapeHtml(line) +
        ' · ' + (Number(e.tempsMs) / 1000).toFixed(1) + ' s</div>';
    }
    return html;
  }

  function renderPauseOverlay() {
    var info = pauseInfo();
    var st = game.state();
    var manual = st.pauseReason === 'MANUAL';
    var title = manual
      ? 'Partie en pause'
      : (st.pauseWho && st.pauseWho !== s.role
        ? other() + ' est absent — reconnexion en attente'
        : 'Partie en pause');
    var body = manual
      ? '<p class="small">La partie est en pause. Le chrono est figé.</p>' +
        '<p class="muted small">L\'hôte peut reprendre la partie ou l\'abandonner.</p>'
      : '<p class="small">La partie est en pause. Le chrono est figé.</p>' +
        '<div class="pause-overlay__count" id="pause-countdown">' + info.sec + ' s</div>' +
        '<div class="pause-overlay__bar" aria-hidden="true"><span id="pause-progress" style="width:' + info.pct.toFixed(1) + '%"></span></div>' +
        '<p class="muted small">Passé ce délai, la partie sera déclarée en forfait.</p>';
    return '<div class="pause-overlay" role="alertdialog" aria-live="assertive" aria-label="Partie en pause">' +
      '<p class="pause-overlay__title">' + escapeHtml(title) + '</p>' + body +
      '</div>';
  }

  function renderTerminal(st) {
    if (st.status === 'TERMINEE') {
      return '<div class="banner banner--ok" role="status">Partie terminée — vainqueur : ' +
        escapeHtml(st.winner === s.role ? profile.pseudo : other()) + '</div>';
    }
    if (st.status === 'FORFAIT') {
      return '<div class="banner banner--warn" role="status">Partie terminée par forfait ou abandon — vainqueur : ' +
        escapeHtml(st.winner === s.role ? profile.pseudo : other()) + '</div>';
    }
    if (st.status === 'INVALIDEE') {
      return '<div class="banner banner--danger" role="alert">Partie invalidée — comportement suspect détecté.</div>';
    }
    return '';
  }

  function draw() {
    var st = game.state();
    var local = st.local;
    var isSpectator = s.role === 'SPECTATOR';
    var running = st.status === 'EN_COURS';
    var paused = st.status === 'PAUSE';
    var myTurn = !isSpectator && local.tour === s.role && running;
    var myRole = s.role;
    var opponentRole = myRole === 'HOST' ? 'GUEST' : 'HOST';
    var myClock = clockStateFor(myRole, st, running, paused);
    var oppClock = clockStateFor(opponentRole, st, running, paused);
    var jokerUnavailable = !!(local.jokerUsed &&
      (local.jokerUsed[s.role] || (local.jokerOff && local.jokerOff.indexOf(s.role) !== -1)));
    var html = '<div class="game">';

    if (st.incident) {
      html += '<div class="banner banner--warn" role="status">Incident : ' + escapeHtml(st.incident) + '</div>';
    }

    html +=
      '<section class="game__main">' +
        '<div class="card pl turn-card' + (oppClock.active ? ' turn-card--active' : '') + '">' +
          '<span class="avatar">' + escapeHtml(other().slice(0, 1)) + '</span>' +
          '<div><b>' + escapeHtml(other()) + '</b><div class="mut small">' +
            escapeHtml(cardLabel(opponentRole, oppClock, false, st)) + '</div></div>' +
          '<span class="' + oppClock.className + '" id="opponent-timer">' + oppClock.text + '</span>' +
        '</div>' +

        '<div class="card board-card">' +
          '<span class="mode-badge">' + escapeHtml(local.mode === 'MBOUTMAN'
            ? 'MBOUTMAN : prendre le dernier bâtonnet fait perdre'
            : 'DONMAN : prendre le dernier bâtonnet fait gagner') + '</span>' +
          '<div class="board-wrap mt-4">' +
            '<div class="board">' + renderBoard(local.lignes, myTurn) + '</div>' +
            (paused && !isSpectator ? renderPauseOverlay() : '') +
          '</div>' +
          '<p class="muted small mt-3" id="selection-hint">' +
            (selection.qte ? selection.qte + ' bâtonnet(s) sélectionné(s) sur L' + (selection.ligne + 1) : 'Sélectionne des bâtonnets sur une ligne.') +
          '</p>' +
        '</div>' +

        '<div class="card pl turn-card' + (myClock.active ? ' turn-card--active' : '') + '">' +
          '<span class="avatar">' + escapeHtml((profile.avatar || 'A').slice(0, 1)) + '</span>' +
          '<div><b>' + escapeHtml(s.role === 'SPECTATOR' ? 'Spectateur' : profile.pseudo) + '</b> <span class="mut">' + escapeHtml(profile.score) + '</span>' +
            '<div class="mut small">' + (isSpectator ? 'Lecture seule' : escapeHtml(cardLabel(myRole, myClock, true, st))) + '</div></div>' +
          '<span class="' + myClock.className + '" id="my-timer">' + myClock.text + '</span>' +
        '</div>' +

        '<div class="game-actions">' +
          (isSpectator
            ? '<span class="muted small">Mode spectateur — lecture seule</span>' +
              '<button class="btn btn--secondary" id="btn-leave-game" type="button">Quitter la partie</button>'
            : '<button class="btn btn--primary" id="btn-validate" type="button"' + (myTurn && selection.qte ? '' : ' disabled') + '>' + escapeHtml(t('game.confirm')) + '</button>' +
              '<button class="btn btn--secondary" id="btn-joker" type="button"' + (myTurn && !jokerUnavailable ? '' : ' disabled') + '>Utiliser Joker</button>' +
              (s.role === 'HOST' && running
                ? '<button class="btn btn--secondary" id="btn-pause" type="button">Pause</button>'
                : '') +
              (s.role === 'HOST' && paused
                ? '<button class="btn btn--primary" id="btn-resume" type="button">Reprendre</button>'
                : '') +
              '<button class="btn btn--danger" id="btn-resign" type="button"' + (st.status === 'EN_COURS' || st.status === 'PAUSE' ? '' : ' disabled') + '>Abandonner</button>') +
        '</div>' +

        renderTerminal(st) +
      '</section>' +

      '<aside class="game__side">' +
        '<div class="card"><b>Coups</b><div class="move-list mono small mt-3">' + renderMoves(game.events()) + '</div>' +
          '<div class="mut small mt-4">Empreinte : ' + escapeHtml(st.lastHash) + '</div></div>' +
        '<div class="card"><b>Salon</b><div class="mut small mt-3">' +
          'Code : ' + escapeHtml(s.code) + '<br>Chrono : ' + Math.round(moveMs / 1000) + ' s<br>Empreintes vérifiées' +
        '</div></div>' +
      '</aside>' +

    '</div>';

    container.innerHTML = html;

    if (st.status === 'TERMINEE' && st.winner === s.role && !winSoundDone && settings.sound) {
      winSoundDone = true;
      beep('win');
    }
  }

  function onState() { draw(); }

  function onEvent(event) {
    selection = { ligne: -1, qte: 0 };
    var d = (event && event.detail) || {};
    var evt = d.event;
    if (evt && settings.sound) beep(evt.kind === 'JOKER' ? 'joker' : 'move');
    draw();
  }

  function onResume() {
    toast('La partie reprend', 'ok');
  }

  function onForfeit(detail) {
    var d = (detail && detail.detail) || detail || {};
    if (!d || !d.winner) return;
    toast(d.winner === s.role ? 'Victoire par abandon ou forfait' : 'Défaite par abandon ou forfait',
      d.winner === s.role ? 'ok' : 'warn');
  }

  function onReconnected() {
    toast('Connexion rétablie : la partie reprend', 'ok');
  }

  container.addEventListener('click', function (e) {
    var target = e.target;
    if (target.classList && target.classList.contains('stick')) {
      if (s.role === 'SPECTATOR') return;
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
    if (target.id === 'btn-pause') {
      game.pause();
      return;
    }
    if (target.id === 'btn-resume') {
      game.resume();
      return;
    }
    if (target.id === 'btn-resign') {
      confirmDialog({
        title: 'Abandonner la partie ?',
        message: 'Ton adversaire remportera la victoire et le score sera mis à jour.',
        confirmLabel: 'Abandonner',
        cancelLabel: t('common.cancel'),
        danger: true
      }).then(function (ok) {
        if (ok) game.resign('RESIGN');
      });
      return;
    }
    if (target.id === 'btn-leave-game') {
      if (ctx && ctx.leave) {
        ctx.leave();
        location.hash = '#/';
      }
    }
  });

  on('game:state', onState);
  on('game:event', onEvent);
  on('game:resume', onResume);
  on('session:reconnected', onReconnected);
  on('game:forfeit', onForfeit);

  var ticker = setInterval(function () {
    var st = game.state();
    var running = st.status === 'EN_COURS';
    var paused = st.status === 'PAUSE';
    var activeRole = st.local ? st.local.tour : null;
    var myRole = s.role;
    var opponentRole = myRole === 'HOST' ? 'GUEST' : 'HOST';
    var a = container.querySelector('#my-timer');
    var b = container.querySelector('#opponent-timer');
    var myActive = running && activeRole === myRole;
    var oppActive = running && activeRole === opponentRole;
    if (a) {
      a.textContent = (myActive || (paused && activeRole === myRole)) ? timerText() : fullTimerText();
      a.className = myActive ? 'timer timer--active' : 'timer timer--idle';
    }
    if (b) {
      b.textContent = (oppActive || (paused && activeRole === opponentRole)) ? timerText() : fullTimerText();
      b.className = oppActive ? 'timer timer--active' : 'timer timer--idle';
    }
    if (st.status === 'PAUSE') {
      var info = pauseInfo();
      var count = container.querySelector('#pause-countdown');
      var progress = container.querySelector('#pause-progress');
      if (count) count.textContent = info.sec + ' s';
      if (progress) progress.style.width = info.pct.toFixed(1) + '%';
      var v = container.querySelector('#btn-validate');
      if (v) v.disabled = true;
    }
  }, 200);

  draw();

  return function () {
    clearInterval(ticker);
    off('game:state', onState);
    off('game:event', onEvent);
    off('game:resume', onResume);
    off('session:reconnected', onReconnected);
    off('game:forfeit', onForfeit);
  };
}

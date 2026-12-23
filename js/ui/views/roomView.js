import { t, reasonText } from '../../app/i18n.js';
import { on, off } from '../../app/eventBus.js';
import { escapeHtml } from '../../utils/dom.js';

export function renderRoom(container, params, ctx) {
  var code = params && params.code ? params.code : 'nim-XXXXXX';
  var link = location.origin + location.pathname + '#/join/' + encodeURIComponent(code);
  var session = ctx.session();

  container.innerHTML =
    '<div class="room">' +
      '<section class="room__col">' +
        '<div class="card">' +
          '<p class="kicker">' + escapeHtml(t('room.code')) + '</p>' +
          '<div class="room-code-row">' +
            '<span class="pill-code" id="room-code">' + escapeHtml(code) + '</span>' +
            '<button class="btn btn--secondary" id="btn-copy-code" type="button">' + escapeHtml(t('room.copyLink')) + '</button>' +
          '</div>' +
          '<p class="muted small mt-3">' + escapeHtml(t('room.shareLink')) + ' <span class="mono" id="room-link">' + escapeHtml(link) + '</span></p>' +
          '<p class="field__error" id="room-copy-feedback" aria-live="polite"></p>' +
        '</div>' +

        '<div class="card">' +
          '<p class="kicker">' + escapeHtml(t('room.participants')) + '</p>' +
          '<div id="room-players"></div>' +
          '<div class="player-row">' +
            '<span class="avatar avatar--sm">0</span>' +
            '<div class="player-row__name muted">' + escapeHtml(t('room.spectators')) + '</div>' +
            '<span><b id="spect-count">0</b> <span class="muted">/ 20</span></span>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="room__col">' +
        '<div class="card" id="room-config-card">' +
          '<p class="kicker">' + escapeHtml(t('room.params')) + '</p>' +
          '<div class="field">' +
            '<label class="field__label" for="move-ms">' + escapeHtml(t('room.move')) + '</label>' +
            '<input class="input" id="move-ms" type="number" min="5" max="120" value="15">' +
          '</div>' +
          '<div class="field mt-4">' +
            '<label class="field__label" for="reconnect-ms">' + escapeHtml(t('room.grace')) + '</label>' +
            '<input class="input" id="reconnect-ms" type="number" min="5" max="120" value="15">' +
          '</div>' +
        '</div>' +

        '<div class="card stack">' +
          '<div class="room-status">' +
            '<span class="dot" id="room-status-dot"></span>' +
            '<div>' +
              '<p class="room-status__title" id="room-status-title">' + escapeHtml(t('room.waiting')) + '</p>' +
              '<p class="muted small mt-2" id="room-status-sub">' + escapeHtml(t('room.syncInfo')) + '</p>' +
            '</div>' +
          '</div>' +
          '<button class="btn btn--primary btn--big" id="btn-start-game" type="button" disabled>' +
            escapeHtml(t('room.start')) +
          '</button>' +
          '<button class="btn btn--secondary" id="btn-leave-room" type="button">' + escapeHtml(t('room.leave')) + '</button>' +
          '<p class="field__error" id="room-error" aria-live="polite"></p>' +
        '</div>' +
      '</section>' +
    '</div>';

  var playersEl = container.querySelector('#room-players');
  var statusTitle = container.querySelector('#room-status-title');
  var statusDot = container.querySelector('#room-status-dot');
  var startBtn = container.querySelector('#btn-start-game');
  var errorEl = container.querySelector('#room-error');
  var configCard = container.querySelector('#room-config-card');
  var moveInput = container.querySelector('#move-ms');
  var graceInput = container.querySelector('#reconnect-ms');

  function refresh() {
    var s = ctx.session();
    if (!s.room || s.code !== code) return;
    var st = s.room.state();
    var list = st.participants || [];
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      html +=
        '<div class="player-row">' +
          '<span class="avatar avatar--sm">' + escapeHtml(String(p.avatar || p.pseudo || '?').slice(0, 2)) + '</span>' +
          '<div class="player-row__name"><b>' + escapeHtml(p.pseudo) + '</b> <span class="muted">' + escapeHtml(p.score) + '</span></div>' +
          '<span class="badge">' + escapeHtml(p.role === 'HOST' ? t('room.host') : t('room.guest')) + '</span>' +
        '</div>';
    }
    if (!list.some(function (p) { return p.role === 'GUEST'; })) {
      html +=
        '<div class="player-row">' +
          '<span class="avatar avatar--sm">?</span>' +
          '<div class="player-row__name"><b>' + escapeHtml(t('room.waitingShort')) + '</b></div>' +
          '<span class="badge">' + escapeHtml(t('room.guest')) + '</span>' +
        '</div>';
    }
    playersEl.innerHTML = html;
    container.querySelector('#spect-count').textContent = String((st.spectators || []).length);

    var hasGuest = list.some(function (p) { return p.role === 'GUEST'; });
    var isHost = s.role === 'HOST';
    configCard.hidden = !isHost;
    startBtn.disabled = !isHost || !hasGuest || st.status !== 'WAITING';
    statusDot.className = 'dot' + (st.status === 'RUNNING' ? ' dot--ok' : hasGuest ? ' dot--warn' : '');
    statusTitle.textContent = st.status === 'RUNNING'
      ? t('room.running')
      : (hasGuest ? t('room.guestConnected') : t('room.waiting'));
    errorEl.textContent = st.error ? reasonText(st.error) : '';
    moveInput.value = String(Math.round(st.config.moveMs / 1000));
    graceInput.value = String(Math.round(st.config.graceMs / 1000));
  }

  function onGameStart() {
    location.hash = '#/game';
  }

  var onRoomEvent = function () { refresh(); };
  on('session:room', onRoomEvent);
  on('session:gameStart', onGameStart);
  refresh();

  container.querySelector('#btn-copy-code').addEventListener('click', function () {
    copyText(code, container.querySelector('#room-copy-feedback'));
  });
  startBtn.addEventListener('click', function () {
    var s = ctx.session();
    if (!s.room) return;
    s.room.updateConfig({ moveMs: Number(moveInput.value) * 1000, graceMs: Number(graceInput.value) * 1000 });
    s.room.startGame().catch(function (err) {
      errorEl.textContent = String(err);
    });
  });
  container.querySelector('#btn-leave-room').addEventListener('click', function () {
    ctx.leave();
    location.hash = '#/';
  });
  moveInput.addEventListener('change', function () {
    var s = ctx.session();
    if (s.room && s.role === 'HOST') {
      s.room.updateConfig({ moveMs: Number(moveInput.value) * 1000, graceMs: Number(graceInput.value) * 1000 });
    }
  });
  graceInput.addEventListener('change', function () {
    var s = ctx.session();
    if (s.room && s.role === 'HOST') {
      s.room.updateConfig({ moveMs: Number(moveInput.value) * 1000, graceMs: Number(graceInput.value) * 1000 });
    }
  });

  return function () {
    off('session:room', onRoomEvent);
    off('session:gameStart', onGameStart);
  };
}

function copyText(text, feedbackEl) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () {
      feedbackEl.textContent = t('room.codeCopied');
    }).catch(function () {
      fallbackCopy(text, feedbackEl);
    });
  } else {
    fallbackCopy(text, feedbackEl);
  }
}

function fallbackCopy(text, feedbackEl) {
  var area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'absolute';
  area.style.left = '-9999px';
  document.body.appendChild(area);
  area.select();
  try {
    document.execCommand('copy');
    feedbackEl.textContent = t('room.codeCopied');
  } catch (e) {
    feedbackEl.textContent = t('room.copyFailed');
  }
  document.body.removeChild(area);
}

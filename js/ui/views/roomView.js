import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';

export function renderRoom(container, params) {
  var code = params && params.code ? params.code : 'nim-XXXXXX';
  var link = '#/join/' + encodeURIComponent(code);

  container.innerHTML =
    '<div class="room">' +
      '<section class="room__col">' +
        '<div class="card">' +
          '<p class="kicker">' + escapeHtml(t('room.code')) + '</p>' +
          '<div class="room-code-row">' +
            '<span class="pill-code" id="room-code">' + escapeHtml(code) + '</span>' +
            '<button class="btn btn--secondary" id="btn-copy-code" type="button">' + escapeHtml(t('room.copyLink')) + '</button>' +
          '</div>' +
          '<p class="muted small mt-3">Ou partage le lien : <span class="mono" id="room-link">' + escapeHtml(link) + '</span></p>' +
          '<p class="field__error" id="room-copy-feedback" aria-live="polite"></p>' +
        '</div>' +

        '<div class="card">' +
          '<p class="kicker">Participants</p>' +
          '<div class="player-row">' +
            '<span class="avatar avatar--sm">A</span>' +
            '<div class="player-row__name"><b id="host-name">Hôte</b> <span class="muted" id="host-score">1200</span></div>' +
            '<span class="badge">Hôte</span>' +
          '</div>' +
          '<div class="player-row">' +
            '<span class="avatar avatar--sm" id="guest-avatar">?</span>' +
            '<div class="player-row__name"><b id="guest-name">En attente…</b> <span class="muted" id="guest-score"></span></div>' +
            '<span class="badge" id="guest-role">Adversaire</span>' +
          '</div>' +
          '<div class="player-row">' +
            '<span class="avatar avatar--sm">0</span>' +
            '<div class="player-row__name muted">Spectateurs connectés</div>' +
            '<span><b id="spect-count">0</b> <span class="muted">/ 20</span></span>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="room__col">' +
        '<div class="card">' +
          '<p class="kicker">Paramètres de l\'hôte</p>' +
          '<div class="field">' +
            '<label class="field__label" for="move-ms">Durée d\'un coup (secondes)</label>' +
            '<input class="input" id="move-ms" type="number" min="5" max="120" value="15">' +
          '</div>' +
          '<div class="field mt-4">' +
            '<label class="field__label" for="reconnect-ms">Délai de reconnexion avant forfait (secondes)</label>' +
            '<input class="input" id="reconnect-ms" type="number" min="5" max="120" value="15">' +
          '</div>' +
        '</div>' +

        '<div class="card stack">' +
          '<div class="room-status">' +
            '<span class="dot" id="room-status-dot"></span>' +
            '<div>' +
              '<p class="room-status__title" id="room-status-title">En attente d\'un adversaire…</p>' +
              '<p class="muted small mt-2" id="room-status-sub">Le plateau, le mode et le premier joueur seront tirés ensemble par les deux joueurs.</p>' +
            '</div>' +
          '</div>' +
          '<button class="btn btn--primary btn--big" id="btn-start-game" type="button" disabled>' +
            escapeHtml(t('room.start')) +
          '</button>' +
          '<a class="btn btn--secondary" href="#/">' + escapeHtml(t('room.leave')) + '</a>' +
        '</div>' +
      '</section>' +
    '</div>';

  var copyBtn = container.querySelector('#btn-copy-code');
  var feedback = container.querySelector('#room-copy-feedback');
  copyBtn.addEventListener('click', function () {
    copyText(code, feedback);
  });
}

function copyText(text, feedbackEl) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () {
      feedbackEl.textContent = 'Code copié.';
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
    feedbackEl.textContent = 'Code copié.';
  } catch (e) {
    feedbackEl.textContent = 'Copie impossible. Copie le code manuellement.';
  }
  document.body.removeChild(area);
}

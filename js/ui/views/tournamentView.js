import { t } from '../../app/i18n.js';
import { on, off } from '../../app/eventBus.js';
import { escapeHtml } from '../../utils/dom.js';
import { getProfile, getSettings } from '../../storage/local.js';
import { createTournament, joinTournament, getSession, closeSession } from '../../app/session.js';

var SIZE_INFO = {
  4: { label: '4 joueurs', detail: 'Demi-finales et finale · 3 matchs' },
  8: { label: '8 joueurs', detail: 'Quarts, demi-finales, finale · 7 matchs' },
  16: { label: '16 joueurs', detail: 'Huitièmes à finale · 15 matchs' }
};

var ROUND_NAMES = {
  4: ['Demi-finales', 'Finale'],
  8: ['Quarts', 'Demi-finales', 'Finale'],
  16: ['Huitièmes', 'Quarts', 'Demi-finales', 'Finale']
};

export function renderTournament(container) {
  container.innerHTML =
    '<div class="tournament">' +
      '<h1 class="page-title">' + escapeHtml(t('nav.tournaments')) + '</h1>' +
      '<p class="page-sub mt-3">' + escapeHtml(t('lobby.tournament.desc')) + '</p>' +
      '<div id="tournament-body" class="mt-6"></div>' +
      '<p class="field__error" id="tournament-error" aria-live="polite"></p>' +
    '</div>';

  var body = container.querySelector('#tournament-body');
  var errorEl = container.querySelector('#tournament-error');
  var selectedSize = 4;

  function drawForm() {
    var settings = getSettings();
    var rows = '';
    [4, 8, 16].forEach(function (size) {
      rows +=
        '<label class="radio-card' + (size === selectedSize ? ' is-selected' : '') + '">' +
          '<input type="radio" name="tnm-size" value="' + size + '"' + (size === selectedSize ? ' checked' : '') + '>' +
          '<span class="radio-card__title">' + SIZE_INFO[size].label + '</span>' +
          '<span class="radio-card__detail">' + SIZE_INFO[size].detail + '</span>' +
        '</label>';
    });

    body.innerHTML =
      '<div class="grid-2">' +
        '<section class="card">' +
          '<p class="kicker">Créer un tournoi</p>' +
          '<p class="field__label mt-4">Nombre de participants</p>' +
          '<div class="size-grid mt-2">' + rows + '</div>' +
          '<div class="field mt-4">' +
            '<label class="field__label" for="tnm-move">Durée d\'un coup (secondes)</label>' +
            '<input class="input" id="tnm-move" type="number" min="5" max="120" value="' + Math.round(settings.moveMs / 1000) + '">' +
          '</div>' +
          '<div class="field mt-3">' +
            '<label class="field__label" for="tnm-grace">Délai de reconnexion avant forfait (secondes)</label>' +
            '<input class="input" id="tnm-grace" type="number" min="5" max="120" value="' + Math.round(settings.graceMs / 1000) + '">' +
          '</div>' +
          '<p class="muted small mt-4" id="tnm-preview"></p>' +
          '<p class="muted small mt-2">L\'arbre est tiré au sort au lancement. Un code de tournoi est généré : les joueurs s\'inscrivent avec ce code, puis tu lances le tournoi.</p>' +
          '<button class="btn btn--primary btn--big mt-4" id="btn-create-tnm" type="button">Créer le tournoi</button>' +
        '</section>' +

        '<section class="card">' +
          '<p class="kicker">Rejoindre un tournoi</p>' +
          '<div class="field mt-4">' +
            '<label class="field__label" for="tnm-code">Code du tournoi</label>' +
            '<input class="input input--mono" id="tnm-code" placeholder="tnm-7K3QPX" maxlength="20">' +
          '</div>' +
          '<button class="btn btn--secondary btn--big mt-4" id="btn-join-tnm" type="button">S\'inscrire</button>' +
        '</section>' +
      '</div>';

    updatePreview();

    Array.prototype.forEach.call(container.querySelectorAll('input[name="tnm-size"]'), function (input) {
      input.addEventListener('change', function () {
        selectedSize = Number(input.value);
        Array.prototype.forEach.call(container.querySelectorAll('.radio-card'), function (card) {
          card.classList.remove('is-selected');
        });
        input.closest('.radio-card').classList.add('is-selected');
        updatePreview();
      });
    });

    container.querySelector('#btn-create-tnm').addEventListener('click', function () {
      var profile = getProfile();
      var result = createTournament(profile, selectedSize);
      if (!result.ok) {
        errorEl.textContent = result.reason;
        return;
      }
      errorEl.textContent = '';
      drawActive();
    });

    container.querySelector('#btn-join-tnm').addEventListener('click', function () {
      var code = container.querySelector('#tnm-code').value.trim().toLowerCase();
      var result = joinTournament(code, getProfile());
      if (!result.ok) {
        errorEl.textContent = result.reason;
        return;
      }
      errorEl.textContent = '';
      drawActive();
    });
  }

  function updatePreview() {
    var el = container.querySelector('#tnm-preview');
    if (!el) return;
    var info = SIZE_INFO[selectedSize];
    var rounds = ROUND_NAMES[selectedSize].length;
    el.textContent = info.label + ' : ' + rounds + ' tours, ' + (selectedSize - 1) + ' matchs';
  }

  function drawActive() {
    var session = getSession();
    var ctrl = session.tournament;
    if (!ctrl) {
      drawForm();
      return;
    }
    var st = ctrl.state();
    var isHost = st.role === 'HOST';
    var names = ROUND_NAMES[st.size] || ROUND_NAMES[4];

    var html =
      '<section class="card">' +
        '<p class="kicker">Tournoi en cours</p>' +
        '<div class="room-code-row mt-2">' +
          '<span class="pill-code">' + escapeHtml(st.code) + '</span>' +
          (isHost ? '<button class="btn btn--secondary" id="btn-copy-tnm" type="button">' + escapeHtml(t('room.copyLink')) + '</button>' : '') +
        '</div>' +
        '<p class="muted small mt-3">Statut : ' + escapeHtml(st.status) +
          ' · ' + st.participants.length + ' / ' + st.size + ' inscrits</p>' +
        '<div class="mt-4">' + renderParticipants(st) + '</div>' +
        '<div class="game-actions mt-4">' +
          (isHost && st.status === 'OPEN'
            ? '<button class="btn btn--primary" id="btn-start-tnm" type="button"' + (st.participants.length === st.size ? '' : ' disabled') + '>Lancer le tournoi</button>'
            : '') +
          '<button class="btn btn--secondary" id="btn-leave-tnm" type="button">' + escapeHtml(t('room.leave')) + '</button>' +
        '</div>' +
      '</section>';

    if (st.bracket) {
      html += '<section class="card mt-4"><p class="kicker">Arbre</p><div class="bracket mt-3">';
      for (var r = 0; r < st.bracket.rounds.length; r++) {
        html += '<div class="bracket__round"><p class="bracket__name">' + escapeHtml(names[r] || 'Tour ' + (r + 1)) + '</p>';
        var matches = st.bracket.rounds[r];
        for (var m = 0; m < matches.length; m++) {
          var match = matches[m];
          html += '<div class="bracket__match">' +
            slotHtml(match.a, match.winner && match.a && match.winner.peerId === match.a.peerId) +
            slotHtml(match.b, match.winner && match.b && match.winner.peerId === match.b.peerId) +
            '</div>';
        }
        html += '</div>';
      }
      html += '</div>';
      if (st.status === 'FINISHED' && st.bracket.champion) {
        html += '<p class="banner banner--ok mt-4">Champion : ' + escapeHtml(st.bracket.champion.pseudo) + '</p>';
      }
      if (st.litige && st.litige.length) {
        html += '<p class="banner banner--warn mt-4">Litige sur ' + st.litige.length + ' match(s) : journal invalide.</p>';
      }
      html += '</section>';
    }

    body.innerHTML = html;

    if (isHost && st.status === 'OPEN') {
      container.querySelector('#btn-start-tnm').addEventListener('click', function () {
        var res = ctrl.start();
        if (!res.ok) {
          errorEl.textContent = res.reason;
          return;
        }
        errorEl.textContent = '';
        drawActive();
      });
    }
    container.querySelector('#btn-leave-tnm').addEventListener('click', function () {
      closeSession();
      location.hash = '#/';
    });
    if (isHost) {
      var copy = container.querySelector('#btn-copy-tnm');
      if (copy) {
        copy.addEventListener('click', function () {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(st.code);
            copy.textContent = t('common.copied');
          }
        });
      }
    }
  }

  function slotHtml(player, isWinner) {
    if (!player) return '<div class="bracket__slot bracket__slot--empty">—</div>';
    return '<div class="bracket__slot' + (isWinner ? ' is-winner' : '') + '">' +
      '<span class="mono small">' + escapeHtml(player.pseudo) + '</span>' +
      '<span class="muted small">' + player.score + '</span>' +
      '</div>';
  }

  function renderParticipants(st) {
    var html = '<div class="player-row-list">';
    for (var i = 0; i < st.participants.length; i++) {
      var p = st.participants[i];
      html += '<div class="player-row">' +
        '<span class="avatar avatar--sm">' + escapeHtml(String(p.pseudo || '?').slice(0, 2)) + '</span>' +
        '<div class="player-row__name"><b>' + escapeHtml(p.pseudo) + '</b> <span class="muted">' + p.score + '</span></div>' +
        '<span class="badge">' + (p.connected ? 'Inscrit' : 'Absent') + '</span>' +
        '</div>';
    }
    for (var j = st.participants.length; j < st.size; j++) {
      html += '<div class="player-row"><span class="avatar avatar--sm">?</span>' +
        '<div class="player-row__name muted">En attente…</div>' +
        '<span class="badge">Place libre</span></div>';
    }
    html += '</div>';
    return html;
  }

  function onTournamentEvent() {
    if (getSession().tournament) drawActive();
    else drawForm();
  }
  on('session:tournament', onTournamentEvent);
  on('session:tournamentRefused', function (e) {
    var reason = e && e.detail && e.detail.reason;
    if (!reason) return;
    errorEl.textContent = reason;
    drawForm();
  });

  if (getSession().tournament) drawActive();
  else drawForm();

  return function () {
    off('session:tournament', onTournamentEvent);
  };
}

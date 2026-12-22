import { t } from '../../app/i18n.js';
import { on, off } from '../../app/eventBus.js';
import { escapeHtml } from '../../utils/dom.js';
import { getProfile, getSettings } from '../../storage/local.js';
import {
  createTournament,
  joinTournament,
  getSession,
  closeSession,
  openTournamentMatchRoom,
  joinTournamentMatchRoom
} from '../../app/session.js';
import { toast } from '../notify.js';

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
  var showBracketOnly = false;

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
      var result = createTournament(getProfile(), selectedSize);
      if (!result.ok) {
        errorEl.textContent = result.reason;
        return;
      }
      errorEl.textContent = '';
      showBracketOnly = false;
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
      showBracketOnly = false;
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

  function currentMatchOf(st) {
    if (!st.bracket || !st.peerId) return null;
    for (var r = 0; r < st.bracket.rounds.length; r++) {
      var matches = st.bracket.rounds[r];
      for (var i = 0; i < matches.length; i++) {
        var m = matches[i];
        if (m.winner || m.status !== 'EN_COURS') continue;
        if ((m.a && m.a.peerId === st.peerId) || (m.b && m.b.peerId === st.peerId)) {
          return {
            match: m,
            round: r,
            role: m.a && m.a.peerId === st.peerId ? 'a' : 'b',
            opponent: m.a && m.a.peerId === st.peerId ? m.b : m.a
          };
        }
      }
    }
    return null;
  }

  function renderCurrentMatch(st, isHost) {
    if (isHost || st.status === 'OPEN' || st.status === 'FINISHED') return '';
    var cur = currentMatchOf(st);
    if (!cur) {
      if (st.bracket) {
        return '<section class="card mt-4"><p class="kicker">Mon match</p>' +
          '<p class="muted mt-2">Aucun match à jouer pour le moment. Attends la suite du tournoi.</p></section>';
      }
      return '';
    }
    var roomCode = st.rooms && st.rooms[cur.match.id];
    var html = '<section class="card mt-4" id="current-match">' +
      '<p class="kicker">Mon match</p>' +
      '<p class="mt-2"><b>' + escapeHtml(cur.match.id) + '</b> · ' +
        escapeHtml(cur.match.a ? cur.match.a.pseudo : '?') + ' vs ' +
        escapeHtml(cur.match.b ? cur.match.b.pseudo : '?') + '</p>' +
      '<p class="muted small mt-2">Tu joues contre ' +
        escapeHtml(cur.opponent ? cur.opponent.pseudo : '—') +
        (cur.role === 'a' ? ' — tu ouvres le salon du match.' : ' — tu rejoins le salon de ton adversaire.') + '</p>';

    if (cur.role === 'a') {
      html += '<div class="game-actions mt-4">' +
        '<button class="btn btn--primary" id="btn-open-match-room" type="button">Ouvrir le salon du match</button>' +
        '</div>';
    } else if (roomCode) {
      html += '<p class="mt-3">Salon du match : <span class="mono">' + escapeHtml(roomCode) + '</span></p>' +
        '<div class="game-actions mt-4">' +
        '<button class="btn btn--primary" id="btn-join-match-room" type="button">Rejoindre le salon du match</button>' +
        '</div>';
    } else {
      html += '<p class="muted small mt-3">En attente du salon créé par ' +
        escapeHtml(cur.opponent ? cur.opponent.pseudo : 'ton adversaire') + '…</p>';
    }
    html += '</section>';
    return html;
  }

  function renderPodium(st) {
    if (st.status !== 'FINISHED' || !st.bracket) return '';
    var finalRound = st.bracket.rounds[st.bracket.rounds.length - 1];
    var finalMatch = finalRound && finalRound[0];
    var champion = st.bracket.champion;
    var runner = null;
    if (finalMatch && finalMatch.winner && finalMatch.a && finalMatch.b) {
      runner = finalMatch.winner.peerId === finalMatch.a.peerId ? finalMatch.b : finalMatch.a;
    }
    var semis = [];
    if (st.bracket.rounds.length >= 2) {
      var prev = st.bracket.rounds[st.bracket.rounds.length - 2];
      for (var i = 0; i < prev.length; i++) {
        var pm = prev[i];
        if (!pm.winner || !pm.a || !pm.b) continue;
        var loser = pm.winner.peerId === pm.a.peerId ? pm.b : pm.a;
        if (loser) semis.push(loser);
      }
    }
    if (!champion) return '';
    return '<section class="card mt-4" id="tournament-podium">' +
      '<p class="kicker">Podium</p>' +
      '<h2 class="card__title mt-2">' + escapeHtml(champion.pseudo) + '</h2>' +
      '<p class="muted">Champion du tournoi</p>' +
      '<div class="podium mt-4">' +
        '<div class="podium__step"><span class="muted small">2ᵉ</span><b>' +
          escapeHtml(runner ? runner.pseudo : '—') + '</b></div>' +
        '<div class="podium__step podium__step--first"><span class="muted small">1ᵉʳ</span><b>' +
          escapeHtml(champion.pseudo) + '</b></div>' +
        '<div class="podium__step"><span class="muted small">3ᵉ ex æquo</span><b>' +
          escapeHtml(semis.map(function (p) { return p.pseudo; }).join(' · ') || '—') + '</b></div>' +
      '</div>' +
      '<div class="game-actions mt-4">' +
        '<button class="btn btn--secondary" id="btn-view-bracket" type="button">Voir l\'arbre final</button>' +
        '<a class="btn btn--primary" href="#/">Retour à l\'accueil</a>' +
      '</div>' +
      '</section>';
  }

  function drawActive() {
    showBracketOnly = false;
    var session = getSession();
    var ctrl = session.tournament;
    if (!ctrl) {
      drawForm();
      return;
    }
    var st = ctrl.state();
    var isHost = st.role === 'HOST';
    var names = ROUND_NAMES[st.size] || ROUND_NAMES[4];
    var missing = Math.max(0, st.size - st.participants.length);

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
            ? '<button class="btn btn--primary" id="btn-start-tnm" type="button"' + (missing === 0 ? '' : ' disabled') + '>Lancer le tournoi' +
              (missing ? ' (' + missing + ' place' + (missing > 1 ? 's' : '') + ' libre' + (missing > 1 ? 's' : '') + ')' : '') + '</button>'
            : '') +
          (isHost && st.status === 'OPEN'
            ? '<button class="btn btn--secondary" id="btn-cancel-tnm" type="button">Annuler le tournoi</button>'
            : '') +
          (st.status === 'FINISHED' ? '' : '<button class="btn btn--secondary" id="btn-leave-tnm" type="button">' + escapeHtml(t('room.leave')) + '</button>') +
        '</div>' +
      '</section>' +
      renderCurrentMatch(st, isHost) +
      renderPodium(st);

    if (st.bracket) {
      html += '<section class="card mt-4" id="tournament-bracket"><p class="kicker">Arbre</p><div class="bracket mt-3">';
      for (var r = 0; r < st.bracket.rounds.length; r++) {
        html += '<div class="bracket__round"><p class="bracket__name">' + escapeHtml(names[r] || 'Tour ' + (r + 1)) + '</p>';
        var matches = st.bracket.rounds[r];
        for (var m = 0; m < matches.length; m++) {
          var match = matches[m];
          var inProgress = !match.winner && match.a && match.b && match.status === 'EN_COURS';
          var litige = st.litige && st.litige.indexOf(match.id) !== -1;
          html += '<div class="bracket__match' + (inProgress ? ' is-live' : '') + (litige ? ' is-dispute' : '') + '">' +
            '<p class="bracket__id mono small">' + escapeHtml(match.id) + '</p>' +
            slotHtml(match.a, match.winner && match.a && match.winner.peerId === match.a.peerId) +
            slotHtml(match.b, match.winner && match.b && match.winner.peerId === match.b.peerId);
          if (litige && isHost && !match.winner && match.a && match.b) {
            html += '<div class="bracket__dispute">' +
              '<button class="link-btn" data-litige="replay" data-match="' + escapeHtml(match.id) + '" type="button">Rejouer le journal</button>' +
              '<button class="link-btn" data-litige="a" data-match="' + escapeHtml(match.id) + '" type="button">Désigner ' + escapeHtml(match.a.pseudo) + '</button>' +
              '<button class="link-btn" data-litige="b" data-match="' + escapeHtml(match.id) + '" type="button">Désigner ' + escapeHtml(match.b.pseudo) + '</button>' +
              '</div>';
          }
          html += '</div>';
        }
        html += '</div>';
      }
      html += '</div>';
      if (st.litige && st.litige.length) {
        html += '<p class="banner banner--warn mt-4">Litige sur ' + st.litige.length +
          ' match(s) : journal invalide ou résultat contesté.</p>';
      }
      html += '</section>';
    }

    body.innerHTML = html;
    bindActive(st, ctrl, isHost);
  }

  function bindActive(st, ctrl, isHost) {
    if (isHost && st.status === 'OPEN') {
      var startBtn = container.querySelector('#btn-start-tnm');
      if (startBtn) {
        startBtn.addEventListener('click', function () {
          var res = ctrl.start();
          if (!res.ok) {
            errorEl.textContent = res.reason;
            return;
          }
          errorEl.textContent = '';
          drawActive();
        });
      }
      var cancelBtn = container.querySelector('#btn-cancel-tnm');
      if (cancelBtn) {
        cancelBtn.addEventListener('click', function () {
          closeSession();
          location.hash = '#/';
        });
      }
    }
    var leaveBtn = container.querySelector('#btn-leave-tnm');
    if (leaveBtn) {
      leaveBtn.addEventListener('click', function () {
        closeSession();
        location.hash = '#/';
      });
    }
    var copy = container.querySelector('#btn-copy-tnm');
    if (copy) {
      copy.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(st.code);
          copy.textContent = t('common.copied');
        }
      });
    }
    var openBtn = container.querySelector('#btn-open-match-room');
    if (openBtn) {
      openBtn.addEventListener('click', function () {
        var cur = currentMatchOf(st);
        if (!cur) return;
        var res = openTournamentMatchRoom(getProfile(), cur.match.id);
        if (!res.ok) {
          errorEl.textContent = res.reason;
          return;
        }
        location.hash = '#/room/' + encodeURIComponent(res.code);
      });
    }
    var joinBtn = container.querySelector('#btn-join-match-room');
    if (joinBtn) {
      joinBtn.addEventListener('click', function () {
        var cur = currentMatchOf(st);
        if (!cur) return;
        var code = st.rooms && st.rooms[cur.match.id];
        var role = cur.role === 'a' ? 'HOST' : 'GUEST';
        var res = joinTournamentMatchRoom(getProfile(), cur.match.id, code, role);
        if (!res.ok) {
          errorEl.textContent = res.reason;
          return;
        }
        location.hash = '#/room/' + encodeURIComponent(res.code);
      });
    }
    var bracketBtn = container.querySelector('#btn-view-bracket');
    if (bracketBtn) {
      bracketBtn.addEventListener('click', function () {
        var el = container.querySelector('#tournament-bracket');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    var litigeBtns = container.querySelectorAll('[data-litige]');
    for (var i = 0; i < litigeBtns.length; i++) {
      litigeBtns[i].addEventListener('click', function (ev) {
        var btn = ev.currentTarget;
        var action = btn.getAttribute('data-litige');
        var matchId = btn.getAttribute('data-match');
        var res;
        if (action === 'replay') res = ctrl.reopenMatch(matchId);
        else res = ctrl.arbitrate(matchId, action);
        if (!res.ok) {
          errorEl.textContent = res.reason;
          toast('Arbitrage impossible : ' + res.reason, 'danger');
          return;
        }
        toast(action === 'replay' ? 'Match rouvert : nouveaux salons à ouvrir' : 'Vainqueur désigné', 'ok');
        drawActive();
      });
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

  function onAssign() {
    if (getSession().tournament) drawActive();
  }

  function onMatchStart(e) {
    var d = (e && e.detail) || {};
    var s = getSession();
    if (!s.tournament || !d.roomCode || !d.matchId) return;
    var cur = currentMatchOf(s.tournament.state());
    if (!cur || cur.match.id !== d.matchId || cur.role !== 'b') return;
    var res = joinTournamentMatchRoom(getProfile(), d.matchId, d.roomCode, 'GUEST');
    if (res.ok) {
      toast('Salon du match reçu — connexion en cours', 'ok');
      location.hash = '#/room/' + encodeURIComponent(res.code);
    } else {
      errorEl.textContent = res.reason;
      drawActive();
    }
  }

  function onRefused(e) {
    var reason = e && e.detail && e.detail.reason;
    if (!reason) return;
    errorEl.textContent = reason;
    drawForm();
  }

  function onResult(e) {
    var r = (e && e.detail && e.detail.result) || {};
    if (r.litige) toast('Litige signalé sur ' + r.matchId + ' : ' + (r.reason || 'journal invalide'), 'warn');
    else if (r.winnerPeer) toast('Résultat validé pour ' + r.matchId, 'ok');
    if (getSession().tournament) drawActive();
  }

  on('session:tournament', onTournamentEvent);
  on('session:tournamentAssign', onAssign);
  on('session:tournamentMatchStart', onMatchStart);
  on('session:tournamentResult', onResult);
  on('session:tournamentFinished', onTournamentEvent);
  on('session:tournamentRefused', onRefused);

  if (getSession().tournament) drawActive();
  else drawForm();

  return function () {
    off('session:tournament', onTournamentEvent);
    off('session:tournamentAssign', onAssign);
    off('session:tournamentMatchStart', onMatchStart);
    off('session:tournamentResult', onResult);
    off('session:tournamentFinished', onTournamentEvent);
    off('session:tournamentRefused', onRefused);
  };
}

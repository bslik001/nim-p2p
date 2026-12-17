import { t } from '../../app/i18n.js';
import { getProfile } from '../../storage/local.js';
import { escapeHtml } from '../../utils/dom.js';

export function renderLobby(container) {
  var profile = getProfile();
  container.innerHTML =
    '<div class="lobby">' +
      '<section class="card lobby__main">' +
        '<h1 class="page-title">' + escapeHtml(t('lobby.title')) + '</h1>' +
        '<p class="page-sub mt-3">' + escapeHtml(t('lobby.subtitle')) + '</p>' +

        '<a class="btn btn--primary btn--big mt-6" href="#/room/new" id="btn-create-room">' +
          escapeHtml(t('lobby.create')) +
        '</a>' +

        '<form class="row mt-4" id="join-form" autocomplete="off">' +
          '<label class="sr-only" for="join-code">' + escapeHtml(t('lobby.join')) + '</label>' +
          '<input class="input input--mono" id="join-code" name="code" placeholder="' + escapeHtml(t('lobby.code.ph')) + '" maxlength="20">' +
          '<button class="btn btn--secondary" type="submit">' + escapeHtml(t('lobby.join')) + '</button>' +
        '</form>' +
        '<p class="field__error" id="join-error" aria-live="polite"></p>' +

        '<div class="grid-2 mt-4">' +
          '<a class="mini-card" href="#/arcade">' +
            '<span class="mini-card__title">' + escapeHtml(t('nav.arcade')) + '</span>' +
            '<span class="mini-card__desc">Affronte des joueurs mieux classés et avance sur la carte.</span>' +
          '</a>' +
          '<a class="mini-card" href="#/tournament">' +
            '<span class="mini-card__title">Tournoi</span>' +
            '<span class="mini-card__desc">Crée ou rejoins un tournoi de 4, 8 ou 16 joueurs.</span>' +
          '</a>' +
        '</div>' +
      '</section>' +

      '<aside class="lobby__side">' +
        '<div class="card profile-card">' +
          '<span class="avatar avatar--lg" id="lobby-avatar">' + escapeHtml(profile.avatar || 'A') + '</span>' +
          '<div>' +
            '<p class="profile-card__name" id="lobby-pseudo">' + escapeHtml(profile.pseudo) + '</p>' +
            '<p class="muted" id="lobby-score">Score ' + escapeHtml(profile.score) + ' · 0 partie</p>' +
          '</div>' +
        '</div>' +

        '<div class="card">' +
          '<h2 class="card__title">Parties récentes</h2>' +
          '<p class="muted small mt-3" id="lobby-recent">Aucune partie pour le moment.</p>' +
          '<a class="link-accent mt-4" href="#/dashboard">Voir le tableau de bord</a>' +
        '</div>' +
      '</aside>' +
    '</div>';

  var form = container.querySelector('#join-form');
  var input = container.querySelector('#join-code');
  var error = container.querySelector('#join-error');

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var code = input.value.trim();
    if (!code) {
      error.textContent = 'Entre un code de salon (ex. nim-7K3QPX).';
      input.focus();
      return;
    }
    error.textContent = '';
    // normalise : accepte "nim-XXXXXX" ou juste le code
    if (code.indexOf('nim-') !== 0) {
      code = 'nim-' + code.toUpperCase();
    }
    location.hash = '#/join/' + encodeURIComponent(code);
  });
}

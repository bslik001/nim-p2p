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
            '<span class="mini-card__desc">' + escapeHtml(t('lobby.arcade.desc')) + '</span>' +
          '</a>' +
          '<a class="mini-card" href="#/tournament">' +
            '<span class="mini-card__title">' + escapeHtml(t('lobby.tournament.title')) + '</span>' +
            '<span class="mini-card__desc">' + escapeHtml(t('lobby.tournament.desc')) + '</span>' +
          '</a>' +
        '</div>' +
      '</section>' +

      '<aside class="lobby__side">' +
        '<div class="card profile-card">' +
          '<span class="avatar avatar--lg" id="lobby-avatar">' + escapeHtml(profile.avatar || 'A') + '</span>' +
          '<div>' +
            '<p class="profile-card__name" id="lobby-pseudo">' + escapeHtml(profile.pseudo) + '</p>' +
            '<p class="muted" id="lobby-score">' + escapeHtml(t('lobby.scoreLine', { score: profile.score })) + '</p>' +
          '</div>' +
        '</div>' +

        '<div class="card">' +
          '<h2 class="card__title">' + escapeHtml(t('lobby.recent')) + '</h2>' +
          '<p class="muted small mt-3" id="lobby-recent">' + escapeHtml(t('lobby.empty')) + '</p>' +
          '<a class="link-accent mt-4" href="#/dashboard">' + escapeHtml(t('lobby.dashboard')) + '</a>' +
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
      error.textContent = t('lobby.codeError');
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

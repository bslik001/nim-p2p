import { t } from '../../app/i18n.js';
import { getProfile } from '../../storage/local.js';
import { escapeHtml } from '../../utils/dom.js';

export function renderJoin(container, params, ctx) {
  var code = params && params.code ? params.code : '';
  var profile = getProfile();

  container.innerHTML =
    '<div class="join">' +
      '<h1 class="page-title">Accès au salon</h1>' +
      '<div class="card join__card">' +
        '<p class="kicker">Invitation</p>' +
        '<p class="join__code mono">' + escapeHtml(code) + '</p>' +
        '<p class="muted">Tu vas rejoindre cette partie en tant qu\'adversaire.</p>' +
        '<div class="field mt-4">' +
          '<label class="field__label" for="join-pseudo">Ton pseudo</label>' +
          '<input class="input" id="join-pseudo" maxlength="20" value="' + escapeHtml(profile.pseudo) + '" placeholder="Ton pseudo">' +
        '</div>' +
        '<div class="stack mt-6">' +
          '<button class="btn btn--primary btn--big" id="btn-join" type="button">Rejoindre le salon</button>' +
          '<a class="btn btn--secondary" href="#/">' + escapeHtml(t('common.back')) + '</a>' +
          '<p class="field__error" id="join-error" aria-live="polite"></p>' +
        '</div>' +
      '</div>' +
    '</div>';

  container.querySelector('#btn-join').addEventListener('click', function () {
    var pseudo = container.querySelector('#join-pseudo').value.trim().slice(0, 20);
    if (!pseudo) {
      container.querySelector('#join-error').textContent = 'Entre un pseudo.';
      return;
    }
    var result = ctx.join(code, {
      peerId: profile.peerId || '',
      pseudo: pseudo,
      avatar: pseudo.slice(0, 2).toUpperCase(),
      score: profile.score
    });
    if (!result.ok) {
      container.querySelector('#join-error').textContent = result.reason;
      return;
    }
    location.hash = '#/room/' + encodeURIComponent(code);
  });
}

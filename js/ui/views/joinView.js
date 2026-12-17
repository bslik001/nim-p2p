import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';

export function renderJoin(container, params) {
  var code = params && params.code ? params.code : '';

  container.innerHTML =
    '<div class="join">' +
      '<h1 class="page-title">Accès au salon</h1>' +
      '<div class="card join__card">' +
        '<p class="kicker">Invitation</p>' +
        '<p class="join__code mono">' + escapeHtml(code) + '</p>' +
        '<p class="muted">Tu vas rejoindre cette partie en tant qu\'adversaire.</p>' +
        '<div class="row mt-4">' +
          '<label class="field__label" for="join-pseudo">Ton pseudo</label>' +
          '<input class="input" id="join-pseudo" maxlength="20" placeholder="Ton pseudo">' +
        '</div>' +
        '<div class="stack mt-6">' +
          '<button class="btn btn--primary btn--big" id="btn-join" type="button">Rejoindre le salon</button>' +
          '<a class="btn btn--secondary" href="#/">' + escapeHtml(t('common.back')) + '</a>' +
        '</div>' +
      '</div>' +
    '</div>';
}

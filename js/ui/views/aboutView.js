import { t } from '../../app/i18n.js';
import { CONFIG } from '../../app/config.js';
import { escapeHtml } from '../../utils/dom.js';

function sectionCard(kickerKey, titleKey, bodyKey) {
  return '<section class="card">' +
    '<p class="kicker">' + escapeHtml(t(kickerKey)) + '</p>' +
    '<h2 class="card__title">' + escapeHtml(t(titleKey)) + '</h2>' +
    '<p class="muted mt-3">' + escapeHtml(t(bodyKey)) + '</p>' +
    '</section>';
}

export function renderAbout(container) {
  container.innerHTML =
    '<div class="about">' +
      '<p class="kicker">' + escapeHtml(t('about.kicker')) + '</p>' +
      '<h1 class="page-title">' + escapeHtml(t('about.title')) + '</h1>' +
      '<p class="muted mt-2">' + escapeHtml(t('about.intro')) + '</p>' +

      '<div class="grid-2 mt-6">' +
        sectionCard('about.rules.kicker', 'about.rules.title', 'about.rules.body') +
        sectionCard('about.joker.kicker', 'about.joker.title', 'about.joker.body') +
        sectionCard('about.p2p.kicker', 'about.p2p.title', 'about.p2p.body') +
        sectionCard('about.privacy.kicker', 'about.privacy.title', 'about.privacy.body') +
        sectionCard('about.ip.kicker', 'about.ip.title', 'about.ip.body') +
        sectionCard('about.stack.kicker', 'about.stack.title', 'about.stack.body') +
      '</div>' +

      '<p class="muted small mt-4">' +
        escapeHtml(t('about.team', { version: CONFIG.APP_VERSION })) +
      '</p>' +

      '<div class="game-actions mt-6">' +
        '<a class="btn btn--primary" href="#/">' + escapeHtml(t('about.back')) + '</a>' +
        '<a class="btn btn--secondary" href="#/settings">' + escapeHtml(t('about.settings')) + '</a>' +
      '</div>' +
    '</div>';
}

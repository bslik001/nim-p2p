import { t } from '../../app/i18n.js';
import { escapeHtml } from '../../utils/dom.js';
import { getProfile, saveProfile, getSettings, saveSettings, KEYS, remove } from '../../storage/local.js';
import { exportBackup, importBackup, validateBackup } from '../../storage/profileRepo.js';
import { download, readTextFile } from '../../utils/files.js';

export function renderSettings(container) {
  var profile = getProfile();
  var settings = getSettings();

  container.innerHTML =
    '<div class="settings">' +
      '<h1 class="page-title">' + escapeHtml(t('settings.title')) + '</h1>' +

      '<section class="card mt-6">' +
        '<p class="kicker">' + escapeHtml(t('settings.general')) + '</p>' +
        '<div class="field mt-4">' +
          '<label class="field__label" for="set-pseudo">' + escapeHtml(t('settings.pseudo')) + ' (20 caractères maximum)</label>' +
          '<input class="input" id="set-pseudo" maxlength="20" value="' + escapeHtml(profile.pseudo) + '">' +
        '</div>' +
        '<div class="field mt-3">' +
          '<label class="field__label" for="set-avatar">Avatar</label>' +
          '<input class="input" id="set-avatar" maxlength="2" value="' + escapeHtml(profile.avatar) + '">' +
        '</div>' +
        '<p class="muted small mt-3">Mon identité réseau : <span class="mono">' + escapeHtml(profile.peerId || '—') + '</span></p>' +
        '<p class="muted small mt-2">Ton adresse IP est visible de tes adversaires pendant une partie (connexion directe).</p>' +
      '</section>' +

      '<section class="card mt-4">' +
        '<p class="kicker">Affichage</p>' +
        '<div class="grid-2 mt-4">' +
          '<div class="field"><label class="field__label" for="set-theme">' + escapeHtml(t('settings.theme')) + '</label>' +
            '<select class="input" id="set-theme">' +
              '<option value="dark"' + (settings.theme === 'dark' ? ' selected' : '') + '>' + escapeHtml(t('settings.theme.dark')) + '</option>' +
              '<option value="light"' + (settings.theme === 'light' ? ' selected' : '') + '>' + escapeHtml(t('settings.theme.light')) + '</option>' +
            '</select></div>' +
          '<div class="field"><label class="field__label" for="set-stick">Style des bâtonnets</label>' +
            '<select class="input" id="set-stick">' +
              '<option value="classic"' + (settings.stickStyle === 'classic' ? ' selected' : '') + '>Bois</option>' +
              '<option value="match"' + (settings.stickStyle === 'match' ? ' selected' : '') + '>Allumette</option>' +
            '</select></div>' +
        '</div>' +
        '<div class="row mt-4">' +
          checkbox('set-sound', 'Sons', settings.sound) +
          checkbox('set-motion', 'Réduire les animations', settings.reducedMotion) +
        '</div>' +
      '</section>' +

      '<section class="card mt-4">' +
        '<p class="kicker">Valeurs par défaut en tant qu\'hôte</p>' +
        '<div class="grid-2 mt-4">' +
          '<div class="field"><label class="field__label" for="set-move">Durée d\'un coup (s)</label>' +
            '<input class="input" id="set-move" type="number" min="5" max="120" value="' + Math.round(settings.moveMs / 1000) + '"></div>' +
          '<div class="field"><label class="field__label" for="set-grace">Délai de reconnexion (s)</label>' +
            '<input class="input" id="set-grace" type="number" min="5" max="120" value="' + Math.round(settings.graceMs / 1000) + '"></div>' +
        '</div>' +
      '</section>' +

      '<section class="card mt-4">' +
        '<p class="kicker">' + escapeHtml(t('settings.backup')) + '</p>' +
        '<div class="game-actions mt-4">' +
          '<button class="btn btn--secondary" id="btn-export" type="button">' + escapeHtml(t('settings.export')) + '</button>' +
          '<label class="btn btn--secondary" for="btn-import">' + escapeHtml(t('settings.import')) + '</label>' +
          '<input type="file" id="btn-import" accept=".json,application/json" hidden>' +
          '<button class="btn btn--danger" id="btn-reset" type="button">Réinitialiser</button>' +
        '</div>' +
        '<p class="field__error" id="settings-feedback" aria-live="polite"></p>' +
      '</section>' +

      '<div class="game-actions mt-6">' +
        '<button class="btn btn--primary" id="btn-save" type="button">Enregistrer</button>' +
      '</div>' +
      '<p class="field__error" id="settings-error" aria-live="polite"></p>' +
    '</div>';

  function checkbox(id, label, checked) {
    return '<label class="check-row"><input type="checkbox" id="' + id + '"' + (checked ? ' checked' : '') + '>' +
      '<span>' + escapeHtml(label) + '</span></label>';
  }

  var feedback = container.querySelector('#settings-feedback');
  var errorEl = container.querySelector('#settings-error');

  container.querySelector('#btn-save').addEventListener('click', function () {
    var pseudo = container.querySelector('#set-pseudo').value.trim().slice(0, 20);
    if (!pseudo) {
      errorEl.textContent = 'Entre un pseudo.';
      return;
    }
    var avatar = container.querySelector('#set-avatar').value.trim().slice(0, 2).toUpperCase() || pseudo.slice(0, 2).toUpperCase();
    saveProfile({
      peerId: profile.peerId,
      pseudo: pseudo,
      avatar: avatar,
      score: profile.score,
      createdAt: profile.createdAt,
      dataVersion: profile.dataVersion
    });
    saveSettings({
      theme: container.querySelector('#set-theme').value,
      lang: settings.lang,
      sound: container.querySelector('#set-sound').checked,
      reducedMotion: container.querySelector('#set-motion').checked,
      stickStyle: container.querySelector('#set-stick').value,
      moveMs: Number(container.querySelector('#set-move').value) * 1000,
      graceMs: Number(container.querySelector('#set-grace').value) * 1000
    });
    document.documentElement.setAttribute('data-theme', container.querySelector('#set-theme').value);
    var headerPeer = document.getElementById('header-peer-id');
    if (headerPeer) headerPeer.textContent = profile.peerId;
    var headerAvatar = document.getElementById('header-avatar');
    if (headerAvatar) headerAvatar.textContent = avatar.slice(0, 1).toUpperCase();
    errorEl.textContent = '';
    feedback.textContent = 'Enregistré.';
  });

  container.querySelector('#btn-export').addEventListener('click', function () {
    exportBackup().then(function (data) {
      download('nim-sauvegarde.json', JSON.stringify(data, null, 2));
      feedback.textContent = 'Sauvegarde téléchargée.';
    }).catch(function (err) {
      feedback.textContent = String(err);
    });
  });

  container.querySelector('#btn-import').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    readTextFile(file).then(function (text) {
      var parsed;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        feedback.textContent = 'Fichier illisible.';
        return;
      }
      var check = validateBackup(parsed);
      if (!check.ok) {
        feedback.textContent = 'Sauvegarde invalide : ' + check.reason;
        return;
      }
      return importBackup(parsed).then(function (res) {
        feedback.textContent = 'Restauré : ' + res.scores + ' variation(s), ' + res.peers + ' paire(s).';
        var p = getProfile();
        container.querySelector('#set-pseudo').value = p.pseudo;
        container.querySelector('#set-avatar').value = p.avatar;
      });
    }).catch(function () {
      feedback.textContent = 'Lecture impossible.';
    });
  });

  container.querySelector('#btn-reset').addEventListener('click', function () {
    remove(KEYS.profile);
    remove(KEYS.settings);
    remove(KEYS.arcade);
    remove(KEYS.session);
    feedback.textContent = 'Données locales effacées. Recharge la page.';
  });
}

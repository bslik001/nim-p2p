import { t } from '../../app/i18n.js';
import { applyPreferences } from '../../app/preferences.js';
import { escapeHtml } from '../../utils/dom.js';
import { getProfile, saveProfile, getSettings, saveSettings, KEYS, remove } from '../../storage/local.js';
import { exportBackup, importBackup, validateBackup } from '../../storage/profileRepo.js';
import { download, readTextFile } from '../../utils/files.js';
import { toast, confirmDialog } from '../notify.js';

var AVATARS = ['A', 'B', 'C', 'D', 'E'];

export function renderSettings(container) {
  var profile = getProfile();
  var settings = getSettings();
  var avatarValue = AVATARS.indexOf(String(profile.avatar || '').slice(0, 1)) !== -1
    ? String(profile.avatar).slice(0, 1) : 'A';

  container.innerHTML =
    '<div class="settings">' +
      '<h1 class="page-title">' + escapeHtml(t('settings.title')) + '</h1>' +

      '<section class="card mt-6">' +
        '<p class="kicker">' + escapeHtml(t('settings.general')) + '</p>' +
        '<div class="grid-2 mt-4">' +
          '<div class="field">' +
            '<label class="field__label" for="set-pseudo">' + escapeHtml(t('settings.pseudo')) + ' (20 caractères maximum)</label>' +
            '<input class="input" id="set-pseudo" maxlength="20" value="' + escapeHtml(profile.pseudo) + '">' +
          '</div>' +
          '<div class="field">' +
            '<label class="field__label" for="set-avatar">Avatar</label>' +
            '<select class="input" id="set-avatar">' +
              AVATARS.map(function (a) {
                return '<option value="' + a + '"' + (a === avatarValue ? ' selected' : '') + '>' + a + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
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
          '<div class="field"><label class="field__label" for="set-lang">Langue</label>' +
            '<select class="input" id="set-lang">' +
              '<option value="fr"' + (settings.lang === 'fr' ? ' selected' : '') + '>Français</option>' +
              '<option value="en"' + (settings.lang === 'en' ? ' selected' : '') + '>English</option>' +
            '</select></div>' +
          '<div class="field"><label class="field__label" for="set-stick">Style des bâtonnets</label>' +
            '<select class="input" id="set-stick">' +
              '<option value="classic"' + (settings.stickStyle === 'classic' ? ' selected' : '') + '>Bois</option>' +
              '<option value="match"' + (settings.stickStyle === 'match' ? ' selected' : '') + '>Allumette</option>' +
              '<option value="contrast"' + (settings.stickStyle === 'contrast' ? ' selected' : '') + '>Contraste élevé</option>' +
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

  function currentSettings() {
    return {
      theme: container.querySelector('#set-theme').value,
      lang: container.querySelector('#set-lang').value,
      sound: container.querySelector('#set-sound').checked,
      reducedMotion: container.querySelector('#set-motion').checked,
      stickStyle: container.querySelector('#set-stick').value,
      moveMs: Math.max(5000, Math.min(120000, Number(container.querySelector('#set-move').value) * 1000 || settings.moveMs)),
      graceMs: Math.max(5000, Math.min(120000, Number(container.querySelector('#set-grace').value) * 1000 || settings.graceMs))
    };
  }

  function saveAll(showToast) {
    var pseudo = container.querySelector('#set-pseudo').value.trim().slice(0, 20);
    if (!pseudo) {
      errorEl.textContent = 'Entre un pseudo.';
      return false;
    }
    var avatar = container.querySelector('#set-avatar').value || 'A';
    var fresh = getProfile();
    saveProfile({
      peerId: fresh.peerId,
      pseudo: pseudo,
      avatar: avatar,
      score: fresh.score,
      createdAt: fresh.createdAt,
      dataVersion: fresh.dataVersion
    });
    var next = currentSettings();
    saveSettings(next);
    applyPreferences(next);
    var headerPeer = document.getElementById('header-peer-id');
    if (headerPeer) headerPeer.textContent = fresh.peerId;
    var headerAvatar = document.getElementById('header-avatar');
    if (headerAvatar) headerAvatar.textContent = avatar.slice(0, 1).toUpperCase();
    errorEl.textContent = '';
    feedback.textContent = 'Enregistré.';
    if (showToast) toast('Paramètres enregistrés', 'ok');
    return true;
  }

  container.querySelector('#btn-save').addEventListener('click', function () {
    saveAll(true);
  });

  var controls = ['#set-theme', '#set-lang', '#set-stick', '#set-sound', '#set-motion', '#set-move', '#set-grace', '#set-avatar'];
  controls.forEach(function (sel) {
    var el = container.querySelector(sel);
    if (el) el.addEventListener('change', function () { saveAll(false); });
  });
  container.querySelector('#set-pseudo').addEventListener('change', function () { saveAll(false); });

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
        var av = AVATARS.indexOf(String(p.avatar || '').slice(0, 1)) !== -1 ? String(p.avatar).slice(0, 1) : 'A';
        container.querySelector('#set-avatar').value = av;
        toast('Sauvegarde importée', 'ok');
      });
    }).catch(function () {
      feedback.textContent = 'Lecture impossible.';
    });
  });

  container.querySelector('#btn-reset').addEventListener('click', function () {
    confirmDialog({
      title: 'Réinitialiser les données locales ?',
      message: 'Le profil, le score, l\'historique, l\'annuaire et les réglages seront effacés.',
      confirmLabel: 'Réinitialiser',
      cancelLabel: t('common.cancel'),
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      remove(KEYS.profile);
      remove(KEYS.settings);
      remove(KEYS.arcade);
      remove(KEYS.session);
      remove(KEYS.tournament);
      feedback.textContent = 'Données locales effacées. Recharge la page.';
      toast('Données locales effacées', 'warn');
    });
  });
}

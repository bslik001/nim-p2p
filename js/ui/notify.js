// Toasts et modales de confirmation (accessibles, sans dépendance).
import { CONFIG } from '../app/config.js';
import { t } from '../app/i18n.js';
import { escapeHtml } from '../utils/dom.js';

export function toast(message, kind, ms) {
  var region = document.getElementById('toast-region');
  if (!region || !message) return null;
  var node = document.createElement('div');
  node.className = 'toast' + (kind ? ' toast--' + kind : '');
  node.setAttribute('role', kind === 'danger' ? 'alert' : 'status');
  node.textContent = String(message);
  region.appendChild(node);
  var delay = Number.isFinite(ms) ? ms : (kind === 'danger' ? CONFIG.TOAST_ERROR_MS : CONFIG.TOAST_MS);
  setTimeout(function () {
    if (node.parentNode) node.parentNode.removeChild(node);
  }, delay);
  return node;
}

export function confirmDialog(options) {
  var o = options || {};
  var root = document.getElementById('modal-root');
  if (!root) {
    return Promise.resolve(typeof window !== 'undefined' && window.confirm ? window.confirm(o.message || '') : false);
  }
  return new Promise(function (resolve) {
    var previous = document.activeElement;
    root.innerHTML =
      '<div class="modal-backdrop" data-modal-backdrop>' +
        '<div class="modal card" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
          '<h2 class="card__title" id="modal-title">' + escapeHtml(o.title || t('common.confirm')) + '</h2>' +
          '<p class="muted mt-3">' + escapeHtml(o.message || '') + '</p>' +
          '<div class="modal__actions mt-6">' +
            '<button class="btn btn--secondary" type="button" id="modal-cancel">' + escapeHtml(o.cancelLabel || t('common.cancel')) + '</button>' +
            '<button class="btn ' + (o.danger ? 'btn--danger' : 'btn--primary') + '" type="button" id="modal-ok">' +
              escapeHtml(o.confirmLabel || t('common.confirm')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    var backdrop = root.querySelector('[data-modal-backdrop]');
    var okBtn = root.querySelector('#modal-ok');
    var cancelBtn = root.querySelector('#modal-cancel');
    var done = false;

    function close(result) {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey);
      root.innerHTML = '';
      if (previous && previous.focus) previous.focus();
      resolve(result);
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(false); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        if (document.activeElement === okBtn) cancelBtn.focus();
        else okBtn.focus();
      }
    }

    okBtn.addEventListener('click', function () { close(true); });
    cancelBtn.addEventListener('click', function () { close(false); });
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) close(false);
    });
    document.addEventListener('keydown', onKey);
    cancelBtn.focus();
  });
}

export function setGlobalBanner(message, kind, action) {
  var region = document.getElementById('global-banner');
  if (!region) return;
  region.innerHTML = '';
  if (!message) return;
  var banner = document.createElement('div');
  banner.className = 'banner banner--' + (kind || 'warn');
  banner.setAttribute('role', 'status');
  var text = document.createElement('span');
  text.textContent = String(message);
  if (action && action.messageKey) text.setAttribute('data-i18n', action.messageKey);
  banner.appendChild(text);
  if (action && action.label) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--small btn--secondary';
    btn.id = action.id || 'banner-action';
    btn.textContent = String(action.label);
    if (action.labelKey) btn.setAttribute('data-i18n', action.labelKey);
    btn.addEventListener('click', function () {
      if (typeof action.onClick === 'function') action.onClick();
    });
    banner.appendChild(btn);
  }
  region.appendChild(banner);
}

import { t } from '../app/i18n.js';
import { CONFIG } from '../app/config.js';
import { envelope } from './protocol.js';

export function createArcadeSignaling(transport, options) {
  var o = options || {};
  var setTimer = o.setTimer || setTimeout;
  var clearTimer = o.clearTimer || clearTimeout;
  var timeoutMs = Number.isFinite(o.timeoutMs) ? o.timeoutMs : CONFIG.ARCADE_TIMEOUT_MS;
  var pending = {};

  var api = {
    challenge: function (peerId, profile) {
      var target = String(peerId || '');
      if (!target || pending[target]) return Promise.resolve({ ok: false, reason: 'UNAVAILABLE' });
      var me = profile || {};
      if (typeof transport.connect === 'function') transport.connect(target);
      return new Promise(function (resolve) {
        var timer = setTimer(function () {
          delete pending[target];
          resolve({ ok: false, reason: 'TIMEOUT' });
        }, timeoutMs);
        pending[target] = { resolve: resolve, timer: timer };
        transport.send(target, envelope('A_CHALLENGE', {
          peerId: me.peerId || '',
          pseudo: me.pseudo || '',
          score: me.score || 0
        }));
      });
    },
    accept: function (from, code, entries) {
      transport.send(from, envelope('A_ACCEPT', { code: code }));
      if (Array.isArray(entries) && entries.length) {
        api.share(from, entries);
      }
    },
    share: function (target, entries) {
      if (!target || !Array.isArray(entries)) return false;
      var list = entries.slice(0, 20).map(function (e) {
        return {
          peerId: String(e.peerId || '').slice(0, 32),
          pseudo: String(e.pseudo || t('common.player')).slice(0, 20),
          score: Number.isFinite(e.score) ? e.score : 1200,
          lastSeen: Number(e.lastSeen) || Date.now()
        };
      }).filter(function (e) { return !!e.peerId; });
      if (!list.length) return false;
      transport.send(target, envelope('DIR_SHARE', { entries: list }));
      return true;
    },
    decline: function (from) {
      transport.send(from, envelope('A_DECLINE', {}));
    },
    close: function () {
      for (var key in pending) {
        if (Object.prototype.hasOwnProperty.call(pending, key)) clearTimer(pending[key].timer);
      }
      pending = {};
    }
  };

  transport.onMessage(function (from, msg) {
    if (!msg) return;
    if (msg.t === 'A_ACCEPT' || msg.t === 'A_DECLINE') {
      var p = pending[from];
      if (!p) return;
      clearTimer(p.timer);
      delete pending[from];
      p.resolve({
        ok: msg.t === 'A_ACCEPT',
        from: from,
        code: (msg.p && msg.p.code) || null
      });
      return;
    }
    if (msg.t === 'DIR_SHARE') {
      var entries = msg.p && Array.isArray(msg.p.entries) ? msg.p.entries : [];
      if (typeof o.onDirectory === 'function' && entries.length) o.onDirectory(entries, from);
      return;
    }
    if (msg.t === 'A_CHALLENGE') {
      if (typeof o.onChallenge !== 'function') {
        api.decline(from);
        return;
      }
      Promise.resolve(o.onChallenge(from, msg.p || {})).then(function (decision) {
        var d = decision || {};
        if (d.accept) api.accept(from, d.code || '', d.entries || []);
        else api.decline(from);
      }).catch(function () {
        api.decline(from);
      });
    }
  });

  return api;
}

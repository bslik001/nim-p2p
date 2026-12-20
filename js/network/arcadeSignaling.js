/**
 * Défi Arcade (archi §13.2) : A_CHALLENGE / A_ACCEPT / A_DECLINE
 * sur le Peer d'identité u-…, avec un délai de CONFIG.ARCADE_TIMEOUT_MS.
 */
import { CONFIG } from '../app/config.js';
import { envelope } from './protocol.js';

export function createArcadeSignaling(transport, options) {
  var o = options || {};
  var setTimer = o.setTimer || setTimeout;
  var clearTimer = o.clearTimer || clearTimeout;
  var timeoutMs = Number.isFinite(o.timeoutMs) ? o.timeoutMs : CONFIG.ARCADE_TIMEOUT_MS;
  var pending = {};

  transport.onMessage(function (from, msg) {
    if (!msg || (msg.t !== 'A_ACCEPT' && msg.t !== 'A_DECLINE')) return;
    var p = pending[from];
    if (!p) return;
    clearTimer(p.timer);
    delete pending[from];
    p.resolve({
      ok: msg.t === 'A_ACCEPT',
      from: from,
      code: (msg.p && msg.p.code) || null
    });
  });

  return {
    challenge: function (peerId, profile) {
      var target = String(peerId || '');
      if (!target || pending[target]) return Promise.resolve({ ok: false, reason: 'UNAVAILABLE' });
      var me = profile || {};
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
    accept: function (from, code) {
      transport.send(from, envelope('A_ACCEPT', { code: code }));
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
}

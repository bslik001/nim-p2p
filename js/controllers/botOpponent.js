/**
 * Adversaire simulé local (A5). Implémente la même interface que le réseau :
 * il écoute les coups de l'hôte sur le bus et répond par un EVENT valide,
 * sans aucun message réel. Délai 1–5 s (jamais < 150 ms).
 */
import { emit, on, off } from '../app/eventBus.js';
import { envelope } from '../network/protocol.js';
import { botMove, botDelay } from '../domain/bot.js';
import { applyMove } from '../domain/rules.js';
import { fingerprint } from '../domain/integrity.js';

export function createBotOpponent(options) {
  var o = options || {};
  var code = o.code;
  var gameId = o.gameId;
  var seed = o.seed || '';
  var botId = o.botId || 'u-BOT';
  var mirror = o.state;
  var setTimer = o.setTimer || setTimeout;
  var delay = o.delay || function () { return botDelay({ rng: o.rng }); };
  var listeners = [];
  var stopped = false;

  function send(type, payload) {
    emit('room:message', {
      from: botId,
      message: envelope(type, payload, code, gameId, 0)
    });
  }

  function onHostEvent(evt) {
    var detail = (evt && evt.detail) || {};
    if (stopped || detail.role !== 'HOST' || !mirror) return;
    var e = detail.event || {};
    if (e.kind !== 'MOVE' || !Number.isInteger(e.idx)) return;

    var applied = applyMove(mirror, 'HOST', { ligne: e.ligne, qte: e.qte }, { nextHash: e.hash });
    if (!applied.ok) return;
    mirror = applied.state;

    send('EVENT_ACK', { idx: e.idx, hash: e.hash, ok: true });
    if (mirror.status !== 'EN_COURS' || mirror.tour !== 'GUEST') return;

    botTurn();
  }

  function botTurn() {
    if (stopped || !mirror || mirror.status !== 'EN_COURS' || mirror.tour !== 'GUEST') return;
    var move = botMove(mirror.lignes, { errorRate: o.errorRate, rng: o.rng });
    if (!move) return;

    var waitMs = Math.max(150, delay());
    setTimer(function () {
      if (stopped || mirror.status !== 'EN_COURS' || mirror.tour !== 'GUEST') return;
      var evt = {
        idx: mirror.idx + 1,
        kind: 'MOVE',
        joueur: 'GUEST',
        ligne: move.ligne,
        qte: move.qte,
        tempsMs: waitMs,
        auto: false,
        hash: null
      };
      fingerprint({
        game: gameId,
        plateauAvant: mirror.lignes.slice(),
        modeAvant: mirror.mode,
        prevHash: mirror.prevHash,
        seed: seed
      }, evt).then(function (hash) {
        if (stopped || mirror.status !== 'EN_COURS' || mirror.tour !== 'GUEST') return;
        evt.hash = hash;
        send('EVENT', evt);
        var next = applyMove(mirror, 'GUEST', { ligne: move.ligne, qte: move.qte }, { nextHash: hash });
        if (next.ok) mirror = next.state;
      });
    }, waitMs);
  }

  on('game:event', onHostEvent);
  listeners.push(['game:event', onHostEvent]);
  if (mirror && mirror.tour === 'GUEST' && mirror.status === 'EN_COURS') botTurn();

  return {
    state: function () { return mirror; },
    stop: function () {
      stopped = true;
      for (var i = 0; i < listeners.length; i++) off(listeners[i][0], listeners[i][1]);
      listeners = [];
    }
  };
}

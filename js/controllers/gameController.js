import { CONFIG } from '../app/config.js';
import { on, off, emit } from '../app/eventBus.js';
import { envelope } from '../network/protocol.js';
import { createClock } from '../network/clock.js';
import { otherPlayer, legalMove, applyMove, applyJoker, STATUS, EVENT_KIND } from '../domain/rules.js';
import { fingerprint, verifyEvent } from '../domain/integrity.js';
import { createSuspectTracker } from '../domain/suspect.js';

export function createGameController(options) {
  var o = options || {};
  var transport = o.transport;
  var code = o.code;
  var role = o.role;
  var selfId = o.selfId || (role === 'HOST' ? code : o.opponentId);
  var opponentId = o.opponentId;
  var seed = o.seed || '';
  var onState = o.onState || function () {};
  var moveMs = o.moveMs || CONFIG.MOVE_MS;
  var getRtt = o.getRtt || function () { return 0; };
  var seq = 0;
  var seen = {};
  var pendingAck = {};
  var turnStart = now();
  var lastSentAt = null;
  var suspect = createSuspectTracker();
  var listener = null;
  var clock = createClock({
    onExpire: function () {
      if (state.status !== STATUS.RUNNING) return;
      if (state.local.tour === role) {
        auto();
      } else {
        send('SYNC_REQUEST', { fromIdx: state.local.idx + 1 });
      }
    }
  });

  var state = {
    game: o.gameId || '',
    local: o.state,
    events: [],
    lastHash: o.state ? o.state.prevHash : 'GENESIS',
    status: o.state ? o.state.status : STATUS.WAITING,
    winner: o.state ? o.state.winner : null,
    incident: null,
    lastTempsMs: null
  };

  if (o.autoEnabled === true) clock.start(moveMs);

  function now() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  function publish() {
    onState(state);
    emit('game:state', { code: code, game: state.game, role: role, state: state.local });
  }

  function send(type, payload, to) {
    var msg = envelope(type, payload, code, state.game, ++seq);
    var targets = [];
    if (to) {
      targets.push(to);
    } else if (opponentId) {
      targets.push(opponentId);
      if (type === 'EVENT' && typeof o.spectatorIds === 'function') {
        var ids = o.spectatorIds() || [];
        for (var i = 0; i < ids.length; i++) {
          if (ids[i] && ids[i] !== opponentId) targets.push(ids[i]);
        }
      }
    }
    for (var j = 0; j < targets.length; j++) transport.send(targets[j], msg);
    return msg;
  }

  function ack(idx, hash) {
    send('EVENT_ACK', { idx: idx, hash: hash, ok: true });
  }

  function reject(idx, reason) {
    state.incident = reason;
    send('EVENT_REJECT', { idx: idx, reason: reason, expectedIdx: state.local.idx + 1 });
    emit('game:reject', { code: code, reason: reason, idx: idx });
    publish();
  }

  function ctxBefore() {
    return {
      game: state.game,
      plateauAvant: state.local.lignes.slice(),
      modeAvant: state.local.mode,
      prevHash: state.local.prevHash,
      seed: seed
    };
  }

  function makeEvent(kind, move, extra) {
    if (state.status !== STATUS.RUNNING) return Promise.resolve({ ok: false, reason: 'STATE_NOT_RUNNING' });
    var opts = extra || {};
    var idx = state.local.idx + 1;
    var evt = {
      idx: idx,
      kind: kind,
      joueur: role,
      tempsMs: Number.isFinite(opts.tempsMs) ? opts.tempsMs : Math.max(0, Math.round(now() - turnStart)),
      auto: !!opts.auto
    };
    if (kind === EVENT_KIND.MOVE) {
      evt.ligne = move.ligne;
      evt.qte = move.qte;
    }
    return fingerprint(ctxBefore(), evt).then(function (hash) {
      evt.hash = hash;

      var result = kind === EVENT_KIND.JOKER
        ? applyJoker(state.local, role, { nextHash: evt.hash })
        : applyMove(state.local, role, move, { nextHash: evt.hash });

      if (!result.ok) return result;

      state.local = result.state;
      state.lastHash = evt.hash;
      state.status = result.state.status;
      state.winner = result.state.winner;
      state.events.push(evt);
      seen[idx] = evt.hash;
      pendingAck[idx] = { hash: evt.hash, ok: false };
      send('EVENT', evt);
      lastSentAt = now();
      if (o.autoEnabled === true) clock.start(moveMs);
      emit('game:event', { code: code, event: evt, role: role });
      publish();
      return { ok: true, event: evt };
    });
  }

  function handleEvent(from, msg, obsMs) {
    var e = msg.p || {};
    var expectedIdx = state.local.idx + 1;

    if (role === 'SPECTATOR') {
      if (!Number.isInteger(e.idx) || typeof e.hash !== 'string' || e.idx !== expectedIdx) {
        return Promise.resolve();
      }
      return verifyEvent(ctxBefore(), e, e.hash).then(function (check) {
        if (!check.ok) {
          state.incident = 'HASH_MISMATCH';
          publish();
          return;
        }
        var result = e.kind === EVENT_KIND.JOKER
          ? applyJoker(state.local, e.joueur, { nextHash: e.hash })
          : applyMove(state.local, e.joueur, { ligne: e.ligne, qte: e.qte }, { nextHash: e.hash });
        if (!result.ok) {
          state.incident = result.reason || 'APPLY_FAILED';
          publish();
          return;
        }
        state.local = result.state;
        state.lastHash = e.hash;
        state.status = result.state.status;
        state.winner = result.state.winner;
        state.lastTempsMs = Number.isFinite(e.tempsMs) ? e.tempsMs : null;
        state.events.push(e);
        turnStart = now();
        emit('game:event', { code: code, event: e, role: e.joueur });
        publish();
      });
    }

    var player = otherPlayer(role);
    if (!Number.isInteger(e.idx) || typeof e.hash !== 'string') {
      reject(0, 'INVALID_EVENT');
      return Promise.resolve();
    }
    if (e.idx < expectedIdx) {
      if (seen[e.idx] === e.hash) {
        ack(e.idx, e.hash); // doublon idempotent
      } else {
        reject(e.idx, 'HASH_CONFLICT');
      }
      return Promise.resolve();
    }
    if (e.idx > expectedIdx) {
      reject(e.idx, 'SYNC_NEEDED');
      return Promise.resolve();
    }
    if (player !== state.local.tour) {
      reject(e.idx, 'NOT_YOUR_TURN');
      return Promise.resolve();
    }
    if (e.kind === EVENT_KIND.MOVE && !legalMove(state.local, { ligne: e.ligne, qte: e.qte })) {
      reject(e.idx, 'ILLEGAL_MOVE');
      return Promise.resolve();
    }
    if (e.kind !== EVENT_KIND.MOVE && e.kind !== EVENT_KIND.JOKER) {
      reject(e.idx, 'UNKNOWN_KIND');
      return Promise.resolve();
    }

    return verifyEvent(ctxBefore(), e, e.hash).then(function (check) {
      if (!check.ok) {
        reject(e.idx, 'HASH_MISMATCH');
        return;
      }

      var result = e.kind === EVENT_KIND.JOKER
        ? applyJoker(state.local, player, { nextHash: e.hash })
        : applyMove(state.local, player, { ligne: e.ligne, qte: e.qte }, { nextHash: e.hash });

      if (!result.ok) {
        reject(e.idx, result.reason || 'APPLY_FAILED');
        return;
      }

      state.local = result.state;
      state.lastHash = e.hash;
      state.status = result.state.status;
      state.winner = result.state.winner;
      state.lastTempsMs = Number.isFinite(e.tempsMs) ? e.tempsMs : null;
      state.events.push(e);
      seen[e.idx] = e.hash;
      turnStart = now();
      if (o.autoEnabled === true) clock.start(moveMs);

      var suspectCheck = suspect.observe({
        joueur: player,
        tempsMs: e.tempsMs,
        obsMs: obsMs,
        rttMs: getRtt(),
        auto: e.auto
      });
      if (suspectCheck.warn) {
        state.incident = 'SUSPECT_WARNING';
        emit('game:suspect', { code: code, streak: suspectCheck.streak });
      }
      if (suspectCheck.invalid) {
        state.status = STATUS.INVALIDATED;
        state.incident = 'GAME_INVALIDATED';
        send('GAME_INVALIDATED', { motif: 'FAST_MOVES' });
        emit('game:invalidated', { code: code, motif: 'FAST_MOVES' });
      }

      ack(e.idx, e.hash);
      emit('game:event', { code: code, event: e, role: player });
      publish();
    });
  }

  function auto() {
    var lines = state.local.lignes;
    var best = -1;
    for (var i = 0; i < lines.length; i++) if (best < 0 || lines[i] > lines[best]) best = i;
    if (best < 0) return Promise.resolve({ ok: false, reason: 'NO_STICKS' });
    return makeEvent(EVENT_KIND.MOVE, { ligne: best, qte: 1 }, { auto: true });
  }

  listener = function (evt) {
    var detail = evt.detail || {};
    var msg = detail.message;
    if (!msg || msg.room !== code || msg.game !== state.game) return;
    if (detail.from === selfId) return;
    if (msg.t === 'EVENT') {
      var obs = lastSentAt === null ? null : now() - lastSentAt;
      Promise.resolve(handleEvent(detail.from, msg, obs)).catch(function (err) {
        reject(0, 'HANDLE_ERROR:' + String(err));
      });
      return;
    }
    if (msg.t === 'EVENT_ACK') {
      var p = msg.p || {};
      if (pendingAck[p.idx] && pendingAck[p.idx].hash === p.hash) pendingAck[p.idx].ok = true;
      emit('game:ack', { code: code, idx: p.idx, ok: p.ok });
      return;
    }
    if (msg.t === 'EVENT_REJECT') {
      state.incident = (msg.p || {}).reason || 'REJECTED';
      emit('game:reject', { code: code, reason: state.incident, idx: (msg.p || {}).idx });
      publish();
      return;
    }
    if (msg.t === 'GAME_INVALIDATED') {
      state.status = STATUS.INVALIDATED;
      state.incident = (msg.p || {}).motif || 'INVALIDATED';
      publish();
      return;
    }
    if (msg.t === 'PAUSE') {
      state.status = STATUS.PAUSED;
      state.local.status = STATUS.PAUSED;
      clock.pause();
      emit('net:paused', { code: code, who: (msg.p || {}).who });
      publish();
      return;
    }
    if (msg.t === 'RESUME') {
      state.status = STATUS.RUNNING;
      state.local.status = STATUS.RUNNING;
      clock.resume();
      emit('net:resumed', { code: code });
      publish();
      return;
    }
    if (msg.t === 'RESIGN' || msg.t === 'FORFEIT') {
      state.status = STATUS.FORFEIT;
      state.winner = role;
      publish();
      return;
    }
  };
  on('room:message', listener);

  return {
    code: code,
    role: role,
    state: function () { return state; },
    events: function () { return state.events.slice(); },
    play: function (move, opts) { return makeEvent(EVENT_KIND.MOVE, move, opts || {}); },
    auto: auto,
    joker: function () { return makeEvent(EVENT_KIND.JOKER, null, {}); },
    ackStatus: function (idx) { return pendingAck[idx] ? pendingAck[idx].ok : null; },
    remainingMs: function () { return clock.remaining(); },
    pause: function () {
      if (role !== 'HOST') return false;
      var deadline = Date.now() + moveMs;
      state.status = STATUS.PAUSED;
      state.local.status = STATUS.PAUSED;
      clock.pause();
      send('PAUSE', { who: role, deadline: deadline, remainingMs: clock.remaining() });
      publish();
      return true;
    },
    resume: function () {
      if (role !== 'HOST') return false;
      state.status = STATUS.RUNNING;
      state.local.status = STATUS.RUNNING;
      clock.resume();
      send('RESUME', {});
      publish();
      return true;
    },
    forfeit: function (loser, reason) {
      send('FORFEIT', { loser: loser, reason: reason || 'TIMEOUT' });
      state.status = STATUS.FORFEIT;
      state.winner = role;
      publish();
    },
    sendRaw: function (type, payload) { return send(type, payload); },
    destroy: function () {
      clock.stop();
      if (listener) off('room:message', listener);
    }
  };
}

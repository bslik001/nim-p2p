import { CONFIG } from '../app/config.js';
import { on, off, emit } from '../app/eventBus.js';
import { envelope } from '../network/protocol.js';
import { createClock } from '../network/clock.js';
import { otherPlayer, legalMove, applyMove, applyJoker, STATUS, EVENT_KIND } from '../domain/rules.js';
import { fingerprint, verifyEvent } from '../domain/integrity.js';
import { createSuspectTracker } from '../domain/suspect.js';

function cloneLocal(local) {
  if (!local) return local;
  return {
    gameId: local.gameId,
    lignes: local.lignes.slice(),
    mode: local.mode,
    tour: local.tour,
    idx: local.idx,
    prevHash: local.prevHash,
    jokerUsed: { HOST: !!local.jokerUsed.HOST, GUEST: !!local.jokerUsed.GUEST },
    jokerOff: local.jokerOff ? local.jokerOff.slice() : [],
    status: local.status,
    winner: local.winner,
    lastPlayer: local.lastPlayer
  };
}

function copyEvents(events) {
  var out = [];
  for (var i = 0; i < events.length; i++) {
    var e = events[i];
    var c = {};
    for (var k in e) {
      if (Object.prototype.hasOwnProperty.call(e, k)) c[k] = e[k];
    }
    out.push(c);
  }
  return out;
}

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
  var graceMs = o.graceMs || CONFIG.RECONNECT_MS;
  var getRtt = o.getRtt || function () { return 0; };
  var seq = 0;
  var seen = {};
  var pendingAck = {};
  var turnStart = now();
  var lastSentAt = null;
  var suspect = createSuspectTracker();
  var listener = null;
  var pauseTimer = null;
  var clock = createClock({
    onExpire: function () {
      if (state.status !== STATUS.RUNNING) return;
      if (role === 'SPECTATOR') return;
      if (state.local.tour === role) {
        auto();
      } else {
        send('SYNC_REQUEST', { fromIdx: state.local.idx + 1 });
      }
    }
  });

  var initialSnapshot = o.snapshot || null;
  var initialState = initialSnapshot ? initialSnapshot.state : o.state;
  var state = {
    game: o.gameId || '',
    local: cloneLocal(initialState),
    events: initialSnapshot ? copyEvents(initialSnapshot.events || []) : [],
    lastHash: initialSnapshot ? (initialSnapshot.lastHash || initialState.prevHash) : (o.state ? o.state.prevHash : 'GENESIS'),
    status: initialSnapshot ? (initialSnapshot.status || initialState.status) : (o.state ? o.state.status : STATUS.WAITING),
    winner: initialSnapshot ? initialSnapshot.winner : (o.state ? o.state.winner : null),
    incident: null,
    lastTempsMs: null,
    pauseDeadline: initialSnapshot ? initialSnapshot.pauseDeadline || null : null,
    pauseWho: initialSnapshot ? initialSnapshot.pauseWho || null : null,
    pauseReason: initialSnapshot ? initialSnapshot.pauseReason || null : null,
    pauseSource: initialSnapshot ? initialSnapshot.pauseSource || null : null
  };
  if (state.local) {
    state.local.status = state.status;
    if (state.winner !== null && state.winner !== undefined) state.local.winner = state.winner;
  }
  for (var hi = 0; hi < state.events.length; hi++) {
    if (Number.isInteger(state.events[hi].idx)) seen[state.events[hi].idx] = state.events[hi].hash;
  }

  if (o.autoEnabled === true && state.status === STATUS.RUNNING) {
    clock.start(initialSnapshot && Number.isFinite(initialSnapshot.turnRemainingMs)
      ? initialSnapshot.turnRemainingMs : moveMs);
  }
  if (state.status === STATUS.PAUSED) {
    if (!state.pauseDeadline) state.pauseDeadline = Date.now() + graceMs;
    schedulePauseExpiry();
  }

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

  function isTerminal(status) {
    return status === STATUS.ENDED || status === STATUS.FORFEIT || status === STATUS.INVALIDATED;
  }

  function clearPauseTimer() {
    if (pauseTimer !== null) clearTimeout(pauseTimer);
    pauseTimer = null;
  }

  function setLocalTerminal(nextStatus, winnerRole) {
    state.status = nextStatus;
    state.winner = winnerRole;
    if (state.local) {
      state.local.status = nextStatus;
      state.local.winner = winnerRole;
    }
    clearPauseTimer();
    state.pauseDeadline = null;
    state.pauseWho = null;
    state.pauseReason = null;
    state.pauseSource = null;
    clock.stop();
  }

  function schedulePauseExpiry() {
    clearPauseTimer();
    if (role === 'SPECTATOR') return;
    if (state.pauseReason !== 'DISCONNECT' || state.pauseSource !== 'local') return;
    if (state.status !== STATUS.PAUSED || !state.pauseDeadline) return;
    var delay = Math.max(0, state.pauseDeadline - Date.now());
    pauseTimer = setTimeout(function () {
      pauseTimer = null;
      if (state.status !== STATUS.PAUSED) return;
      if (state.pauseDeadline && Date.now() < state.pauseDeadline) {
        schedulePauseExpiry();
        return;
      }
      forfeit(opponentRole(), 'TIMEOUT');
    }, Math.min(delay + 20, 2147483647));
  }

  function opponentRole() {
    if (role === 'SPECTATOR') return null;
    return otherPlayer(role);
  }

  function enterPause(who, deadline, remainingMs, reason, source) {
    if (state.status !== STATUS.RUNNING && state.status !== STATUS.PAUSED) return false;
    var wasRunning = state.status === STATUS.RUNNING;
    state.status = STATUS.PAUSED;
    if (state.local) state.local.status = STATUS.PAUSED;
    state.pauseWho = who || opponentRole();
    state.pauseReason = reason || 'DISCONNECT';
    state.pauseSource = source || 'remote';
    if (Number.isFinite(deadline)) state.pauseDeadline = deadline;
    else state.pauseDeadline = Date.now() + graceMs;
    if (wasRunning) clock.pause();
    schedulePauseExpiry();
    emit('game:pause', { code: code, who: state.pauseWho, deadline: state.pauseDeadline, reason: state.pauseReason });
    publish();
    return wasRunning;
  }

  function leavePause() {
    if (state.status !== STATUS.PAUSED) return false;
    clearPauseTimer();
    state.pauseDeadline = null;
    state.pauseWho = null;
    state.pauseReason = null;
    state.pauseSource = null;
    state.status = STATUS.RUNNING;
    if (state.local) state.local.status = STATUS.RUNNING;
    if (o.autoEnabled === true) clock.resume();
    emit('game:resume', { code: code });
    publish();
    return true;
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
      if (isTerminal(state.status)) {
        clearPauseTimer();
        clock.stop();
      } else if (o.autoEnabled === true) {
        clock.start(moveMs);
      }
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
        seen[e.idx] = e.hash;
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
      if (isTerminal(state.status)) {
        clearPauseTimer();
        clock.stop();
      } else if (o.autoEnabled === true) {
        clock.start(moveMs);
      }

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
        if (state.local) state.local.status = STATUS.INVALIDATED;
        state.incident = 'GAME_INVALIDATED';
        clock.stop();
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

  function snapshot() {
    return {
      game: state.game,
      seed: seed,
      state: cloneLocal(state.local),
      events: copyEvents(state.events),
      lastHash: state.lastHash,
      status: state.status,
      winner: state.winner,
      pauseDeadline: state.pauseDeadline,
      pauseWho: state.pauseWho,
      pauseReason: state.pauseReason,
      pauseSource: state.pauseSource,
      turnRemainingMs: clock.remaining(),
      moveMs: moveMs
    };
  }

  function applySnapshot(snap) {
    if (!snap || !snap.state) return false;
    if (snap.game && state.game && snap.game !== state.game) return false;
    state.local = cloneLocal(snap.state);
    state.events = copyEvents(snap.events || []);
    state.lastHash = snap.lastHash || state.local.prevHash;
    state.status = snap.status || state.local.status;
    state.winner = snap.winner !== undefined ? snap.winner : state.local.winner;
    state.pauseDeadline = snap.pauseDeadline || null;
    state.pauseWho = snap.pauseWho || null;
    state.pauseReason = snap.pauseReason || null;
    state.pauseSource = snap.pauseSource === 'local' && role === 'HOST' ? 'local' : 'remote';
    state.local.status = state.status;
    if (state.winner !== null && state.winner !== undefined) state.local.winner = state.winner;
    seen = {};
    for (var i = 0; i < state.events.length; i++) {
      if (Number.isInteger(state.events[i].idx)) seen[state.events[i].idx] = state.events[i].hash;
    }
    clearPauseTimer();
    clock.stop();
    if (state.status === STATUS.RUNNING) {
      if (o.autoEnabled === true) clock.start(Number.isFinite(snap.turnRemainingMs) ? snap.turnRemainingMs : moveMs);
    } else if (state.status === STATUS.PAUSED) {
      if (!state.pauseReason) state.pauseReason = 'DISCONNECT';
      if (!state.pauseDeadline) state.pauseDeadline = Date.now() + graceMs;
      schedulePauseExpiry();
    }
    turnStart = now();
    publish();
    return true;
  }

  function pauseForDisconnect(who) {
    if (role === 'SPECTATOR') return false;
    if (state.status !== STATUS.RUNNING) return false;
    var deadline = Date.now() + graceMs;
    var whoId = who || opponentRole();
    enterPause(whoId, deadline, undefined, 'DISCONNECT', 'local');
    if (role === 'HOST') {
      send('PAUSE', {
        who: whoId, deadline: deadline, remainingMs: clock.remaining(), reason: 'DISCONNECT'
      });
    }
    return true;
  }

  function forfeit(loser, reason) {
    if (role === 'SPECTATOR') return false;
    var winnerRole = loser === role ? opponentRole() : role;
    setLocalTerminal(STATUS.FORFEIT, winnerRole);
    send('FORFEIT', { loser: loser, reason: reason || 'FORFEIT' });
    emit('game:forfeit', { code: code, winner: winnerRole, reason: reason || 'FORFEIT' });
    publish();
    return true;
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
      setLocalTerminal(STATUS.INVALIDATED, state.winner);
      state.incident = (msg.p || {}).motif || 'INVALIDATED';
      publish();
      return;
    }
    if (msg.t === 'PAUSE') {
      var pp = msg.p || {};
      enterPause(pp.who, pp.deadline, pp.remainingMs, pp.reason || 'DISCONNECT', 'remote');
      return;
    }
    if (msg.t === 'RESUME') {
      leavePause();
      return;
    }
    if (msg.t === 'RESIGN' || msg.t === 'FORFEIT') {
      var payload = msg.p || {};
      if (msg.t === 'RESIGN') state.incident = payload.reason || 'RESIGN';
      var loser = payload.loser;
      if (msg.t === 'RESIGN') loser = opponentRole();
      if (!loser) loser = opponentRole();
      var winnerRole = loser === role ? opponentRole() : role;
      setLocalTerminal(STATUS.FORFEIT, winnerRole);
      emit('game:forfeit', { code: code, winner: winnerRole, reason: payload.reason || (msg.t === 'RESIGN' ? 'RESIGN' : 'FORFEIT') });
      publish();
      return;
    }
    if (msg.t === 'SYNC_REQUEST') {
      if (role === 'SPECTATOR' || detail.from === selfId) return;
      send('SYNC_RESPONSE', { snapshot: snapshot() }, detail.from);
      return;
    }
    if (msg.t === 'SYNC_RESPONSE') {
      var sp = msg.p || {};
      if (sp.snapshot) applySnapshot(sp.snapshot);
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
      if (state.status !== STATUS.RUNNING) return false;
      var deadline = Date.now() + graceMs;
      enterPause(role, deadline, undefined, 'MANUAL', 'local');
      send('PAUSE', { who: role, deadline: deadline, remainingMs: clock.remaining(), reason: 'MANUAL' });
      return true;
    },
    pauseForDisconnect: pauseForDisconnect,
    resume: function () {
      if (role !== 'HOST') return false;
      if (state.status !== STATUS.PAUSED) return false;
      leavePause();
      send('RESUME', {});
      return true;
    },
    forfeit: forfeit,
    resign: function (reason) { return forfeit(role, reason || 'RESIGN'); },
    snapshot: snapshot,
    applySnapshot: applySnapshot,
    sendRaw: function (type, payload) { return send(type, payload); },
    destroy: function () {
      clearPauseTimer();
      clock.stop();
      if (listener) off('room:message', listener);
    }
  };
}

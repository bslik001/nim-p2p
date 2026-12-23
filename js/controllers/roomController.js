import { t } from '../app/i18n.js';
import { CONFIG, clampMoveMs, clampReconnectMs } from '../app/config.js';
import { emit } from '../app/eventBus.js';
import { envelope, validateEnvelope, parseMessage } from '../network/protocol.js';
import { createHeartbeat } from '../network/heartbeat.js';
import { randomHex, randomCode } from '../network/peerClient.js';
import { generateGame, ROLE } from '../domain/board.js';
import { createInitialState } from '../domain/rules.js';
import { seedPrefix, commit, reveal, deriveSeed, boardHash } from '../domain/integrity.js';

export function createRoomController(options) {
  var o = options || {};
  var transport = o.transport;
  var code = o.code || randomCode(CONFIG.PEER_PREFIX_ROOM, CONFIG.CODE_LEN_ROOM);
  var role = o.role || ROLE.HOST;
  var profile = o.profile || {};
  var onState = o.onState || function () {};
  var onStart = o.onStart || function () {};
  var onReconnect = o.onReconnect || function () {};
  var expectedMatchId = o.matchId || null;

  var gameId = 'G-' + randomHex(4);
  var seq = 0;
  var peers = {};
  var guestId = null;
  var pending = null;
  var revealResolve = null;
  var revealDone = Promise.resolve();
  var startPayload = null;
  var startHash = null;
  var violations = {};
  var inRate = {};
  var heartbeat = createHeartbeat({
    intervalMs: CONFIG.PING_MS,
    maxMiss: CONFIG.PING_MISS,
    send: function (p) { if (isHost()) { if (guestId) send('PING', p, guestId); } else send('PING', p, code); },
    onLost: function () {
      emit('net:peerLost', { code: code, role: role });
      publish();
    }
  });

  var state = {
    code: code,
    role: role,
    status: 'WAITING',
    config: { moveMs: CONFIG.MOVE_MS, graceMs: CONFIG.RECONNECT_MS },
    participants: [],
    spectators: [],
    game: null,
    error: null,
    expected: null,
    rttMs: null,
    forced: o.forced || { mode: null, jokerOff: [] },
    arcade: !!o.arcade
  };

  if (o.restore) {
    var r = o.restore;
    if (r.config) state.config = { moveMs: clampMoveMs(r.config.moveMs), graceMs: clampReconnectMs(r.config.graceMs) };
    if (r.forced) state.forced = r.forced;
    if (r.arcade) state.arcade = true;
    if (r.status) state.status = r.status;
    if (r.gameId) gameId = r.gameId;
    if (Array.isArray(r.participants)) state.participants = r.participants;
    if (r.peers) {
      for (var rp in r.peers) {
        if (Object.prototype.hasOwnProperty.call(r.peers, rp)) peers[rp] = r.peers[rp];
      }
    }
    if (r.guestId) guestId = r.guestId;
    if (r.game) state.game = r.game;
    refreshParticipants();
  }

  transport.onMessage(function (from, raw) {
    var decoded = decode(raw);
    if (!decoded.ok) {
      violation(from, decoded.reason);
      return;
    }
    var msg = decoded.message;
    var now = Date.now();
    var times = inRate[from] || [];
    while (times.length && now - times[0] > 1000) times.shift();
    times.push(now);
    inRate[from] = times;
    if (times.length > CONFIG.RATE_MAX_PER_SEC) {
      violation(from, 'RATE_LIMIT');
      return;
    }
    Promise.resolve(handle(from, msg)).catch(function (err) {
      state.error = 'HANDLE_ERROR';
      emit('room:error', { code: code, reason: state.error, detail: String(err) });
      publish();
    });
  });

  function publish() {
    onState(state);
    emit('room:update', { code: code, state: state });
  }

  function violation(from, reason) {
    violations[from] = (violations[from] || 0) + 1;
    emit('room:violation', { from: from, reason: reason, count: violations[from] });
  }

  function decode(raw) {
    if (typeof raw === 'string') return parseMessage(raw);
    var check = validateEnvelope(raw);
    return check.ok ? { ok: true, message: raw } : check;
  }

  function send(type, payload, to) {
    var msg = envelope(type, payload, code, state.game ? state.game.payload.game : null, ++seq);
    if (to) {
      return transport.send(to, msg);
    }
    var ids = Object.keys(peers);
    for (var i = 0; i < ids.length; i++) transport.send(ids[i], msg);
    return ids.length > 0;
  }

  function isHost() { return role === ROLE.HOST; }

  function refreshParticipants() {
    var list = [{
      id: code, role: 'HOST', peerId: profile.peerId || code,
      pseudo: profile.pseudo || t('room.host'), score: profile.score || CONFIG.SCORE_START
    }];
    var ids = Object.keys(peers);
    for (var i = 0; i < ids.length; i++) {
      var info = peers[ids[i]];
      if (info.role === 'GUEST') list.push(info);
    }
    state.participants = list;
    state.spectators = ids.filter(function (id) { return peers[id].role === 'SPECTATOR'; })
      .map(function (id) { return peers[id]; });
  }

  function broadcastRoom() {
    refreshParticipants();
    send('ROOM_UPDATE', {
      participants: state.participants,
      spectators: state.spectators.length,
      status: state.status,
      config: state.config
    });
    publish();
  }

  function installGame(p) {
    var local = createInitialState({
      gameId: p.game,
      setup: { lignes: p.board, mode: p.mode, first: p.first },
      jokerOff: (p.forced && p.forced.jokerOff) || []
    });
    local.prevHash = seedPrefix(p.seed);
    state.game = { payload: p, state: local, hash: null, acked: false };
    state.status = 'RUNNING';
    state.error = null;
    return state.game;
  }

  function handle(from, msg) {
    var p = msg.p || {};

    switch (msg.t) {
      case 'HELLO':
        if (!isHost()) return;
        if (p.version !== undefined && p.version !== CONFIG.PROTOCOL_V) {
          send('REFUSED', { reason: 'VERSION' }, from);
          return;
        }
        if (typeof p.pseudo !== 'string' || !p.pseudo || p.pseudo.length > 20) {
          send('REFUSED', { reason: 'INVALID' }, from);
          return;
        }
        if (state.status !== 'WAITING') {
          var knownReconnect = peers[from];
          var reconnectAllowed = p.intent === 'RECONNECT' && !!state.game &&
            (from === guestId || (knownReconnect && knownReconnect.role === 'GUEST') ||
             (knownReconnect && knownReconnect.role === 'SPECTATOR'));
          if (!reconnectAllowed) {
            send('REFUSED', { reason: state.status === 'STARTING' ? 'STARTED' : 'ROOM_CLOSED' }, from);
            return;
          }
          peers[from] = {
            id: from, role: knownReconnect ? knownReconnect.role : 'GUEST',
            peerId: (knownReconnect && knownReconnect.peerId) ||
              (typeof p.peerId === 'string' && p.peerId ? p.peerId.slice(0, 32) : from),
            pseudo: (knownReconnect && knownReconnect.pseudo) || p.pseudo.slice(0, 20),
            avatar: (knownReconnect && knownReconnect.avatar) || (typeof p.avatar === 'string' ? p.avatar.slice(0, 2) : '?'),
            score: knownReconnect ? knownReconnect.score : (Number.isFinite(p.score) ? p.score : CONFIG.SCORE_START),
            version: p.version || CONFIG.PROTOCOL_V
          };
          if (peers[from].role === 'GUEST') guestId = from;
          // Reprise d'abord : l'hôte quitte la pause avant de figer le snapshot envoyé.
          onReconnect(from, { host: true, snapshot: typeof o.getSnapshot === 'function' ? o.getSnapshot() : null });
          send('WELCOME', {
            role: peers[from].role === 'GUEST' ? 'ADVERSAIRE' : 'SPECTATEUR',
            room: { code: code, config: state.config, status: state.status },
            participants: state.participants,
            gameId: gameId,
            snapshot: typeof o.getSnapshot === 'function' ? o.getSnapshot() : null,
            reconnected: true
          }, from);
          if (o.heartbeat === true && peers[from].role === 'GUEST') heartbeat.start();
          broadcastRoom();
          return;
        }
        if (expectedMatchId && p.matchId !== expectedMatchId) {
          send('REFUSED', { reason: 'NOT_EXPECTED' }, from);
          return;
        }
        var known = peers[from];
        var newRole = known ? known.role
          : (!guestId ? 'GUEST' : (state.spectators.length < CONFIG.MAX_SPECT ? 'SPECTATOR' : null));
        if (!newRole) {
          send('REFUSED', { reason: 'ROOM_FULL' }, from);
          return;
        }
        if (newRole === 'GUEST') guestId = from;
        peers[from] = {
          id: from, role: newRole,
          peerId: typeof p.peerId === 'string' && p.peerId ? p.peerId.slice(0, 32) : from,
          pseudo: p.pseudo.slice(0, 20),
          avatar: typeof p.avatar === 'string' ? p.avatar.slice(0, 2) : '?',
          score: Number.isFinite(p.score) ? p.score : CONFIG.SCORE_START,
          version: p.version || CONFIG.PROTOCOL_V
        };
        send('WELCOME', {
          role: newRole === 'GUEST' ? 'ADVERSAIRE' : 'SPECTATEUR',
          room: { code: code, config: state.config, status: state.status },
          participants: state.participants,
          gameId: gameId
        }, from);
        if (o.heartbeat === true && newRole === 'GUEST') heartbeat.start();
        broadcastRoom();
        return;

      case 'WELCOME':
        if (isHost()) return;
        if (p.role === 'ADVERSAIRE') role = ROLE.GUEST;
        if (p.role === 'SPECTATEUR') role = ROLE.SPECTATOR;
        if (typeof p.gameId === 'string') gameId = p.gameId;
        state.role = role;
        if (p.room && p.room.config) state.config = p.room.config;
        if (p.room && p.room.status) state.status = p.room.status;
        if (Array.isArray(p.participants)) state.participants = p.participants;
        if (o.heartbeat === true && role === ROLE.GUEST) heartbeat.start();
        publish();
        if (p.snapshot || p.reconnected) onReconnect(from, { host: false, snapshot: p.snapshot || null, room: p.room || null });
        return;

      case 'REFUSED':
        state.error = p.reason || 'REFUSED';
        publish();
        return;

      case 'ROOM_CLOSED':
        state.error = p.reason || 'ROOM_CLOSED';
        if (role !== ROLE.HOST) emit('net:peerLost', { code: code, role: role, from: from });
        publish();
        return;

      case 'ROOM_UPDATE':
        if (isHost()) return;
        if (p.config) state.config = p.config;
        if (p.status) state.status = p.status;
        if (Array.isArray(p.participants)) state.participants = p.participants;
        if (Number.isFinite(p.spectators)) state.spectators = new Array(p.spectators);
        publish();
        return;

      case 'CONFIG_UPDATE':
        if (isHost()) return;
        if (state.status !== 'WAITING') return;
        state.config = {
          moveMs: clampMoveMs(p.moveMs),
          graceMs: clampReconnectMs(p.graceMs)
        };
        publish();
        return;

      case 'START_COMMIT':
        if (role !== ROLE.GUEST || typeof p.commit !== 'string') return;
        pending = { commit: p.commit, seedHost: null, salt: null, seedGuest: randomHex(16) };
        revealDone = new Promise(function (resolve) { revealResolve = resolve; });
        send('START_SEED', { seedGuest: pending.seedGuest }, from);
        return;

      case 'START_SEED':
        if (!isHost() || from !== guestId || !pending || typeof p.seedGuest !== 'string') return;
        pending.seedGuest = p.seedGuest;
        state.status = 'STARTING';
        revealStart();
        return;

      case 'START_REVEAL':
        handleReveal(p);
        return;

      case 'GAME_START':
        handleGameStart(from, p);
        return;

      case 'GAME_START_ACK':
        if (!isHost() || !startPayload) return;
        if (p.game === startPayload.game && p.boardHash === startHash) {
          state.game.acked = true;
          publish();
        } else {
          state.error = 'START_ACK_MISMATCH';
          send('GAME_INVALIDATED', { motif: 'START_ACK_MISMATCH' });
          publish();
        }
        return;

      case 'LEAVE':
        var wasGuest = from === guestId;
        delete peers[from];
        if (wasGuest) {
          guestId = null;
          heartbeat.stop();
          emit('net:peerLost', { code: code, role: role, from: from });
        }
        if (isHost()) broadcastRoom();
        else publish();
        return;

      case 'PING':
        send('PONG', { n: p.n, t: p.t }, from);
        return;

      case 'PONG':
        heartbeat.pong();
        if (Number.isFinite(p.t)) {
          state.rttMs = Math.max(0, Date.now() - p.t);
          publish();
        }
        return;

      case 'EVENT':
        if (isHost()) {
          var peerIds = Object.keys(peers);
          for (var k = 0; k < peerIds.length; k++) {
            if (peers[peerIds[k]].role === 'SPECTATOR' && peerIds[k] !== from) {
              send('EVENT', p, peerIds[k]);
            }
          }
        }
        emit('room:message', { from: from, message: msg });
        return;

      case 'EVENT_ACK':
      case 'EVENT_REJECT':
      case 'RELAY_EVENT':
      case 'SUSPECT_WARNING':
      case 'GAME_INVALIDATED':
      case 'RESIGN':
      case 'GAME_END':
      case 'REMATCH':
      case 'PAUSE':
      case 'RESUME':
      case 'SYNC_REQUEST':
      case 'SYNC_RESPONSE':
      case 'FORFEIT':
        emit('room:message', { from: from, message: msg });
        return;

      default:
        return;
    }
  }

  function revealStart() {
    if (!isHost() || !pending || !pending.seedGuest) return Promise.resolve();
    return reveal(pending.seedHost, pending.salt, pending.commit).then(function (ok) {
      if (!ok.ok) {
        state.error = 'COMMIT_MISMATCH';
        publish();
        return;
      }
      return deriveSeed(pending.seedHost, pending.seedGuest, gameId).then(function (seed) {
        var setup = generateGame(seed);
        var payload = {
          game: gameId, seed: seed, board: setup.lignes, mode: setup.mode, first: setup.first,
          config: state.config, forced: state.forced, arcade: state.arcade
        };
        return boardHash(payload).then(function (hash) {
          startHash = hash;
          send('START_REVEAL', { seedHost: pending.seedHost, salt: pending.salt }, guestId);
          startPayload = payload;
          var game = installGame(payload);
          game.hash = startHash;
          send('GAME_START', payload);
          publish();
          onStart(payload, game.state);
          emit('game:start', { code: code, payload: payload });
        });
      });
    });
  }

  function handleReveal(p) {
    if (role !== ROLE.GUEST || !pending) return;
    reveal(p.seedHost, p.salt, pending.commit).then(function (ok) {
      if (!ok.ok) {
        state.error = 'COMMIT_MISMATCH';
        publish();
        return;
      }
      return deriveSeed(p.seedHost, pending.seedGuest, gameId).then(function (seed) {
        var setup = generateGame(seed);
        var payload = {
          game: gameId, seed: seed, board: setup.lignes, mode: setup.mode, first: setup.first,
          config: state.config, forced: state.forced, arcade: state.arcade
        };
        return boardHash(payload).then(function (hash) {
          state.expected = { seed: seed, payload: payload, hash: hash };
          if (revealResolve) revealResolve();
          publish();
        });
      });
    });
  }

  function handleGameStart(from, p) {
    if (isHost()) return;
    var wait = Promise.resolve();
    if (pending) {
      wait = Promise.race([
        revealDone,
        new Promise(function (resolve) { setTimeout(resolve, 5000); })
      ]);
    }
    wait.then(function () {
      return boardHash(p);
    }).then(function (expectedHash) {
      if (state.expected && state.expected.hash !== expectedHash) {
        state.error = 'GAME_START_MISMATCH';
        publish();
        return;
      }
      var game = installGame(p);
      game.hash = expectedHash;
      send('GAME_START_ACK', { game: p.game, boardHash: expectedHash }, from);
      publish();
      onStart(p, game.state);
      emit('game:start', { code: code, payload: p });
    });
  }

  return {
    code: code,
    role: role,
    gameId: gameId,
    state: function () { return state; },
    peers: function () { return peers; },
    violations: function () { return violations; },
    send: send,
    join: function (intent) {
      send('HELLO', {
        peerId: profile.peerId || '',
        pseudo: String(profile.pseudo || t('common.player')).slice(0, 20),
        avatar: profile.avatar || 'A',
        score: profile.score || CONFIG.SCORE_START,
        version: CONFIG.PROTOCOL_V,
        intent: intent || (role === ROLE.SPECTATOR ? 'SPECTATE' : 'JOIN'),
        matchId: o.matchId || null
      }, code);
    },
    updateConfig: function (patch) {
      if (!isHost() || state.status !== 'WAITING') return false;
      state.config = {
        moveMs: clampMoveMs(patch && patch.moveMs),
        graceMs: clampReconnectMs(patch && patch.graceMs)
      };
      send('CONFIG_UPDATE', state.config);
      publish();
      return true;
    },
    startGame: function () {
      if (!isHost() || !guestId || state.status !== 'WAITING') return Promise.resolve(false);
      pending = { seedHost: randomHex(16), salt: randomHex(8), commit: null, seedGuest: null };
      state.status = 'STARTING';
      return commit(pending.seedHost, pending.salt).then(function (hash) {
        pending.commit = hash;
        send('START_COMMIT', { commit: hash }, guestId);
        publish();
        return true;
      });
    },
    leave: function () {
      send('LEAVE', {}, isHost() ? null : code);
      if (isHost()) {
        send('ROOM_CLOSED', { reason: 'HOST_LEFT' });
        state.status = 'WAITING';
      }
      publish();
    },
    close: function () { heartbeat.stop(); transport.close(); }
  };
}

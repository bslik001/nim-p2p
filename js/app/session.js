/**
 * Session applicative (M1) : garde le transport et les contrôleurs courants,
 * et relie le démarrage du salon au contrôleur de partie.
 */
import { CONFIG } from './config.js';
import { emit } from './eventBus.js';
import { randomCode, randomHex, isRoomCode, openRoomPeer, openGuestPeer } from '../network/peerClient.js';
import { createRoomController } from '../controllers/roomController.js';
import { createGameController } from '../controllers/gameController.js';

var current = {
  code: null,
  role: null,
  transport: null,
  room: null,
  game: null,
  selfId: null,
  opponentId: null,
  status: 'idle',
  error: null
};

export function getSession() { return current; }

export function createRoom(profile) {
  var code = randomCode(CONFIG.PEER_PREFIX_ROOM, CONFIG.CODE_LEN_ROOM);
  var transport = openRoomPeer(code, { onStatus: function (s) { current.status = s; } });
  if (transport.error) {
    current.error = transport.error;
    return { ok: false, reason: current.error };
  }

  current = {
    code: code, role: 'HOST', transport: transport, room: null, game: null,
    selfId: code, opponentId: null, status: 'connecting', error: null
  };
  current.room = createRoomController({
    transport: transport,
    code: code,
    role: 'HOST',
    profile: profile,
    heartbeat: true,
    forced: typeof profile.forcedMode === 'string' ? { mode: profile.forcedMode, jokerOff: ['HOST'] } : { mode: null, jokerOff: [] },
    onStart: onGameStart,
    onState: function () { emit('session:room', { code: code }); }
  });
  return { ok: true, code: code };
}

export function joinRoom(code, profile, intent) {
  if (!isRoomCode(code)) return { ok: false, reason: 'INVALID_CODE' };
  var selfId = randomCode(CONFIG.PEER_PREFIX_USER, CONFIG.CODE_LEN_USER);
  var transport = openGuestPeer(selfId, code, { onStatus: function (s) { current.status = s; } });
  if (transport.error) {
    current.error = transport.error;
    return { ok: false, reason: current.error };
  }

  current = {
    code: code,
    role: intent === 'SPECTATE' ? 'SPECTATOR' : 'GUEST',
    transport: transport,
    room: null,
    game: null,
    selfId: selfId,
    opponentId: code,
    status: 'connecting',
    error: null
  };
  current.room = createRoomController({
    transport: transport,
    code: code,
    role: current.role,
    profile: profile,
    heartbeat: true,
    onStart: onGameStart,
    onState: function () { emit('session:room', { code: code }); }
  });
  current.room.join(intent);
  return { ok: true, code: code };
}

function onGameStart(payload, localState) {
  if (!current.room) return;
  if (current.role === 'HOST') {
    var peers = current.room.peers();
    var ids = Object.keys(peers);
    for (var i = 0; i < ids.length; i++) {
      if (peers[ids[i]].role === 'GUEST') current.opponentId = ids[i];
    }
  }
  if (current.game) current.game.destroy();
  current.game = createGameController({
    transport: current.transport,
    code: current.code,
    role: current.role,
    selfId: current.selfId,
    opponentId: current.opponentId,
    seed: payload.seed,
    gameId: payload.game,
    state: localState,
    moveMs: payload.config ? payload.config.moveMs : undefined,
    getRtt: function () { return current.room && current.room.state().rttMs ? current.room.state().rttMs : 0; },
    autoEnabled: true
  });
  emit('session:gameStart', { payload: payload, role: current.role });
}

export function closeSession() {
  if (current.game) current.game.destroy();
  if (current.room) {
    current.room.leave();
    current.room.close();
  }
  if (current.transport) current.transport.close();
  current = {
    code: null, role: null, transport: null, room: null, game: null,
    selfId: null, opponentId: null, status: 'idle', error: null
  };
}

export function newGameId() {
  return 'G-' + randomHex(4);
}

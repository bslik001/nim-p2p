// Session en cours : salon, partie, tournoi, bot.
import { CONFIG } from './config.js';
import { emit } from './eventBus.js';
import { randomCode, randomHex, isRoomCode, openRoomPeer, openGuestPeer } from '../network/peerClient.js';
import { createRoomController } from '../controllers/roomController.js';
import { createGameController } from '../controllers/gameController.js';
import { createBotOpponent } from '../controllers/botOpponent.js';
import { generateGame } from '../domain/board.js';
import { createInitialState } from '../domain/rules.js';
import { createTransportStub } from '../network/transport.js';
import { createTournamentController, installTournamentHandler } from '../controllers/tournamentController.js';
import { seedPrefix } from '../domain/integrity.js';

function copyProfile(profile, selfId) {
  var out = {};
  var p = profile || {};
  for (var k in p) {
    if (Object.prototype.hasOwnProperty.call(p, k)) out[k] = p[k];
  }
  out.peerId = selfId;
  return out;
}

var current = {
  code: null,
  role: null,
  transport: null,
  room: null,
  game: null,
  bot: null,
  tournament: null,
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
    code: code, role: 'HOST', transport: transport, room: null, game: null, bot: null, tournament: null,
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
    bot: null,
    tournament: null,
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
  var actualRole = current.room.state().role || current.role;
  current.role = actualRole;
  if (actualRole === 'HOST') {
    var peers = current.room.peers();
    var ids = Object.keys(peers);
    for (var i = 0; i < ids.length; i++) {
      if (peers[ids[i]].role === 'GUEST') current.opponentId = ids[i];
    }
  }
  var spectatorIds = function () {
    if (!current.room) return [];
    var peers = current.room.peers();
    var out = [];
    for (var k in peers) {
      if (Object.prototype.hasOwnProperty.call(peers, k) && peers[k].role === 'SPECTATOR') out.push(k);
    }
    return out;
  };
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
    autoEnabled: true,
    spectatorIds: current.role === 'HOST' ? spectatorIds : undefined
  });
  emit('session:gameStart', { payload: payload, role: current.role });
}

export function closeSession() {
  if (current.tournament) current.tournament.leave();
  if (current.bot) current.bot.stop();
  if (current.game) current.game.destroy();
  if (current.room) {
    current.room.leave();
    current.room.close();
  }
  if (current.transport) current.transport.close();
  current = {
    code: null, role: null, transport: null, room: null, game: null, bot: null, tournament: null,
    selfId: null, opponentId: null, status: 'idle', error: null
  };
}

export function startBotGame(profile, options) {
  var o = options || {};
  var code = randomCode(CONFIG.PEER_PREFIX_ROOM, CONFIG.CODE_LEN_ROOM);
  var gameId = 'G-' + randomHex(4);
  var seed = randomHex(16);
  var setup = generateGame(seed);
  var local = createInitialState({ gameId: gameId, setup: setup, jokerOff: [] });
  local.prevHash = seedPrefix(seed);
  var moveMs = o.moveMs || CONFIG.MOVE_MS;
  var payload = {
    game: gameId,
    seed: seed,
    board: setup.lignes,
    mode: setup.mode,
    first: setup.first,
    config: { moveMs: moveMs, graceMs: CONFIG.RECONNECT_MS },
    forced: null
  };
  var transport = createTransportStub();
  var botId = 'u-BOT';
  var bot = createBotOpponent({
    code: code, gameId: gameId, seed: seed, state: local, botId: botId,
    errorRate: o.errorRate, rng: o.rng, delay: o.delay, setTimer: o.setTimer
  });

  if (current.bot) current.bot.stop();
  if (current.game) current.game.destroy();
  if (current.room) current.room.close();
  if (current.transport) current.transport.close();

  current = {
    code: code, role: 'HOST', transport: transport, room: null, game: null, bot: bot, tournament: null,
    selfId: (profile && profile.peerId) || 'u-LOCAL', opponentId: botId,
    status: 'open', error: null
  };
  current.game = createGameController({
    transport: transport,
    code: code,
    role: 'HOST',
    selfId: current.selfId,
    opponentId: botId,
    seed: seed,
    gameId: gameId,
    state: local,
    moveMs: moveMs,
    autoEnabled: true,
    getRtt: function () { return 0; }
  });
  emit('session:gameStart', { payload: payload, role: 'HOST', bot: true });
  return { ok: true, code: code, gameId: gameId };
}

export function newGameId() {
  return 'G-' + randomHex(4);
}

export function createTournament(profile, size) {
  var code = randomCode(CONFIG.PEER_PREFIX_TOURNAMENT, CONFIG.CODE_LEN_ROOM);
  var transport = openRoomPeer(code, { onStatus: function (s) { current.status = s; } });
  if (transport.error) {
    current.error = transport.error;
    return { ok: false, reason: current.error };
  }
  var ctrl = createTournamentController({
    transport: transport,
    code: code,
    role: 'HOST',
    profile: profile,
    size: size,
    onState: function () { emit('session:tournament', { code: code }); }
  });
  installTournamentHandler(ctrl, transport);
  current = {
    code: code, role: 'HOST', transport: transport, room: null, game: null, bot: null, tournament: null,
    tournament: ctrl, selfId: code, opponentId: null, status: 'connecting', error: null
  };
  return { ok: true, code: code };
}

export function joinTournament(code, profile) {
  var match = /^tnm-([A-Za-z0-9]{6})$/i.exec(String(code || '').trim());
  if (!match) {
    return { ok: false, reason: 'INVALID_CODE' };
  }
  code = 'tnm-' + match[1].toUpperCase();
  var selfId = randomCode(CONFIG.PEER_PREFIX_USER, CONFIG.CODE_LEN_USER);
  var transport = openGuestPeer(selfId, code, { onStatus: function (s) { current.status = s; } });
  if (transport.error) {
    current.error = transport.error;
    return { ok: false, reason: current.error };
  }
  var ctrl = createTournamentController({
    transport: transport,
    code: code,
    role: 'PLAYER',
    profile: copyProfile(profile, selfId),
    onState: function () { emit('session:tournament', { code: code }); },
    onRefused: function (reason) { if (reason) emit('session:tournamentRefused', { reason: reason }); }
  });
  installTournamentHandler(ctrl, transport);
  current = {
    code: code, role: 'PLAYER', transport: transport, room: null, game: null, bot: null,
    tournament: ctrl, selfId: selfId, opponentId: null, status: 'connecting', error: null
  };
  ctrl.join();
  return { ok: true, code: code };
}

// Session en cours : salon, partie, tournoi, bot.
import { t } from './i18n.js';
import { CONFIG } from './config.js';
import { emit, on } from './eventBus.js';
import { randomCode, randomHex, isRoomCode, openRoomPeer, openGuestPeer, openIdentityPeer } from '../network/peerClient.js';
import { createRoomController } from '../controllers/roomController.js';
import { createGameController } from '../controllers/gameController.js';
import { createBotOpponent } from '../controllers/botOpponent.js';
import { generateGame } from '../domain/board.js';
import { createInitialState, otherPlayer } from '../domain/rules.js';
import { forcedModeForScore } from '../domain/scoring.js';
import { createTransportStub } from '../network/transport.js';
import { createTournamentController, installTournamentHandler } from '../controllers/tournamentController.js';
import { seedPrefix } from '../domain/integrity.js';
import { upsert as upsertDirectory } from '../storage/directoryRepo.js';
import {
  getSettings,
  getSession as readSavedSession,
  saveSession as writeSavedSession,
  clearSession as clearSavedSessionStorage
} from '../storage/local.js';

function copyProfile(profile, selfId) {
  var out = {};
  var p = profile || {};
  for (var k in p) {
    if (Object.prototype.hasOwnProperty.call(p, k)) out[k] = p[k];
  }
  out.peerId = selfId;
  return out;
}

function normalizeRoomCode(code) {
  var raw = String(code || '').trim();
  var m = /^(?:nim-)?([A-Za-z0-9]{6})$/i.exec(raw);
  if (!m) return raw;
  return 'nim-' + m[1].toUpperCase();
}

function emptySession() {
  return {
    code: null, role: null, transport: null, room: null, game: null, bot: null,
    tournament: null, tournamentTransport: null, tournamentMatch: null,
    selfId: null, opponentId: null, payload: null, arcade: null,
    status: 'idle', error: null
  };
}

var current = emptySession();
var arcadeIdentity = null;
var reconnectTimer = null;
var reconnectDeadline = 0;
var rememberedPeers = {};

function rememberParticipants(list) {
  if (!Array.isArray(list)) return;
  var now = Date.now();
  for (var i = 0; i < list.length; i++) {
    var p = list[i];
    if (!p || typeof p.peerId !== 'string' || !p.peerId) continue;
    var pseudo = String(p.pseudo || t('common.player')).slice(0, 20);
    var score = Number.isFinite(p.score) ? p.score : CONFIG.SCORE_START;
    var sig = p.peerId + '|' + pseudo + '|' + score;
    var prev = rememberedPeers[p.peerId];
    if (prev && prev.sig === sig && now - prev.at < 60000) continue;
    rememberedPeers[p.peerId] = { sig: sig, at: now };
    upsertDirectory({
      peerId: String(p.peerId).slice(0, 32),
      pseudo: pseudo,
      score: score,
      lastSeen: now
    }).catch(function () {});
  }
}

export function getSession() { return current; }

function arcadeForced(profile) {
  var forced = forcedModeForScore(profile && profile.score);
  if (forced.mode) return { mode: forced.mode, jokerOff: ['HOST', 'GUEST'] };
  return { mode: null, jokerOff: [] };
}

function snapshotForStorage() {
  if (!current.game || !current.payload || !current.room) return null;
  var roomState = current.room.state();
  var peers = {};
  var raw = current.room.peers();
  for (var k in raw) {
    if (Object.prototype.hasOwnProperty.call(raw, k)) {
      peers[k] = {
        id: raw[k].id, role: raw[k].role, pseudo: raw[k].pseudo,
        avatar: raw[k].avatar, score: raw[k].score
      };
    }
  }
  return {
    code: current.code,
    role: current.role,
    selfId: current.selfId,
    opponentId: current.opponentId,
    payload: current.payload,
    snapshot: current.game.snapshot(),
    roomConfig: roomState.config,
    participants: roomState.participants,
    peers: peers,
    arcade: current.arcade,
    savedAt: Date.now()
  };
}

function persistSession() {
  if (!current.game || !current.payload || !current.room) return;
  if (current.role === 'SPECTATOR' || current.bot || current.tournamentMatch) return;
  var st = current.game.state();
  if (!st || !st.local) return;
  if (isTerminalStatus(st.local.status)) {
    clearSavedSessionStorage();
    return;
  }
  var rec = snapshotForStorage();
  if (rec) writeSavedSession(rec);
}

function isTerminalStatus(status) {
  return status === 'TERMINEE' || status === 'FORFAIT' || status === 'INVALIDEE' || status === 'ABANDON';
}

export function getResumableSession() {
  if (current.game || current.room || current.tournament) return null;
  var saved = readSavedSession();
  if (!saved || !saved.payload || !saved.snapshot) return null;
  if (isTerminalStatus(saved.snapshot.status)) return null;
  var age = Date.now() - (Number(saved.savedAt) || 0);
  var maxAge = saved.role === 'HOST' ? 3600000 : 300000;
  if (age > maxAge) return null;
  return saved;
}

export function discardSavedSession() {
  clearSavedSessionStorage();
}

export function createRoom(profile, options) {
  var opts = options || {};
  var code = opts.code || randomCode(CONFIG.PEER_PREFIX_ROOM, CONFIG.CODE_LEN_ROOM);
  var preserved = opts.keepTournament
    ? { tournament: current.tournament, tournamentTransport: current.tournamentTransport, tournamentMatch: current.tournamentMatch }
    : null;
  if (opts.keepTournament) closeMatchRoomOnly();

  var forced = opts.force || (opts.arcade ? arcadeForced(profile)
    : (typeof profile.forcedMode === 'string' ? { mode: profile.forcedMode, jokerOff: ['HOST'] } : { mode: null, jokerOff: [] }));

  var transport = openRoomPeer(code, {
    onStatus: function (s) { if (current.transport === transport) current.status = s; },
    onClose: function (peerId) { if (current.transport === transport) handlePeerClosed(peerId); }
  });
  if (transport.error) {
    current.error = transport.error;
    return { ok: false, reason: current.error };
  }

  current = emptySession();
  current.code = code;
  current.role = 'HOST';
  current.transport = transport;
  current.selfId = code;
  current.status = 'connecting';
  current.arcade = opts.arcade || null;
  if (preserved) {
    current.tournament = preserved.tournament;
    current.tournamentTransport = preserved.tournamentTransport;
    current.tournamentMatch = opts.matchId
      ? { matchId: opts.matchId, role: 'HOST', opponent: opts.opponent || null, submitted: false }
      : preserved.tournamentMatch;
  }
  current.room = createRoomController({
    transport: transport,
    code: code,
    role: 'HOST',
    profile: profile,
    heartbeat: true,
    forced: forced,
    arcade: !!opts.arcade,
    matchId: opts.matchId || null,
    onStart: onGameStart,
    onState: function () { handleRoomState(); },
    onReconnect: handleReconnect,
    getSnapshot: function () { return current.game ? current.game.snapshot() : null; }
  });
  return { ok: true, code: code };
}

export function joinRoom(code, profile, intent, options) {
  var opts = options || {};
  code = normalizeRoomCode(code);
  if (!isRoomCode(code)) return { ok: false, reason: 'INVALID_CODE' };
  var preserved = opts.keepTournament
    ? { tournament: current.tournament, tournamentTransport: current.tournamentTransport, tournamentMatch: current.tournamentMatch }
    : null;
  if (opts.keepTournament) closeMatchRoomOnly();

  var selfId = opts.selfId || randomCode(CONFIG.PEER_PREFIX_USER, CONFIG.CODE_LEN_USER);
  var transport = openGuestPeer(selfId, code, {
    onStatus: function (s) { if (current.transport === transport) current.status = s; },
    onClose: function (peerId) { if (current.transport === transport) handlePeerClosed(peerId); }
  });
  if (transport.error) {
    current.error = transport.error;
    return { ok: false, reason: current.error };
  }

  current = emptySession();
  current.code = code;
  current.role = intent === 'SPECTATE' ? 'SPECTATOR' : 'GUEST';
  current.transport = transport;
  current.selfId = selfId;
  current.opponentId = code;
  current.status = 'connecting';
  current.arcade = opts.arcade || null;
  if (preserved) {
    current.tournament = preserved.tournament;
    current.tournamentTransport = preserved.tournamentTransport;
    current.tournamentMatch = opts.matchId
      ? { matchId: opts.matchId, role: opts.matchRole || 'GUEST', opponent: opts.opponent || null, submitted: false }
      : preserved.tournamentMatch;
  }
  current.room = createRoomController({
    transport: transport,
    code: code,
    role: current.role,
    profile: profile,
    heartbeat: true,
    arcade: !!opts.arcade,
    matchId: opts.matchId || null,
    onStart: onGameStart,
    onState: function () { handleRoomState(); },
    onReconnect: handleReconnect
  });
  current.room.join(intent);
  return { ok: true, code: code };
}

function handleRoomState() {
  if (!current.room || !current.code) return;
  rememberParticipants(current.room.state().participants);
  emit('session:room', { code: current.code });
  var err = current.room.state().error;
  if (err) emit('session:roomError', { code: current.code, reason: err });
}

function onGameStart(payload, localState) {
  if (!current.room) return;
  current.payload = payload;
  var actualRole = current.room.state().role || current.role;
  current.role = actualRole;
  if (actualRole === 'HOST') {
    var peers = current.room.peers();
    var ids = Object.keys(peers);
    for (var i = 0; i < ids.length; i++) {
      if (peers[ids[i]].role === 'GUEST') current.opponentId = ids[i];
    }
  } else {
    current.opponentId = current.code;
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
    graceMs: payload.config ? payload.config.graceMs : undefined,
    getRtt: function () { return current.room && current.room.state().rttMs ? current.room.state().rttMs : 0; },
    autoEnabled: true,
    spectatorIds: current.role === 'HOST' ? spectatorIds : undefined
  });
  emit('session:gameStart', { payload: payload, role: current.role });
}

function handlePeerClosed(peerId) {
  if (!current.game || !current.room) return;
  if (current.role === 'SPECTATOR') return;
  if (current.role === 'HOST' && current.opponentId && peerId !== current.opponentId) return;
  if (current.role === 'GUEST' && peerId !== current.code) return;
  handlePeerLost();
}

function handlePeerLost() {
  if (!current.game || current.role === 'SPECTATOR') return;
  var st = current.game.state();
  if (isTerminalStatus(st.status)) return;
  if (st.status === 'EN_COURS') current.game.pauseForDisconnect();
  if (current.role === 'GUEST' && current.game.state().status === 'PAUSE') startReconnectLoop();
}

function stopReconnectLoop() {
  if (reconnectTimer !== null) clearInterval(reconnectTimer);
  reconnectTimer = null;
}

function startReconnectLoop() {
  stopReconnectLoop();
  var grace = current.payload && current.payload.config ? current.payload.config.graceMs : CONFIG.RECONNECT_MS;
  reconnectDeadline = Date.now() + grace;
  attemptReconnect();
  reconnectTimer = setInterval(function () {
    if (!current.game || current.game.state().status !== 'PAUSE') { stopReconnectLoop(); return; }
    if (Date.now() >= reconnectDeadline) { stopReconnectLoop(); return; }
    attemptReconnect();
  }, 1500);
}

function attemptReconnect() {
  if (!current.transport || !current.room) return;
  if (typeof current.transport.connect === 'function') current.transport.connect(current.code);
  current.room.join('RECONNECT');
}

function handleReconnect(from, info) {
  var data = info || {};
  if (data.host) {
    if (current.game && current.role === 'HOST' && current.game.state().status === 'PAUSE' &&
        current.game.state().pauseWho === 'GUEST') {
      current.game.resume();
      emit('session:resumed', { code: current.code });
    }
    return;
  }
  var snap = data.snapshot;
  if (!snap) return;
  if (current.game && current.game.state().game === snap.game) {
    if (current.role !== 'SPECTATOR') current.game.applySnapshot(snap);
  } else if (current.payload) {
    restoreGameFromSnapshot(snap, current.payload, false);
  }
  stopReconnectLoop();
  emit('session:reconnected', { code: current.code });
}

function restoreGameFromSnapshot(snap, payload, emitStart) {
  if (current.game) current.game.destroy();
  var spectatorIds = function () {
    if (!current.room) return [];
    var peers = current.room.peers();
    var out = [];
    for (var k in peers) {
      if (Object.prototype.hasOwnProperty.call(peers, k) && peers[k].role === 'SPECTATOR') out.push(k);
    }
    return out;
  };
  current.game = createGameController({
    transport: current.transport,
    code: current.code,
    role: current.role,
    selfId: current.selfId,
    opponentId: current.opponentId,
    seed: payload.seed,
    gameId: payload.game,
    snapshot: snap,
    moveMs: payload.config ? payload.config.moveMs : undefined,
    graceMs: payload.config ? payload.config.graceMs : undefined,
    getRtt: function () { return current.room && current.room.state().rttMs ? current.room.state().rttMs : 0; },
    autoEnabled: true,
    spectatorIds: current.role === 'HOST' ? spectatorIds : undefined
  });
  if (emitStart) emit('session:gameStart', { payload: payload, role: current.role });
}

export function resumeSession(profile) {
  var saved = readSavedSession();
  if (!saved || !saved.payload || !saved.snapshot) return { ok: false, reason: 'NO_SESSION' };
  stopReconnectLoop();
  var p = profile || {};
  if (saved.role === 'HOST') {
    var roomCode = saved.code;
    var transport = openRoomPeer(roomCode, {
      onStatus: function (s) { if (current.transport === transport) current.status = s; },
      onClose: function (peerId) { if (current.transport === transport) handlePeerClosed(peerId); }
    });
    if (transport.error) return { ok: false, reason: transport.error };
    var grace = saved.payload.config ? saved.payload.config.graceMs : CONFIG.RECONNECT_MS;
    var snap = saved.snapshot;
    var stateCopy = {};
    for (var key in snap.state) {
      if (Object.prototype.hasOwnProperty.call(snap.state, key)) stateCopy[key] = snap.state[key];
    }
    stateCopy.status = 'PAUSE';
    var restoredSnapshot = {
      game: snap.game, seed: snap.seed, state: stateCopy, events: snap.events.slice(),
      lastHash: snap.lastHash, status: 'PAUSE', winner: snap.winner,
      pauseDeadline: Date.now() + grace, pauseWho: 'GUEST',
      pauseReason: 'DISCONNECT', pauseSource: 'local',
      turnRemainingMs: snap.turnRemainingMs, moveMs: snap.moveMs
    };
    current = emptySession();
    current.code = roomCode;
    current.role = 'HOST';
    current.transport = transport;
    current.selfId = saved.selfId || roomCode;
    current.opponentId = saved.opponentId || null;
    current.payload = saved.payload;
    current.arcade = saved.arcade || null;
    current.status = 'connecting';
    var restoreGame = {
      payload: saved.payload,
      state: stateCopy,
      hash: saved.snapshot.lastHash,
      acked: true
    };
    current.room = createRoomController({
      transport: transport,
      code: roomCode,
      role: 'HOST',
      profile: p,
      heartbeat: true,
      forced: saved.payload.forced || { mode: null, jokerOff: [] },
      arcade: !!saved.arcade,
      onStart: onGameStart,
      onState: function () { handleRoomState(); },
      onReconnect: handleReconnect,
      getSnapshot: function () { return current.game ? current.game.snapshot() : null; },
      restore: {
        config: saved.roomConfig,
        status: 'RUNNING',
        gameId: saved.payload.game,
        game: restoreGame,
        peers: saved.peers,
        guestId: saved.opponentId,
        participants: saved.participants,
        forced: saved.payload.forced,
        arcade: saved.arcade
      }
    });
    restoreGameFromSnapshot(restoredSnapshot, saved.payload, true);
    return { ok: true, code: roomCode, role: 'HOST' };
  }

  var guestId = saved.selfId;
  var guestTransport = openGuestPeer(guestId, saved.code, {
    onStatus: function (s) { if (current.transport === guestTransport) current.status = s; },
    onClose: function (peerId) { if (current.transport === guestTransport) handlePeerClosed(peerId); }
  });
  if (guestTransport.error) return { ok: false, reason: guestTransport.error };
  current = emptySession();
  current.code = saved.code;
  current.role = 'GUEST';
  current.transport = guestTransport;
  current.selfId = guestId;
  current.opponentId = saved.code;
  current.payload = saved.payload;
  current.arcade = saved.arcade || null;
  current.status = 'connecting';
  current.room = createRoomController({
    transport: guestTransport,
    code: saved.code,
    role: 'GUEST',
    profile: p,
    heartbeat: true,
    arcade: !!saved.arcade,
    onStart: onGameStart,
    onState: function () { handleRoomState(); },
    onReconnect: handleReconnect
  });
  var guestState = {};
  for (var gk in saved.snapshot.state) {
    if (Object.prototype.hasOwnProperty.call(saved.snapshot.state, gk)) guestState[gk] = saved.snapshot.state[gk];
  }
  guestState.status = 'PAUSE';
  var guestSnapshot = {
    game: saved.snapshot.game, seed: saved.snapshot.seed, state: guestState,
    events: saved.snapshot.events.slice(), lastHash: saved.snapshot.lastHash,
    status: 'PAUSE', winner: saved.snapshot.winner,
    pauseDeadline: null, pauseWho: 'HOST',
    pauseReason: 'DISCONNECT', pauseSource: 'remote',
    turnRemainingMs: saved.snapshot.turnRemainingMs, moveMs: saved.snapshot.moveMs
  };
  restoreGameFromSnapshot(guestSnapshot, saved.payload, true);
  current.room.join('RECONNECT');
  return { ok: true, code: saved.code, role: 'GUEST' };
}

function closeMatchRoomOnly() {
  stopReconnectLoop();
  if (current.bot) current.bot.stop();
  if (current.game) current.game.destroy();
  if (current.room) {
    current.room.leave();
    current.room.close();
  }
  if (current.transport && current.transport !== current.tournamentTransport) {
    current.transport.close();
  }
  current.bot = null;
  current.game = null;
  current.room = null;
  current.transport = null;
  current.payload = null;
}

export function closeSession() {
  stopReconnectLoop();
  clearSavedSessionStorage();
  closeArcadeIdentity();
  if (current.tournament) current.tournament.leave();
  if (current.bot) current.bot.stop();
  if (current.game) current.game.destroy();
  if (current.room) {
    current.room.leave();
    current.room.close();
  }
  if (current.transport && current.transport !== current.tournamentTransport) {
    current.transport.close();
  }
  if (current.tournamentTransport) current.tournamentTransport.close();
  current = emptySession();
}

export function startBotGame(profile, options) {
  var o = options || {};
  var code = randomCode(CONFIG.PEER_PREFIX_ROOM, CONFIG.CODE_LEN_ROOM);
  var gameId = 'G-' + randomHex(4);
  var seed = randomHex(16);
  var forced = o.forced || arcadeForced(profile);
  var setup = generateGame(seed);
  if (forced.mode) setup.mode = forced.mode;
  var local = createInitialState({ gameId: gameId, setup: setup, jokerOff: forced.jokerOff || [] });
  local.prevHash = seedPrefix(seed);
  var moveMs = o.moveMs || CONFIG.MOVE_MS;
  var payload = {
    game: gameId,
    seed: seed,
    board: setup.lignes,
    mode: setup.mode,
    first: setup.first,
    config: { moveMs: moveMs, graceMs: CONFIG.RECONNECT_MS },
    forced: forced.mode ? forced : null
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

  current = emptySession();
  current.code = code;
  current.role = 'HOST';
  current.transport = transport;
  current.bot = bot;
  current.selfId = (profile && profile.peerId) || 'u-LOCAL';
  current.opponentId = botId;
  current.payload = payload;
  current.arcade = o.arcade || null;
  current.status = 'open';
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
  return { ok: true, code: code, gameId: gameId, forced: forced };
}

export function openArcadeIdentity(profile) {
  if (arcadeIdentity) {
    arcadeIdentity.close();
    arcadeIdentity = null;
  }
  var p = profile || {};
  if (!p.peerId) return null;
  var tr = openIdentityPeer(p.peerId, {});
  if (!tr || tr.error) return null;
  arcadeIdentity = tr;
  upsertDirectory({
    peerId: p.peerId,
    pseudo: p.pseudo || t('common.player'),
    score: Number.isFinite(p.score) ? p.score : CONFIG.SCORE_START,
    lastSeen: Date.now()
  }).catch(function () {});
  return tr;
}

export function closeArcadeIdentity() {
  if (arcadeIdentity) {
    arcadeIdentity.close();
    arcadeIdentity = null;
  }
}

export function acceptArcadeChallenge(profile) {
  return createRoom(profile, { arcade: true });
}

export function joinArcadeRoom(code, profile) {
  return joinRoom(code, profile, 'JOIN', { arcade: true });
}

export function newGameId() {
  return 'G-' + randomHex(4);
}

export function createTournament(profile, size) {
  var code = randomCode(CONFIG.PEER_PREFIX_TOURNAMENT, CONFIG.CODE_LEN_ROOM);
  var transport = openRoomPeer(code, {
    onStatus: function (s) { if (current.transport === transport) current.status = s; }
  });
  if (transport.error) {
    current.error = transport.error;
    return { ok: false, reason: current.error };
  }
  if (current.game) current.game.destroy();
  if (current.room) { current.room.leave(); current.room.close(); }
  if (current.transport && current.transport !== transport) current.transport.close();
  var ctrl = createTournamentController({
    transport: transport,
    code: code,
    role: 'HOST',
    profile: profile,
    size: size,
    onState: function () { emit('session:tournament', { code: code }); },
    onAssign: function (a) { emit('session:tournamentAssign', { code: code, assignment: a }); },
    onMatchStart: function (info) { emit('session:tournamentMatchStart', { code: code, matchId: info.matchId, roomCode: info.code, role: info.role }); },
    onResult: function (info) { emit('session:tournamentResult', { code: code, result: info || {} }); },
    onFinished: function (info) { emit('session:tournamentFinished', info || {}); }
  });
  installTournamentHandler(ctrl, transport);
  current = emptySession();
  current.code = code;
  current.role = 'HOST';
  current.transport = transport;
  current.tournamentTransport = transport;
  current.tournament = ctrl;
  current.selfId = code;
  current.status = 'connecting';
  return { ok: true, code: code };
}

export function joinTournament(code, profile) {
  var match = /^tnm-([A-Za-z0-9]{6})$/i.exec(String(code || '').trim());
  if (!match) {
    return { ok: false, reason: 'INVALID_CODE' };
  }
  code = 'tnm-' + match[1].toUpperCase();
  var selfId = randomCode(CONFIG.PEER_PREFIX_USER, CONFIG.CODE_LEN_USER);
  var transport = openGuestPeer(selfId, code, {
    onStatus: function (s) { if (current.transport === transport) current.status = s; }
  });
  if (transport.error) {
    current.error = transport.error;
    return { ok: false, reason: current.error };
  }
  if (current.game) current.game.destroy();
  if (current.room) { current.room.leave(); current.room.close(); }
  if (current.transport && current.transport !== transport) current.transport.close();
  var ctrl = createTournamentController({
    transport: transport,
    code: code,
    role: 'PLAYER',
    profile: copyProfile(profile, selfId),
    onState: function () { emit('session:tournament', { code: code }); },
    onAssign: function (a) { emit('session:tournamentAssign', { code: code, assignment: a }); },
    onMatchStart: function (info) { emit('session:tournamentMatchStart', { code: code, matchId: info.matchId, roomCode: info.code, role: info.role }); },
    onResult: function (info) { emit('session:tournamentResult', { code: code, result: info || {} }); },
    onRefused: function (reason) { if (reason) emit('session:tournamentRefused', { reason: reason }); },
    onFinished: function (info) { emit('session:tournamentFinished', info || {}); }
  });
  installTournamentHandler(ctrl, transport);
  current = emptySession();
  current.code = code;
  current.role = 'PLAYER';
  current.transport = transport;
  current.tournamentTransport = transport;
  current.tournament = ctrl;
  current.selfId = selfId;
  current.status = 'connecting';
  ctrl.join();
  return { ok: true, code: code };
}

export function openTournamentMatchRoom(profile, matchId) {
  if (!current.tournament) return { ok: false, reason: 'NO_TOURNAMENT' };
  var st = current.tournament.state();
  var assignment = st.assignment && st.assignment.matchId === matchId ? st.assignment : null;
  if (!assignment) return { ok: false, reason: 'NO_MATCH' };
  var res = createRoom(profile, {
    keepTournament: true,
    matchId: matchId,
    opponent: assignment.opponent
  });
  if (!res.ok) return res;
  if (current.tournamentMatch) current.tournamentMatch.role = 'HOST';
  if (current.tournament && typeof current.tournament.announceMatchRoom === 'function') {
    current.tournament.announceMatchRoom(matchId, res.code);
  }
  return res;
}

export function joinTournamentMatchRoom(profile, matchId, code, role) {
  if (!current.tournament) return { ok: false, reason: 'NO_TOURNAMENT' };
  var st = current.tournament.state();
  var assignment = st.assignment && st.assignment.matchId === matchId ? st.assignment : null;
  var res = joinRoom(code, profile, 'JOIN', {
    keepTournament: true,
    matchId: matchId,
    matchRole: role || (assignment && assignment.role) || 'GUEST',
    opponent: assignment ? assignment.opponent : null
  });
  if (!res.ok) return res;
  if (current.tournamentMatch) current.tournamentMatch.role = role || (assignment && assignment.role) || 'GUEST';
  return res;
}

// Persistance de la partie en cours et reprise après rechargement.
on('game:state', function (evt) {
  var detail = (evt && evt.detail) || {};
  if (!current.game || detail.game !== current.game.state().game) return;
  if (detail.state && isTerminalStatus(detail.state.status)) {
    clearSavedSessionStorage();
    return;
  }
  persistSession();
});

on('game:pause', function (evt) {
  var detail = (evt && evt.detail) || {};
  if (detail.code === current.code) persistSession();
});

on('net:peerLost', function (evt) {
  var detail = (evt && evt.detail) || {};
  if (!current.room || detail.code !== current.code) return;
  handlePeerLost();
});

on('session:result', function (evt) {
  var detail = (evt && evt.detail) || {};
  if (!detail.game) return;
  if (!current.tournament || !current.tournamentMatch) return;
  if (current.tournamentMatch.submitted) return;
  current.tournamentMatch.submitted = true;
  current.tournament.sendResult(current.tournamentMatch.matchId, detail.game);
  emit('session:tournamentResultSent', { matchId: current.tournamentMatch.matchId });
});

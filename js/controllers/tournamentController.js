import { t } from '../app/i18n.js';
import { CONFIG } from '../app/config.js';
import { envelope } from '../network/protocol.js';
import { buildBracket, advance, matchesToPlay } from '../domain/bracket.js';
import { verifyReplay } from '../domain/replayFormat.js';

export var STATUS = { OPEN: 'OPEN', STARTED: 'STARTED', FINISHED: 'FINISHED' };

export function createTournamentController(options) {
  var o = options || {};
  var transport = o.transport;
  var code = o.code;
  var role = o.role;
  var profile = o.profile || {};
  var size = normalizeSize(o.size);
  var onState = o.onState || function () {};
  var onAssign = o.onAssign || function () {};
  var onMatchStart = o.onMatchStart || function () {};
  var onFinished = o.onFinished || function () {};
  var onRefused = o.onRefused || function () {};
  var onResult = o.onResult || function () {};
  var seq = 0;
  var myId = profile.peerId || '';
  var finishedNotified = false;

  var state = {
    code: code,
    role: role,
    peerId: myId,
    status: role === 'HOST' ? STATUS.OPEN : STATUS.OPEN,
    size: size,
    participants: [],
    version: 0,
    bracket: null,
    rooms: {},
    results: {},
    litige: [],
    assignment: null,
    error: null
  };

  function send(type, payload, to) {
    if (!transport) return false;
    var msg = envelope(type, payload, code, null, ++seq);
    return transport.send(to || code, msg);
  }

  function publish() {
    if (role === 'HOST') state.version += 1;
    onState(state);
  }

  function broadcast() {
    var list = state.participants;
    for (var i = 0; i < list.length; i++) {
      send('T_STATE', snapshot(), list[i].peerId);
    }
  }

  function snapshot() {
    return {
      code: code,
      status: state.status,
      size: state.size,
      participants: state.participants,
      version: state.version,
      bracket: state.bracket,
      rooms: state.rooms,
      litige: state.litige
    };
  }

  // ---------- Hôte ----------

  function register(from, p) {
    if (role !== 'HOST') return;
    var peerId = from;
    var existing = find(peerId);

    if (state.status !== STATUS.OPEN) {
      send('T_REFUSED', { reason: 'STARTED' }, from);
      return;
    }
    if (!existing && state.participants.length >= state.size) {
      send('T_REFUSED', { reason: 'FULL' }, from);
      return;
    }
    if (!existing) {
      state.participants.push({
        peerId: String(peerId).slice(0, 32),
        pseudo: String(p.pseudo || t('common.player')).slice(0, 20),
        score: Number.isFinite(p.score) ? p.score : CONFIG.SCORE_START,
        connected: true
      });
    } else {
      existing.connected = true;
    }

    send('T_WELCOME', {
      code: code,
      slot: state.participants.length,
      size: state.size,
      you: peerId
    }, from);
    publish();
    broadcast();
  }

  function assignRound(roundIndex) {
    var matches = state.bracket.rounds[roundIndex];
    for (var i = 0; i < matches.length; i++) {
      var m = matches[i];
      if (!m.a || !m.b || m.winner) continue;
      m.status = 'EN_COURS';
      send('T_MATCH_ASSIGN', { matchId: m.id, role: 'HOST', opponent: m.b.pseudo }, m.a.peerId);
      send('T_MATCH_ASSIGN', { matchId: m.id, role: 'GUEST', opponent: m.a.pseudo }, m.b.peerId);
    }
  }

  function start() {
    if (role !== 'HOST') return { ok: false, reason: 'NOT_HOST' };
    if (state.status !== STATUS.OPEN) return { ok: false, reason: 'ALREADY_STARTED' };
    if (state.participants.length !== state.size) return { ok: false, reason: 'NOT_FULL' };

    var built = buildBracket(state.size, state.participants);
    if (!built.ok) return { ok: false, reason: built.reason };
    state.bracket = built.bracket;
    state.status = STATUS.STARTED;
    finishedNotified = false;
    assignRound(0);
    publish();
    broadcast();
    return { ok: true };
  }

  function matchInfo(matchId) {
    var rounds = state.bracket ? state.bracket.rounds : [];
    for (var r = 0; r < rounds.length; r++) {
      for (var i = 0; i < rounds[r].length; i++) {
        if (rounds[r][i].id === matchId) return { match: rounds[r][i], round: r };
      }
    }
    return null;
  }

  function peerOfSlot(match, slot) {
    return match[slot] ? match[slot].peerId : null;
  }

  function onMatchRoom(from, p) {
    if (role !== 'HOST') return;
    var info = matchInfo(p.matchId);
    if (!info) return;
    var match = info.match;
    if (match.winner || match.status !== 'EN_COURS') return;
    if (!match.a || from !== match.a.peerId) return;
    if (!/^nim-[A-Z0-9]{6}$/.test(String(p.code || ''))) return;
    state.rooms[p.matchId] = String(p.code);
    if (match.b) send('T_MATCH_START', { matchId: p.matchId, code: p.code }, match.b.peerId);
    publish();
    broadcast();
  }

  function announceMatchRoom(matchId, roomCode) {
    if (role === 'HOST') return false;
    if (!/^nim-[A-Z0-9]{6}$/.test(String(roomCode || ''))) return false;
    return send('T_MATCH_ROOM', { matchId: matchId, code: roomCode });
  }

  function podiumOf(bracket) {
    if (!bracket || !bracket.rounds || !bracket.rounds.length) return null;
    var finalRound = bracket.rounds[bracket.rounds.length - 1];
    var finalMatch = finalRound && finalRound[0];
    var champion = bracket.champion || null;
    var runnerUp = null;
    if (finalMatch && finalMatch.winner) {
      runnerUp = finalMatch.winner.peerId === (finalMatch.a && finalMatch.a.peerId)
        ? finalMatch.b : finalMatch.a;
    }
    var semifinalists = [];
    if (bracket.rounds.length >= 2) {
      var semis = bracket.rounds[bracket.rounds.length - 2];
      for (var i = 0; i < semis.length; i++) {
        var sm = semis[i];
        if (!sm.winner) continue;
        var loser = sm.winner.peerId === (sm.a && sm.a.peerId) ? sm.b : sm.a;
        if (loser) semifinalists.push(loser);
      }
    }
    return { champion: champion, runnerUp: runnerUp, semifinalists: semifinalists };
  }

  function finishIfNeeded() {
    if (state.status !== STATUS.FINISHED || finishedNotified) return;
    finishedNotified = true;
    var podium = podiumOf(state.bracket);
    var list = state.participants;
    for (var i = 0; i < list.length; i++) {
      send('T_FINISHED', { champion: state.bracket.champion, podium: podium }, list[i].peerId);
    }
    onFinished({ champion: state.bracket.champion, podium: podium });
  }

  function applyWinner(matchId, info, winnerPeer) {
    var res = advance(state.bracket, matchId, winnerPeer);
    if (!res.ok) return res;
    var nextRound = info.round + 1;
    if (nextRound < state.bracket.rounds.length) {
      assignRound(nextRound);
    } else {
      state.status = STATUS.FINISHED;
    }
    var idx = state.litige.indexOf(matchId);
    if (idx !== -1) state.litige.splice(idx, 1);
    return { ok: true };
  }

  function submitResult(from, p) {
    if (role !== 'HOST') return Promise.resolve({ ok: false, reason: 'NOT_HOST' });
    var info = matchInfo(p.matchId);
    if (!info) return Promise.resolve({ ok: false, reason: 'MATCH_NOT_FOUND' });
    var match = info.match;
    if (!match.a || !match.b) return Promise.resolve({ ok: false, reason: 'SLOT_EMPTY' });
    if (from !== match.a.peerId && from !== match.b.peerId) {
      return Promise.resolve({ ok: false, reason: 'NOT_PLAYER' });
    }
    if (match.winner) return Promise.resolve({ ok: false, reason: 'ALREADY_SET' });

    var game = p.game;
    return verifyReplay(game).then(function (check) {
      if (!check.ok) {
        if (state.litige.indexOf(p.matchId) === -1) state.litige.push(p.matchId);
        publish();
        broadcast();
        onResult({ matchId: p.matchId, litige: true, reason: check.reason });
        return { ok: false, reason: check.reason };
      }
      if (!check.winner) {
        if (state.litige.indexOf(p.matchId) === -1) state.litige.push(p.matchId);
        publish();
        broadcast();
        onResult({ matchId: p.matchId, litige: true, reason: 'NO_WINNER' });
        return { ok: false, reason: 'NO_WINNER' };
      }

      var winnerRole = check.winner === 'HOST' ? 'HOST' : 'GUEST';
      var winnerPeer = peerOfSlot(match, winnerRole === 'HOST' ? 'a' : 'b');
      var applied = applyWinner(p.matchId, info, winnerPeer);
      if (!applied.ok) return { ok: false, reason: applied.reason };
      state.results[p.matchId] = { winnerRole: winnerRole, winnerPeer: winnerPeer };

      publish();
      broadcast();
      onResult({ matchId: p.matchId, winnerPeer: winnerPeer, litige: false });
      finishIfNeeded();
      return { ok: true, winnerPeer: winnerPeer };
    });
  }

  function arbitrate(matchId, slot) {
    if (role !== 'HOST') return { ok: false, reason: 'NOT_HOST' };
    var info = matchInfo(matchId);
    if (!info) return { ok: false, reason: 'MATCH_NOT_FOUND' };
    var match = info.match;
    if (match.winner) return { ok: false, reason: 'ALREADY_SET' };
    if (!match.a || !match.b) return { ok: false, reason: 'SLOT_EMPTY' };
    if (slot !== 'a' && slot !== 'b') return { ok: false, reason: 'BAD_SLOT' };
    var winner = match[slot];
    var applied = applyWinner(matchId, info, winner.peerId);
    if (!applied.ok) return applied;
    state.results[matchId] = { winnerRole: slot === 'a' ? 'HOST' : 'GUEST', winnerPeer: winner.peerId, arbitrated: true };
    publish();
    broadcast();
    onResult({ matchId: matchId, winnerPeer: winner.peerId, litige: false, arbitrated: true });
    finishIfNeeded();
    return { ok: true, winnerPeer: winner.peerId };
  }

  function reopenMatch(matchId) {
    if (role !== 'HOST') return { ok: false, reason: 'NOT_HOST' };
    var info = matchInfo(matchId);
    if (!info) return { ok: false, reason: 'MATCH_NOT_FOUND' };
    var match = info.match;
    if (match.winner) return { ok: false, reason: 'ALREADY_SET' };
    if (!match.a || !match.b) return { ok: false, reason: 'SLOT_EMPTY' };
    var idx = state.litige.indexOf(matchId);
    if (idx !== -1) state.litige.splice(idx, 1);
    delete state.rooms[matchId];
    delete state.results[matchId];
    match.status = 'EN_COURS';
    send('T_MATCH_ASSIGN', { matchId: match.id, role: 'HOST', opponent: match.b.pseudo }, match.a.peerId);
    send('T_MATCH_ASSIGN', { matchId: match.id, role: 'GUEST', opponent: match.a.pseudo }, match.b.peerId);
    publish();
    broadcast();
    return { ok: true };
  }

  function pendingMatches() {
    return matchesToPlay(state.bracket || { rounds: [] });
  }

  // ---------- Joueur ----------

  function join() {
    if (role !== 'HOST' && transport) {
      send('T_HELLO', { peerId: myId, pseudo: profile.pseudo || t('common.player'), score: profile.score || CONFIG.SCORE_START });
    }
    return { ok: true };
  }

  function leave() {
    if (role === 'HOST') {
      state.status = STATUS.OPEN;
      publish();
    } else {
      send('T_LEAVE', { peerId: myId });
    }
  }

  // ---------- Réception ----------

  function handle(from, msg) {
    if (!msg || msg.room !== code) return;
    var p = msg.p || {};

    if (msg.t === 'T_HELLO') { register(from, p); return; }

    if (msg.t === 'T_WELCOME') {
      state.status = p.status || state.status;
      myId = p.you || myId;
      state.peerId = myId;
      state.error = null;
      onRefused(null);
      publish();
      return;
    }

    if (msg.t === 'T_REFUSED') {
      state.error = p.reason || 'REFUSED';
      onRefused(state.error);
      onState(state);
      return;
    }

    if (msg.t === 'T_STATE') {
      if (role !== 'HOST' && Number.isFinite(p.version) && p.version >= state.version) {
        state.status = p.status;
        state.size = p.size;
        state.participants = p.participants || state.participants;
        state.bracket = p.bracket || state.bracket;
        state.rooms = p.rooms || state.rooms;
        state.litige = p.litige || state.litige;
        state.version = p.version;
        publish();
        if (state.status === STATUS.FINISHED && !finishedNotified) {
          finishedNotified = true;
          onFinished({ champion: state.bracket && state.bracket.champion, podium: podiumOf(state.bracket) });
        }
      }
      return;
    }

    if (msg.t === 'T_MATCH_ASSIGN') {
      if (p.peerId && p.peerId !== myId) return;
      state.assignment = { matchId: p.matchId, role: p.role, opponent: p.opponent };
      onAssign(state.assignment);
      publish();
      return;
    }

    if (msg.t === 'T_MATCH_START') {
      if (state.assignment && state.assignment.matchId === p.matchId) {
        state.rooms[p.matchId] = p.code;
        onMatchStart({ matchId: p.matchId, code: p.code, role: state.assignment.role });
        publish();
      }
      return;
    }

    if (msg.t === 'T_MATCH_RESULT') {
      if (role === 'HOST') return submitResult(from, p);
      return;
    }

    if (msg.t === 'T_FINISHED') {
      state.status = STATUS.FINISHED;
      var podium = p.podium || podiumOf(state.bracket);
      if (!finishedNotified) {
        finishedNotified = true;
        onFinished({ champion: p.champion || (state.bracket && state.bracket.champion), podium: podium });
      }
      publish();
      return;
    }

    if (msg.t === 'T_LEAVE') {
      if (role !== 'HOST') return;
      var target = find(from);
      if (target) {
        if (state.status === STATUS.OPEN) {
          var pos = state.participants.indexOf(target);
          if (pos !== -1) state.participants.splice(pos, 1);
        } else {
          target.connected = false;
        }
      }
      publish();
      broadcast();
      return;
    }
  }

  function find(peerId) {
    for (var i = 0; i < state.participants.length; i++) {
      if (state.participants[i].peerId === peerId) return state.participants[i];
    }
    return null;
  }

  function sendResult(matchId, game) {
    return send('T_MATCH_RESULT', { matchId: matchId, game: game });
  }

  return {
    state: function () { return state; },
    receive: handle,
    setSize: function (n) {
      if (state.status !== STATUS.OPEN) return false;
      size = normalizeSize(n);
      state.size = size;
      publish();
      return true;
    },
    start: start,
    join: join,
    leave: leave,
    sendResult: sendResult,
    onMatchRoom: onMatchRoom,
    announceMatchRoom: announceMatchRoom,
    arbitrate: arbitrate,
    reopenMatch: reopenMatch,
    podium: function () { return podiumOf(state.bracket); },
    pendingMatches: pendingMatches,
    destroy: function () {
      if (transport && transport.onMessage) transport.onMessage(null);
    }
  };
}

export function installTournamentHandler(controller, transport) {
  if (!transport || !transport.onMessage) return;
  transport.onMessage(function (from, msg) {
    if (msg && msg.t === 'T_MATCH_ROOM') controller.onMatchRoom(from, msg.p || {});
    else controller.receive(from, msg);
  });
}

function normalizeSize(n) {
  return n === 8 || n === 16 ? n : 4;
}

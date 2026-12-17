/**
 * Protocole applicatif (archi §7). Enveloppe et validation simple.
 * L'identité du pair vient de conn.peer (jamais du message).
 */
import { CONFIG } from '../app/config.js';

export var TYPES = [
  'HELLO', 'WELCOME', 'REFUSED', 'ROOM_UPDATE', 'CONFIG_UPDATE', 'LEAVE', 'ROOM_CLOSED',
  'PING', 'PONG',
  'START_COMMIT', 'START_SEED', 'START_REVEAL', 'GAME_START', 'GAME_START_ACK',
  'EVENT', 'EVENT_ACK', 'EVENT_REJECT', 'RELAY_EVENT', 'SUSPECT_WARNING',
  'GAME_INVALIDATED', 'RESIGN', 'GAME_END', 'REMATCH',
  'PAUSE', 'RESUME', 'SYNC_REQUEST', 'SYNC_RESPONSE', 'FORFEIT',
  'T_HELLO', 'T_WELCOME', 'T_REFUSED', 'T_STATE', 'T_MATCH_ASSIGN', 'T_MATCH_ROOM',
  'T_MATCH_START', 'T_MATCH_RESULT', 'T_LEAVE', 'T_FINISHED',
  'A_CHALLENGE', 'A_ACCEPT', 'A_DECLINE', 'DIR_SHARE', 'CHAT'
];

export function envelope(type, payload, room, game, seq) {
  var msg = {
    v: CONFIG.PROTOCOL_V,
    t: type,
    room: room || null,
    game: game || null,
    seq: seq || 0,
    ts: Date.now(),
    p: payload || {}
  };
  if (!msg.room) delete msg.room;
  if (!msg.game) delete msg.game;
  return msg;
}

export function validateEnvelope(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, reason: 'NOT_OBJECT' };
  }
  if (obj.v !== CONFIG.PROTOCOL_V) return { ok: false, reason: 'VERSION' };
  if (!TYPES.includes(obj.t)) return { ok: false, reason: 'UNKNOWN_TYPE' };
  if (!obj.p || typeof obj.p !== 'object' || Array.isArray(obj.p)) {
    return { ok: false, reason: 'INVALID_PAYLOAD' };
  }
  if (obj.seq !== undefined && !Number.isInteger(obj.seq)) {
    return { ok: false, reason: 'INVALID_SEQ' };
  }
  if (obj.room !== undefined && typeof obj.room !== 'string') {
    return { ok: false, reason: 'INVALID_ROOM' };
  }
  if (obj.game !== undefined && typeof obj.game !== 'string') {
    return { ok: false, reason: 'INVALID_GAME' };
  }
  return { ok: true };
}

export function byteLength(obj) {
  return new Blob([JSON.stringify(obj)]).size;
}

export function parseMessage(raw) {
  var obj;
  try {
    obj = JSON.parse(raw);
  } catch (e) {
    return { ok: false, reason: 'BAD_JSON' };
  }
  var check = validateEnvelope(obj);
  if (!check.ok) return check;
  if (byteLength(obj) > CONFIG.MSG_MAX_BYTES) {
    return { ok: false, reason: 'TOO_BIG' };
  }
  return { ok: true, message: obj };
}

export function serializeMessage(obj) {
  return JSON.stringify(obj);
}

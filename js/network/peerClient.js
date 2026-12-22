// Seul endroit qui utilise PeerJS (pas d'appel WebRTC direct).
import { CONFIG } from '../app/config.js';

export function randomCode(prefix, length) {
  var out = '';
  var alphabet = CONFIG.CODE_ALPHABET;
  for (var i = 0; i < length; i++) {
    out += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }
  return prefix + out;
}

export function randomHex(byteLength) {
  var bytes = new Uint8Array(byteLength);
  if (globalThis.crypto && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (var j = 0; j < bytes.length; j++) bytes[j] = Math.floor(Math.random() * 256);
  }
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var h = bytes[i].toString(16);
    out += h.length < 2 ? '0' + h : h;
  }
  return out.toUpperCase();
}

export function isRoomCode(code) {
  return /^nim-[A-Z0-9]{6}$/.test(String(code || ''));
}

export function isTournamentCode(code) {
  return /^tnm-[A-Z0-9]{6}$/.test(String(code || ''));
}

function peerOptions() {
  return {
    debug: CONFIG.PEER_DEBUG,
    config: { iceServers: CONFIG.ICE_SERVERS }
  };
}

function wrapPeer(peer, opts) {
  var options = opts || {};
  var connections = {};
  // File d'attente : le premier HELLO part avant que la connexion WebRTC ne s'ouvre.
  var pending = {};
  var PENDING_MAX = 64;

  function flush(peerId) {
    var queue = pending[peerId];
    if (!queue) return;
    delete pending[peerId];
    for (var i = 0; i < queue.length; i++) sendRaw(peerId, queue[i]);
  }

  function sendRaw(peerId, serialized) {
    var conn = connections[peerId];
    if (conn && conn.open) {
      conn.send(serialized);
      return true;
    }
    return false;
  }

  function track(conn) {
    connections[conn.peer] = conn;
    conn.on('data', function (data) {
      if (options.onMessage) options.onMessage(conn.peer, parse(data));
    });
    conn.on('open', function () {
      flush(conn.peer);
      if (options.onConnection) options.onConnection(conn);
    });
    conn.on('close', function () {
      delete connections[conn.peer];
      if (options.onClose) options.onClose(conn.peer);
    });
    conn.on('error', function () {
      delete connections[conn.peer];
      if (options.onClose) options.onClose(conn.peer);
    });
    if (conn.open) flush(conn.peer);
  }

  if (options.incoming !== false) {
    peer.on('connection', track);
  }

  return {
    peer: peer,
    id: peer.id,
    open: function () { return Promise.resolve(); },
    send: function (toPeerId, message) {
      var serialized = serialize(message);
      if (sendRaw(toPeerId, serialized)) return true;
      var queue = pending[toPeerId] || (pending[toPeerId] = []);
      if (queue.length >= PENDING_MAX) queue.shift();
      queue.push(serialized);
      return true;
    },
    connections: connections,
    onMessage: function (cb) { options.onMessage = cb; },
    onStatus: function (cb) {
      peer.on('open', function () { cb('open'); });
      peer.on('disconnected', function () { cb('reconnecting'); });
      peer.on('close', function () { cb('closed'); });
      peer.on('error', function (err) { cb('error:' + err.type); });
    },
    connect: function (target) {
      var existing = connections[target];
      if (existing) return existing;
      var conn = peer.connect(target, { reliable: true });
      track(conn);
      return conn;
    },
    connected: function (target) {
      return !!(connections[target] && connections[target].open);
    },
    close: function () { peer.destroy(); }
  };
}

function available() {
  return typeof Peer !== 'undefined' && !!Peer;
}

export function openRoomPeer(code, options) {
  if (!available()) return { error: 'PeerJS indisponible' };
  return wrapPeer(new Peer(code, peerOptions()), options);
}

export function openGuestPeer(peerId, targetCode, options) {
  if (!available()) return { error: 'PeerJS indisponible' };
  var opts = { incoming: false };
  var src = options || {};
  for (var key in src) {
    if (Object.prototype.hasOwnProperty.call(src, key)) opts[key] = src[key];
  }
  var api = wrapPeer(new Peer(peerId, peerOptions()), opts);
  api.peer.on('open', function () {
    api.connect(targetCode);
  });
  return api;
}

export function openIdentityPeer(peerId, options) {
  if (!available()) return { error: 'PeerJS indisponible' };
  var id = typeof peerId === 'string' && peerId ? peerId : randomCode(CONFIG.PEER_PREFIX_USER, CONFIG.CODE_LEN_USER);
  return wrapPeer(new Peer(id, peerOptions()), options || {});
}

function serialize(obj) {
  return JSON.stringify(obj);
}

function parse(raw) {
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

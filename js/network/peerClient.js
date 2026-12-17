/**
 * Client PeerJS (archi §6). Aucun appel direct à WebRTC : on passe uniquement
 * par la classe globale Peer fournie par vendor/peerjs.min.js.
 * Deux rôles : identité u-… et salon nim-… (ou tournoi tnm-…).
 */
import { CONFIG } from '../app/config.js';

export function randomCode(prefix, length) {
  var out = '';
  var alphabet = CONFIG.CODE_ALPHABET;
  for (var i = 0; i < length; i++) {
    out += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }
  return prefix + out;
}

/** Hex aléatoire sécurisé pour les graines (contexte HTTPS/localhost). */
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

/** Enveloppe commune : interface Transport utilisée par les contrôleurs. */
function wrapPeer(peer, opts) {
  var options = opts || {};
  var connections = {};

  function track(conn) {
    connections[conn.peer] = conn;
    conn.on('data', function (data) {
      if (options.onMessage) options.onMessage(conn.peer, parse(data));
    });
    conn.on('close', function () { delete connections[conn.peer]; });
    if (options.onConnection) options.onConnection(conn);
  }

  if (options.incoming !== false) {
    peer.on('connection', track);
  }

  return {
    peer: peer,
    id: peer.id,
    open: function () { return Promise.resolve(); },
    send: function (toPeerId, message) {
      var conn = connections[toPeerId];
      if (conn && conn.open) {
        conn.send(serialize(message));
        return true;
      }
      return false;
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
      var conn = peer.connect(target, { reliable: true });
      track(conn);
      return conn;
    },
    close: function () { peer.destroy(); }
  };
}

function available() {
  return typeof Peer !== 'undefined' && !!Peer;
}

/** Hôte : le pair porte le code du salon, il reçoit les connexions. */
export function openRoomPeer(code, options) {
  if (!available()) return { error: 'PeerJS indisponible' };
  return wrapPeer(new Peer(code, peerOptions()), options);
}

/** Visiteur : son propre identifiant u-…, il se connecte au salon. */
export function openGuestPeer(peerId, targetCode, options) {
  if (!available()) return { error: 'PeerJS indisponible' };
  var api = wrapPeer(new Peer(peerId, peerOptions()), Object.assign({ incoming: false }, options || {}));
  api.peer.on('open', function () {
    api.connect(targetCode);
  });
  return api;
}

/** Peer d'identité u-… : utilisé pour annuaire/Arcade (S6). */
export function openIdentityPeer(pseudo) {
  var id = randomCode(CONFIG.PEER_PREFIX_USER, CONFIG.CODE_LEN_USER);
  return { id: id, pseudo: pseudo, peer: null };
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
JS
bash scripts/check-conformite.sh | tail -2 && node --input-type=module -e "
globalThis.document={getElementById:()=>null};
const { run } = await import('./tests/runner.js');
for (const f of ['config','prng','board','rules','protocol','integrity','storage','room','game']) await import('./tests/'+f+'.test.js');
const r = await run(); console.log((r.length-r.filter(x=>!x.ok).length)+'/'+r.length+' OK');
"
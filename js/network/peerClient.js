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

/**
 * Crée un Peer salon et gère ses connexions.
 * Retourne un objet proche de l'interface Transport.
 */
export function openRoomPeer(code, options) {
  var opts = options || {};
  if (typeof Peer === 'undefined' || !Peer) {
    return { error: 'PeerJS indisponible' };
  }

  var peer = new Peer(code, {
    debug: CONFIG.PEER_DEBUG,
    config: { iceServers: CONFIG.ICE_SERVERS }
  });

  var connections = {};

  var api = {
    peer: peer,
    id: code,
    open: function () { return Promise.resolve(); },
    send: function (toPeerId, message) {
      var conn = connections[toPeerId];
      if (conn && conn.open) {
        conn.send(serialize(message));
        return true;
      }
      return false;
    },
    onMessage: function (cb) {
      peer.on('connection', function (conn) {
        connections[conn.peer] = conn;
        conn.on('data', function (data) {
          cb(conn.peer, parse(data));
        });
        conn.on('close', function () { delete connections[conn.peer]; });
        if (opts.onConnection) opts.onConnection(conn);
      });
    },
    onStatus: function (cb) {
      peer.on('open', function () { cb('open'); });
      peer.on('disconnected', function () { cb('reconnecting'); });
      peer.on('close', function () { cb('closed'); });
      peer.on('error', function (err) { cb('error:' + err.type); });
    },
    close: function () { peer.destroy(); }
  };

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

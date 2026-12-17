/**
 * Intégrité chaînée (archi §10). Web Crypto API, contexte sécurisé requis.
 * Empreinte courte: 8 octets de SHA-256, 16 caractères hex majuscules.
 */

function toHex(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) {
    var h = bytes[i].toString(16);
    if (h.length < 2) h = '0' + h;
    s += h;
  }
  return s.toUpperCase();
}

export function seedPrefix(seed) {
  return String(seed || '').slice(0, 16).toUpperCase();
}

export function fingerprintString(ctx, evt) {
  var before = ctx.plateauAvant || [];
  return [
    ctx.game,
    evt.idx,
    evt.kind,
    evt.joueur,
    evt.ligne === undefined ? '-' : evt.ligne,
    evt.qte === undefined ? '-' : evt.qte,
    before.join(','),
    ctx.modeAvant,
    ctx.prevHash,
    ctx.seed
  ].join('|');
}

export async function fingerprint(ctx, evt) {
  var input = fingerprintString(ctx, evt);
  var bytes = new TextEncoder().encode(input);
  var digest = await crypto.subtle.digest('SHA-256', bytes);
  var arr = new Uint8Array(digest);
  return toHex(arr.slice(0, 8));
}

export async function verifyEvent(ctx, evt, expectedHash) {
  var actual = await fingerprint(ctx, evt);
  return { ok: actual === expectedHash, expected: expectedHash, actual: actual };
}

export function verifyChain(events, seed) {
  var prev = seedPrefix(seed);
  for (var i = 0; i < events.length; i++) {
    var e = events[i];
    if (e.prevHash !== prev) {
      return { ok: false, at: i, reason: 'PREV_HASH_MISMATCH' };
    }
    prev = e.hash;
  }
  return { ok: true, lastHash: prev };
}

/** Engagement-révélation: commit = SHA-256(seed|salt), tronqué à 16 hex. */
export async function commit(seed, salt) {
  var bytes = new TextEncoder().encode(String(seed) + '|' + String(salt));
  var digest = await crypto.subtle.digest('SHA-256', bytes);
  return toHex(new Uint8Array(digest).slice(0, 8));
}

export async function reveal(seed, salt, expectedCommit) {
  var actual = await commit(seed, salt);
  return { ok: actual === String(expectedCommit).toUpperCase(), hash: actual };
}

/** Graine partagée (archi §8.4) : SHA-256(seedHost|seedGuest|gameId) -> 32 hex. */
export async function deriveSeed(seedHost, seedGuest, gameId) {
  var input = String(seedHost) + '|' + String(seedGuest) + '|' + String(gameId);
  var digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return toHex(new Uint8Array(digest));
}

/** Empreinte du plateau annoncé, comparée par l'adversaire (§8.4). */
export async function boardHash(payload) {
  var input = [
    payload.game, payload.seed, (payload.board || []).join(','),
    payload.mode, payload.first, (payload.forced && payload.forced.mode) || '-'
  ].join('|');
  var digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return toHex(new Uint8Array(digest).slice(0, 8));
}

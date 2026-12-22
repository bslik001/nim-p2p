// Empreintes SHA-256 avec Web Crypto (necessite HTTPS ou http://localhost).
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

export function fingerprint(ctx, evt) {
  var input = fingerprintString(ctx, evt);
  var bytes = new TextEncoder().encode(input);
  return crypto.subtle.digest('SHA-256', bytes).then(function (digest) {
    var arr = new Uint8Array(digest);
    return toHex(arr.slice(0, 8));
  });
}

export function verifyEvent(ctx, evt, expectedHash) {
  return fingerprint(ctx, evt).then(function (actual) {
    return { ok: actual === expectedHash, expected: expectedHash, actual: actual };
  });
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

export function commit(seed, salt) {
  var bytes = new TextEncoder().encode(String(seed) + '|' + String(salt));
  return crypto.subtle.digest('SHA-256', bytes).then(function (digest) {
    return toHex(new Uint8Array(digest).slice(0, 8));
  });
}

export function reveal(seed, salt, expectedCommit) {
  return commit(seed, salt).then(function (actual) {
    return { ok: actual === String(expectedCommit).toUpperCase(), hash: actual };
  });
}

export function deriveSeed(seedHost, seedGuest, gameId) {
  var input = String(seedHost) + '|' + String(seedGuest) + '|' + String(gameId);
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(input)).then(function (digest) {
    return toHex(new Uint8Array(digest));
  });
}

export function boardHash(payload) {
  var input = [
    payload.game, payload.seed, (payload.board || []).join(','),
    payload.mode, payload.first, (payload.forced && payload.forced.mode) || '-'
  ].join('|');
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(input)).then(function (digest) {
    return toHex(new Uint8Array(digest).slice(0, 8));
  });
}

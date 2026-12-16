/**
 * PRNG déterministe (mulberry32) — architecture §8.3.
 * Même graine => même suite de valeurs.
 */

export function mulberry32(seed) {
  var a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Convertit les 8 premiers caractères hex de la graine en entier 32 bits.
 */
export function seedFromHex(hex) {
  if (typeof hex !== 'string' || !/^[0-9a-fA-F]{8,}$/.test(hex)) {
    throw new Error('seedFromHex: hex invalide');
  }
  return parseInt(hex.slice(0, 8), 16) >>> 0;
}

export function rngFromHex(hex) {
  return mulberry32(seedFromHex(hex));
}

export function randomInt(rng, min, maxInclusive) {
  var minI = Math.ceil(min);
  var maxI = Math.floor(maxInclusive);
  if (maxI < minI) {
    throw new Error('randomInt: intervalle invalide');
  }
  return minI + Math.floor(rng() * (maxI - minI + 1));
}

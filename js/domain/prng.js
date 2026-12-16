/**
 * PRNG déterministe (mulberry32) — architecture §8.3.
 * Même graine => même suite de valeurs.
 */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Convertit une chaîne hex (ex: graine SHA-256) en entier 32 bits pour mulberry32.
 * On prend les 8 premiers caractères (32 bits) — ordre figé.
 */
export function seedFromHex(hex) {
  if (typeof hex !== 'string' || hex.length < 8) {
    throw new Error('seedFromHex: hex invalide');
  }
  const n = parseInt(hex.slice(0, 8), 16);
  if (!Number.isFinite(n)) throw new Error('seedFromHex: hex non parseable');
  return n >>> 0;
}

export function rngFromHex(hex) {
  return mulberry32(seedFromHex(hex));
}

export function randomInt(rng, min, maxInclusive) {
  const minI = Math.ceil(min);
  const maxI = Math.floor(maxInclusive);
  if (maxI < minI) throw new Error('randomInt: intervalle invalide');
  return minI + Math.floor(rng() * (maxI - minI + 1));
}

export function pick(rng, array) {
  if (!Array.isArray(array) || array.length === 0) throw new Error('pick: tableau vide');
  return array[randomInt(rng, 0, array.length - 1)];
}

export function shuffle(rng, array) {
  const out = array.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(rng, 0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

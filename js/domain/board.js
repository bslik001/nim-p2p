/**
 * Génération déterministe du plateau et du départ (archi §8.3).
 * Ordre des tirages FIGÉ :
 *   1. nombre de lignes (3..5)
 *   2. taille de chaque ligne (minB..maxB), dans l'ordre
 *   3. mode (MBOUTMAN / DONMAN)
 *   4. premier joueur (HOST / GUEST)
 */
import { CONFIG } from '../app/config.js';
import { rngFromHex, randomInt } from './prng.js';

export const MODE = Object.freeze({
  MBOUTMAN: 'MBOUTMAN',
  DONMAN: 'DONMAN',
});

export const ROLE = Object.freeze({
  HOST: 'HOST',
  GUEST: 'GUEST',
  SPECTATOR: 'SPECTATOR',
});

export function generateGame(seedHex, params = {}) {
  const minB = params.minB ?? CONFIG.MIN_B;
  const maxB = params.maxB ?? CONFIG.MAX_B;
  const minLines = params.minLines ?? CONFIG.LIGNES_MIN;
  const maxLines = params.maxLines ?? CONFIG.LIGNES_MAX;

  assertBounds(minB, maxB, minLines, maxLines);

  const rng = rngFromHex(seedHex);
  let lignes;

  // Rejette les plateaux triviaux (total trop petit) en continuant le même RNG
  // (ordre figé : on consomme les mêmes tirages).
  let guard = 0;
  do {
    const n = randomInt(rng, minLines, maxLines);
    lignes = Array.from({ length: n }, () => randomInt(rng, minB, maxB));
    guard += 1;
    if (guard > 50) break; // sécurité, ne devrait pas arriver avec bornes normales
  } while (lignes.reduce((a, b) => a + b, 0) < CONFIG.MIN_TOTAL_STICKS);

  const mode = rng() < 0.5 ? MODE.MBOUTMAN : MODE.DONMAN;
  const first = rng() < 0.5 ? ROLE.HOST : ROLE.GUEST;

  return Object.freeze({
    lignes: Object.freeze(lignes.map((n) => n | 0)),
    mode,
    first,
  });
}

export function totalSticks(lignes) {
  return lignes.reduce((a, b) => a + b, 0);
}

export function cloneLines(lignes) {
  return lignes.slice();
}

function assertBounds(minB, maxB, minLines, maxLines) {
  if (minB < 3) throw new Error('minB doit être >= 3 (A1).');
  if (maxB < 8) throw new Error('maxB doit être >= 8 (A1).');
  if (minB > maxB) throw new Error('minB > maxB.');
  if (minLines < 3 || maxLines > 5 || minLines > maxLines) {
    throw new Error('Nombre de lignes invalide (3..5).');
  }
}

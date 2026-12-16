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

export var MODE = {
  MBOUTMAN: 'MBOUTMAN',
  DONMAN: 'DONMAN'
};

export var ROLE = {
  HOST: 'HOST',
  GUEST: 'GUEST',
  SPECTATOR: 'SPECTATOR'
};

export function generateGame(seedHex, params) {
  var options = params || {};
  var minB = options.minB != null ? options.minB : CONFIG.MIN_B;
  var maxB = options.maxB != null ? options.maxB : CONFIG.MAX_B;
  var minLines = options.minLines != null ? options.minLines : CONFIG.LIGNES_MIN;
  var maxLines = options.maxLines != null ? options.maxLines : CONFIG.LIGNES_MAX;

  verifierBornes(minB, maxB, minLines, maxLines);

  var rng = rngFromHex(seedHex);
  var lignes = [];
  var total = 0;
  var guard = 0;

  // Rejette les plateaux triviaux (total trop petit) en continuant le même RNG.
  do {
    var nbLignes = randomInt(rng, minLines, maxLines);
    lignes = [];
    total = 0;
    for (var i = 0; i < nbLignes; i++) {
      var n = randomInt(rng, minB, maxB);
      lignes.push(n);
      total += n;
    }
    guard += 1;
  } while (total < CONFIG.MIN_TOTAL_STICKS && guard < 50);

  var mode = rng() < 0.5 ? MODE.MBOUTMAN : MODE.DONMAN;
  var first = rng() < 0.5 ? ROLE.HOST : ROLE.GUEST;

  return {
    lignes: lignes,
    mode: mode,
    first: first
  };
}

export function totalSticks(lignes) {
  var sum = 0;
  for (var i = 0; i < lignes.length; i++) {
    sum += lignes[i];
  }
  return sum;
}

export function cloneLines(lignes) {
  return lignes.slice();
}

function verifierBornes(minB, maxB, minLines, maxLines) {
  if (minB < 3) throw new Error('minB doit être >= 3 (A1).');
  if (maxB < 8) throw new Error('maxB doit être >= 8 (A1).');
  if (minB > maxB) throw new Error('minB > maxB.');
  if (minLines < 3 || maxLines > 5 || minLines > maxLines) {
    throw new Error('Nombre de lignes invalide (3..5).');
  }
}

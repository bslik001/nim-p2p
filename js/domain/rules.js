/**
 * Moteur de règles Nim (pur, sans DOM/réseau/stockage).
 * Archi §8.2. Toutes les fonctions renvoient de nouveaux objets.
 */
import { MODE, ROLE, cloneLines, totalSticks } from './board.js';

export var STATUS = {
  WAITING: 'WAITING',
  READY: 'READY',
  RUNNING: 'EN_COURS',
  PAUSED: 'PAUSE',
  ENDED: 'TERMINEE',
  FORFEIT: 'FORFAIT',
  INVALIDATED: 'INVALIDEE'
};

export var EVENT_KIND = {
  MOVE: 'MOVE',
  JOKER: 'JOKER'
};

export function createInitialState(options) {
  var gameId = options.gameId;
  var setup = options.setup;
  var jokerOff = options.jokerOff || [];

  var err = verifierSetup(setup);
  if (err) throw new Error(err);

  return {
    gameId: String(gameId),
    lignes: cloneLines(setup.lignes),
    mode: setup.mode,
    tour: setup.first,
    idx: 0,
    prevHash: 'GENESIS',
    jokerUsed: { HOST: false, GUEST: false },
    jokerOff: jokerOff.slice(),
    status: STATUS.RUNNING,
    winner: null,
    lastPlayer: null
  };
}

export function legalMove(state, move) {
  return illegalMoveReason(state, move) === null;
}

export function illegalMoveReason(state, move) {
  if (!state || state.status !== STATUS.RUNNING) return 'STATE_NOT_RUNNING';
  if (!move || typeof move !== 'object') return 'MOVE_INVALID';

  var ligne = move.ligne;
  var qte = move.qte;

  if (!Number.isInteger(ligne)) return 'LINE_NOT_INT';
  if (ligne < 0 || ligne >= state.lignes.length) return 'LINE_OUT_OF_RANGE';
  if (!Number.isInteger(qte)) return 'QTY_NOT_INT';
  if (qte < 1) return 'QTY_TOO_SMALL';
  if (qte > state.lignes[ligne]) return 'QTY_TOO_LARGE';
  return null;
}

export function applyMove(state, joueur, move, opts) {
  var options = opts || {};

  if (!state || state.status !== STATUS.RUNNING) {
    return { ok: false, reason: 'STATE_NOT_RUNNING', state: state };
  }
  if (joueur !== ROLE.HOST && joueur !== ROLE.GUEST) {
    return { ok: false, reason: 'PLAYER_INVALID', state: state };
  }
  if (state.tour !== joueur) {
    return { ok: false, reason: 'NOT_YOUR_TURN', state: state };
  }

  var reason = illegalMoveReason(state, move);
  if (reason) {
    return { ok: false, reason: reason, state: state };
  }

  var lignes = cloneLines(state.lignes);
  lignes[move.ligne] = lignes[move.ligne] - move.qte;

  var finished = totalSticks(lignes) === 0;
  var nextHash = typeof options.nextHash === 'string' ? options.nextHash : state.prevHash;

  var next = copyState(state);
  next.lignes = lignes;
  next.idx = state.idx + 1;
  next.lastPlayer = joueur;
  next.prevHash = nextHash;
  next.tour = finished ? state.tour : otherPlayer(joueur);
  next.status = finished ? STATUS.ENDED : STATUS.RUNNING;
  next.winner = finished ? winnerByMode(state.mode, joueur) : null;

  return { ok: true, state: next };
}

/**
 * A3: retire 1 bâtonnet de la ligne la plus fournie.
 * Égalité => plus petit indice.
 */
export function autoMove(state) {
  if (!state || state.status !== STATUS.RUNNING) {
    return { ok: false, reason: 'STATE_NOT_RUNNING' };
  }

  var bestLine = -1;
  var bestCount = 0;
  for (var i = 0; i < state.lignes.length; i++) {
    if (state.lignes[i] > bestCount) {
      bestCount = state.lignes[i];
      bestLine = i;
    }
  }

  if (bestLine < 0 || bestCount < 1) {
    return { ok: false, reason: 'NO_STICKS' };
  }

  return { ok: true, move: { ligne: bestLine, qte: 1, auto: true } };
}

export function applyJoker(state, joueur, opts) {
  var options = opts || {};

  if (!state || state.status !== STATUS.RUNNING) {
    return { ok: false, reason: 'STATE_NOT_RUNNING', state: state };
  }
  if (joueur !== ROLE.HOST && joueur !== ROLE.GUEST) {
    return { ok: false, reason: 'PLAYER_INVALID', state: state };
  }
  if (state.tour !== joueur) {
    return { ok: false, reason: 'NOT_YOUR_TURN', state: state };
  }
  if (state.jokerUsed[joueur]) {
    return { ok: false, reason: 'JOKER_ALREADY_USED', state: state };
  }
  if (state.jokerOff.indexOf(joueur) !== -1) {
    return { ok: false, reason: 'JOKER_FORBIDDEN', state: state };
  }

  var nextMode = state.mode === MODE.MBOUTMAN ? MODE.DONMAN : MODE.MBOUTMAN;
  var nextHash = typeof options.nextHash === 'string' ? options.nextHash : state.prevHash;

  var next = copyState(state);
  next.mode = nextMode;
  next.jokerUsed = { HOST: state.jokerUsed.HOST, GUEST: state.jokerUsed.GUEST };
  next.jokerUsed[joueur] = true;
  next.idx = state.idx + 1;
  next.prevHash = nextHash;
  // le tour NE change PAS

  return { ok: true, state: next };
}

export function winnerByMode(mode, lastPlayer) {
  if (mode === MODE.MBOUTMAN) return otherPlayer(lastPlayer);
  if (mode === MODE.DONMAN) return lastPlayer;
  throw new Error('Mode inconnu: ' + mode);
}

export function otherPlayer(role) {
  if (role === ROLE.HOST) return ROLE.GUEST;
  if (role === ROLE.GUEST) return ROLE.HOST;
  throw new Error('Rôle joueur invalide: ' + role);
}

export function canUseJoker(state, joueur) {
  if (!state || state.status !== STATUS.RUNNING) return false;
  if (state.tour !== joueur) return false;
  if (state.jokerUsed[joueur]) return false;
  if (state.jokerOff.indexOf(joueur) !== -1) return false;
  return true;
}

function verifierSetup(setup) {
  if (!setup || !Array.isArray(setup.lignes)) {
    return 'Setup invalide: lignes.';
  }
  if (setup.lignes.length < 3 || setup.lignes.length > 5) {
    return 'Setup invalide: lignes.';
  }
  if (setup.mode !== MODE.MBOUTMAN && setup.mode !== MODE.DONMAN) {
    return 'Setup invalide: mode.';
  }
  if (setup.first !== ROLE.HOST && setup.first !== ROLE.GUEST) {
    return 'Setup invalide: first.';
  }
  return null;
}

function copyState(state) {
  return {
    gameId: state.gameId,
    lignes: cloneLines(state.lignes),
    mode: state.mode,
    tour: state.tour,
    idx: state.idx,
    prevHash: state.prevHash,
    jokerUsed: { HOST: state.jokerUsed.HOST, GUEST: state.jokerUsed.GUEST },
    jokerOff: state.jokerOff.slice(),
    status: state.status,
    winner: state.winner,
    lastPlayer: state.lastPlayer
  };
}

/**
 * Moteur de règles Nim (pur, sans DOM/réseau/stockage).
 * Archi §8.2. Toutes les fonctions renvoient de nouveaux objets.
 */
import { MODE, ROLE, cloneLines, totalSticks } from './board.js';

export const STATUS = Object.freeze({
  WAITING: 'WAITING',
  READY: 'READY',
  RUNNING: 'EN_COURS',
  PAUSED: 'PAUSE',
  ENDED: 'TERMINEE',
  FORFEIT: 'FORFAIT',
  INVALIDATED: 'INVALIDEE',
});

export const EVENT_KIND = Object.freeze({
  MOVE: 'MOVE',
  JOKER: 'JOKER',
});

export function createInitialState({ gameId, setup, jokerOff = [] }) {
  assertSetup(setup);
  const off = Array.isArray(jokerOff) ? jokerOff.slice() : [];
  return freezeState({
    gameId: String(gameId),
    lignes: cloneLines(setup.lignes),
    mode: setup.mode,
    tour: setup.first,
    idx: 0,
    prevHash: 'GENESIS',
    jokerUsed: { [ROLE.HOST]: false, [ROLE.GUEST]: false },
    jokerOff: off,
    status: STATUS.RUNNING,
    winner: null,
    lastPlayer: null,
  });
}

export function legalMove(state, move) {
  const reason = illegalMoveReason(state, move);
  return reason === null;
}

export function illegalMoveReason(state, move) {
  if (!state || state.status !== STATUS.RUNNING) return 'STATE_NOT_RUNNING';
  if (!move || typeof move !== 'object') return 'MOVE_INVALID';
  const { ligne, qte } = move;
  if (!Number.isInteger(ligne)) return 'LINE_NOT_INT';
  if (ligne < 0 || ligne >= state.lignes.length) return 'LINE_OUT_OF_RANGE';
  if (!Number.isInteger(qte)) return 'QTY_NOT_INT';
  if (qte < 1) return 'QTY_TOO_SMALL';
  if (qte > state.lignes[ligne]) return 'QTY_TOO_LARGE';
  return null;
}

export function applyMove(state, joueur, move, opts = {}) {
  ensureRunning(state);
  ensureTurn(state, joueur);
  const reason = illegalMoveReason(state, move);
  if (reason) return { ok: false, reason, state };

  const lignes = cloneLines(state.lignes);
  lignes[move.ligne] -= move.qte;
  const nextIdx = state.idx + 1;
  const finished = totalSticks(lignes) === 0;

  const next = {
    ...state,
    lignes,
    idx: nextIdx,
    lastPlayer: joueur,
    prevHash: typeof opts.nextHash === 'string' ? opts.nextHash : state.prevHash,
    tour: finished ? state.tour : otherPlayer(joueur),
    status: finished ? STATUS.ENDED : STATUS.RUNNING,
    winner: finished ? winnerByMode(state.mode, joueur) : null,
  };
  return { ok: true, state: freezeState(next) };
}

/**
 * A3: retire 1 bâtonnet de la ligne la plus fournie.
 * Égalité => plus petit indice.
 */
export function autoMove(state) {
  ensureRunning(state);
  let bestLine = -1;
  let bestCount = 0;
  for (let i = 0; i < state.lignes.length; i += 1) {
    const n = state.lignes[i];
    if (n > bestCount) {
      bestCount = n;
      bestLine = i;
    }
  }
  if (bestLine < 0 || bestCount < 1) {
    throw new Error('autoMove: aucun bâtonnet disponible');
  }
  return Object.freeze({ ligne: bestLine, qte: 1, auto: true });
}

export function applyJoker(state, joueur, opts = {}) {
  ensureRunning(state);
  ensureTurn(state, joueur);
  if (state.jokerUsed[joueur]) return { ok: false, reason: 'JOKER_ALREADY_USED', state };
  if (state.jokerOff.includes(joueur)) return { ok: false, reason: 'JOKER_FORBIDDEN', state };

  const nextMode = state.mode === MODE.MBOUTMAN ? MODE.DONMAN : MODE.MBOUTMAN;
  const next = {
    ...state,
    mode: nextMode,
    jokerUsed: { ...state.jokerUsed, [joueur]: true },
    idx: state.idx + 1,
    prevHash: typeof opts.nextHash === 'string' ? opts.nextHash : state.prevHash,
    // le tour NE change PAS
  };
  return { ok: true, state: freezeState(next) };
}

export function winnerByMode(mode, lastPlayer) {
  if (mode === MODE.MBOUTMAN) return otherPlayer(lastPlayer);
  if (mode === MODE.DONMAN) return lastPlayer;
  throw new Error(`Mode inconnu: ${mode}`);
}

export function otherPlayer(role) {
  if (role === ROLE.HOST) return ROLE.GUEST;
  if (role === ROLE.GUEST) return ROLE.HOST;
  throw new Error(`Rôle joueur invalide: ${role}`);
}

export function canUseJoker(state, joueur) {
  if (!state || state.status !== STATUS.RUNNING) return false;
  if (state.tour !== joueur) return false;
  if (state.jokerUsed[joueur]) return false;
  if (state.jokerOff.includes(joueur)) return false;
  return true;
}

function ensureRunning(state) {
  if (!state || state.status !== STATUS.RUNNING) {
    throw new Error('La partie n est pas en cours.');
  }
}

function ensureTurn(state, joueur) {
  if (joueur !== ROLE.HOST && joueur !== ROLE.GUEST) {
    throw new Error('Joueur invalide.');
  }
  if (state.tour !== joueur) {
    throw new Error('Ce n est pas le tour de ce joueur.');
  }
}

function assertSetup(setup) {
  if (!setup || !Array.isArray(setup.lignes) || setup.lignes.length < 3 || setup.lignes.length > 5) {
    throw new Error('Setup invalide: lignes.');
  }
  if (setup.mode !== MODE.MBOUTMAN && setup.mode !== MODE.DONMAN) {
    throw new Error('Setup invalide: mode.');
  }
  if (setup.first !== ROLE.HOST && setup.first !== ROLE.GUEST) {
    throw new Error('Setup invalide: first.');
  }
}

function freezeState(state) {
  return Object.freeze({
    ...state,
    lignes: Object.freeze(state.lignes.slice()),
    jokerUsed: Object.freeze({ ...state.jokerUsed }),
    jokerOff: Object.freeze(state.jokerOff.slice()),
  });
}

/**
 * Store observable minimal.
 * État immutable par remplacement superficiel.
 */

const listeners = new Set();

const state = {
  profile: null,
  settings: null,
  net: {
    identityStatus: 'idle', // idle | opening | open | error | session
    peerId: null,
    serverStatus: 'unknown', // unknown | ok | reconnecting | down
    rttMs: null,
    error: null,
  },
  room: null,
  game: null,
  tournament: null,
  arcade: null,
  ui: {
    route: null,
    loading: false,
    banner: null,
    modal: null,
  },
};

export function getState() {
  return state;
}

export function setState(patch) {
  if (!patch || typeof patch !== 'object') return state;
  for (const [key, value] of Object.entries(patch)) {
    state[key] = value;
  }
  for (const fn of listeners) fn(state, patch);
  return state;
}

export function updateState(key, patch) {
  const current = state[key];
  const next = (current && typeof current === 'object' && !Array.isArray(current))
    ? { ...current, ...patch }
    : patch;
  return setState({ [key]: next });
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function resetTransient() {
  setState({ room: null, game: null, tournament: null, arcade: null });
}

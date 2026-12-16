/**
 * Store applicatif simple (objet partagé).
 * Les vues lisent getState() et mettent à jour via setState().
 */

var state = {
  profile: null,
  settings: null,
  net: {
    identityStatus: 'idle',
    peerId: null,
    serverStatus: 'unknown',
    rttMs: null,
    error: null
  },
  room: null,
  game: null,
  tournament: null,
  arcade: null,
  ui: {
    route: null,
    loading: false,
    banner: null,
    modal: null
  }
};

export function getState() {
  return state;
}

export function setState(patch) {
  if (!patch || typeof patch !== 'object') return state;

  var keys = Object.keys(patch);
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    state[key] = patch[key];
  }
  return state;
}

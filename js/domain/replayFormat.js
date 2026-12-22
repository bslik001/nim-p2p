// Export/import JSON et CSV et rejeu des parties.
import { CONFIG } from '../app/config.js';
import { MODE, ROLE } from './board.js';
import { createInitialState, applyMove, applyJoker, EVENT_KIND } from './rules.js';
import { seedPrefix, fingerprint } from './integrity.js';

export function buildGameExport(data) {
  var d = data || {};
  var coups = [];
  var list = Array.isArray(d.coups) ? d.coups : [];
  for (var i = 0; i < list.length; i++) {
    var c = list[i];
    coups.push({
      idx: Number(c.idx),
      kind: c.kind,
      joueur: c.joueur,
      ligne: c.kind === EVENT_KIND.JOKER ? null : Number(c.ligne),
      qte: c.kind === EVENT_KIND.JOKER ? null : Number(c.qte),
      tempsMs: Number(c.tempsMs) || 0,
      auto: !!c.auto,
      joker: c.kind === EVENT_KIND.JOKER,
      modeApres: c.modeApres,
      plateauApres: Array.isArray(c.plateauApres) ? c.plateauApres.slice() : [],
      hash: String(c.hash || '').toUpperCase()
    });
  }

  return {
    version: CONFIG.EXPORT_VERSION,
    gameId: String(d.gameId || ''),
    date: d.date || new Date().toISOString(),
    roomCode: String(d.roomCode || ''),
    seed: String(d.seed || ''),
    modeInitial: d.modeInitial || MODE.MBOUTMAN,
    config: {
      moveMs: Number(d.config && d.config.moveMs) || CONFIG.MOVE_MS,
      graceMs: Number(d.config && d.config.graceMs) || CONFIG.RECONNECT_MS
    },
    joueurs: Array.isArray(d.joueurs) ? d.joueurs.slice(0, 2) : [],
    plateauInitial: Array.isArray(d.plateauInitial) ? d.plateauInitial.slice() : [],
    coups: coups,
    resultat: d.resultat || { vainqueur: null, type: 'NORMAL', finalHash: '' },
    arcade: d.arcade || null,
    tournoi: d.tournoi || null
  };
}

export function validateGame(game) {
  if (!game || typeof game !== 'object') return { ok: false, reason: 'NOT_OBJECT' };
  if (game.version !== CONFIG.EXPORT_VERSION) return { ok: false, reason: 'VERSION' };
  if (typeof game.gameId !== 'string' || !game.gameId) return { ok: false, reason: 'GAME_ID' };
  if (typeof game.seed !== 'string' || game.seed.length < 8) return { ok: false, reason: 'SEED' };
  if (game.modeInitial !== MODE.MBOUTMAN && game.modeInitial !== MODE.DONMAN) {
    return { ok: false, reason: 'MODE' };
  }
  if (!Array.isArray(game.plateauInitial) || game.plateauInitial.length < 3 || game.plateauInitial.length > 5) {
    return { ok: false, reason: 'BOARD' };
  }
  for (var i = 0; i < game.plateauInitial.length; i++) {
    if (!Number.isInteger(game.plateauInitial[i]) || game.plateauInitial[i] < 1) return { ok: false, reason: 'BOARD' };
  }
  if (!Array.isArray(game.coups)) return { ok: false, reason: 'EVENTS' };
  for (var j = 0; j < game.coups.length; j++) {
    var c = game.coups[j];
    if (!Number.isInteger(c.idx) || c.idx !== j + 1) return { ok: false, reason: 'IDX' };
    if (c.kind !== EVENT_KIND.MOVE && c.kind !== EVENT_KIND.JOKER) return { ok: false, reason: 'KIND' };
    if (typeof c.hash !== 'string' || !/^[0-9A-F]{16}$/.test(c.hash)) return { ok: false, reason: 'HASH' };
  }
  return { ok: true };
}

export function verifyReplay(game) {
  var check = validateGame(game);
  if (!check.ok) return Promise.resolve(check);

  var first = game.coups.length ? game.coups[0].joueur : ROLE.HOST;
  var state = createInitialState({
    gameId: game.gameId,
    setup: { lignes: game.plateauInitial, mode: game.modeInitial, first: first },
    jokerOff: []
  });
  state.prevHash = seedPrefix(game.seed);
  var slides = [];
  var i = 0;

  function step() {
    if (i >= game.coups.length) {
      return Promise.resolve({
        ok: true, slides: slides, finalHash: state.prevHash, winner: state.winner
      });
    }
    var e = game.coups[i];
    var before = state.lignes.slice();
    var ctx = {
      game: game.gameId,
      plateauAvant: before,
      modeAvant: state.mode,
      prevHash: state.prevHash,
      seed: game.seed
    };
    return fingerprint(ctx, e).then(function (hash) {
      if (hash !== e.hash) {
        return { ok: false, reason: 'TAMPERED', at: e.idx, slides: slides };
      }
      var result = e.kind === EVENT_KIND.JOKER
        ? applyJoker(state, e.joueur, { nextHash: hash })
        : applyMove(state, e.joueur, { ligne: e.ligne, qte: e.qte }, { nextHash: hash });
      if (!result.ok) return { ok: false, reason: result.reason, at: e.idx, slides: slides };

      slides.push({
        idx: e.idx,
        event: e,
        before: before,
        after: result.state.lignes.slice(),
        mode: result.state.mode,
        hash: hash
      });
      state = result.state;
      i++;
      return step();
    });
  }

  return step();
}

export function toCsv(game) {
  var lines = [
    '# version: ' + game.version,
    '# gameId: ' + game.gameId,
    '# seed: ' + game.seed,
    '# modeInitial: ' + game.modeInitial,
    '# plateauInitial: ' + game.plateauInitial.join(';'),
    '# joueurHote: ' + ((game.joueurs[0] && game.joueurs[0].pseudo) || ''),
    '# joueurInvite: ' + ((game.joueurs[1] && game.joueurs[1].pseudo) || ''),
    '# resultat: ' + (game.resultat.vainqueur || ''),
    'idx,kind,joueur,ligne,qte,tempsMs,auto,modeApres,plateauApres,hash'
  ];
  for (var i = 0; i < game.coups.length; i++) {
    var c = game.coups[i];
    lines.push([
      c.idx, c.kind, c.joueur, c.ligne === null ? '' : c.ligne, c.qte === null ? '' : c.qte,
      c.tempsMs, c.auto ? 1 : 0, c.modeApres || '', (c.plateauApres || []).join(';'), c.hash
    ].join(','));
  }
  return lines.join('\n');
}

export function parseCsv(text) {
  var meta = {};
  var rows = [];
  var lines = String(text || '').split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;
    if (line.charAt(0) === '#') {
      var pos = line.indexOf(':');
      if (pos > 1) meta[line.slice(1, pos).trim()] = line.slice(pos + 1).trim();
      continue;
    }
    if (line.indexOf('idx,kind') === 0) continue;
    rows.push(line.split(','));
  }
  var coups = [];
  for (var j = 0; j < rows.length; j++) {
    var r = rows[j];
    coups.push({
      idx: Number(r[0]),
      kind: r[1],
      joueur: r[2],
      ligne: r[3] === '' ? null : Number(r[3]),
      qte: r[4] === '' ? null : Number(r[4]),
      tempsMs: Number(r[5]) || 0,
      auto: r[6] === '1',
      modeApres: r[7],
      plateauApres: r[8] ? r[8].split(';').map(Number) : [],
      hash: String(r[9] || '').toUpperCase()
    });
  }
  return {
    version: Number(meta.version) || CONFIG.EXPORT_VERSION,
    gameId: meta.gameId || '',
    date: meta.date || new Date().toISOString(),
    roomCode: meta.roomCode || '',
    seed: meta.seed || '',
    modeInitial: meta.modeInitial || MODE.MBOUTMAN,
    config: { moveMs: CONFIG.MOVE_MS, graceMs: CONFIG.RECONNECT_MS },
    joueurs: [{ pseudo: meta.joueurHote || 'Hôte' }, { pseudo: meta.joueurInvite || 'Invité' }],
    plateauInitial: (meta.plateauInitial || '').split(';').filter(Boolean).map(Number),
    coups: coups,
    resultat: { vainqueur: meta.resultat || null, type: 'NORMAL', finalHash: '' }
  };
}

export function parseGameFile(text, filename) {
  var trimmed = String(text || '').trim();
  if (!trimmed) return { ok: false, reason: 'EMPTY' };
  if (trimmed.length > CONFIG.MAX_REPLAY_BYTES) return { ok: false, reason: 'TOO_BIG' };
  try {
    var isCsv = trimmed.charAt(0) === '#' || /^idx,kind/.test(trimmed);
    var game = isCsv ? parseCsv(trimmed) : JSON.parse(trimmed);
    var check = validateGame(game);
    if (!check.ok) return check;
    return { ok: true, game: game, format: isCsv ? 'csv' : 'json' };
  } catch (e) {
    return { ok: false, reason: 'BAD_FORMAT' };
  }
}

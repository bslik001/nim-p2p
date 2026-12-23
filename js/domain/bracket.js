import { t } from '../app/i18n.js';
export var SIZES = [4, 8, 16];

export function buildBracket(size, players) {
  if (SIZES.indexOf(size) === -1) {
    return { ok: false, reason: 'SIZE_INVALID' };
  }
  var list = [];
  for (var i = 0; i < size; i++) {
    var p = players && players[i] ? players[i] : { peerId: null, pseudo: t('tournament.seedSlot', { n: i + 1 }) };
    list.push({ peerId: p.peerId || null, pseudo: p.pseudo || t('tournament.playerFallback', { n: i + 1 }), score: p.score || 1200 });
  }

  var rounds = [];
  var count = size / 2;
  var round = 1;
  while (count >= 1) {
    var matches = [];
    for (var m = 0; m < count; m++) {
      matches.push({
        id: 'R' + round + 'M' + (m + 1),
        round: round,
        a: round === 1 ? list[m * 2] : null,
        b: round === 1 ? list[m * 2 + 1] : null,
        winner: null,
        status: 'PENDING'
      });
    }
    rounds.push(matches);
    count = count / 2;
    round += 1;
  }

  return { ok: true, bracket: { size: size, players: list, rounds: rounds, champion: null } };
}

export function advance(bracket, matchId, winnerId) {
  for (var r = 0; r < bracket.rounds.length; r++) {
    var matches = bracket.rounds[r];
    for (var i = 0; i < matches.length; i++) {
      var match = matches[i];
      if (match.id !== matchId) continue;
      if (match.winner) return { ok: false, reason: 'ALREADY_SET' };
      if (!match.a || !match.b) return { ok: false, reason: 'SLOT_EMPTY' };
      if (winnerId !== match.a.peerId && winnerId !== match.b.peerId) {
        return { ok: false, reason: 'NOT_A_PLAYER' };
      }
      match.winner = winnerId === match.a.peerId ? match.a : match.b;
      match.status = 'DONE';
      if (r + 1 < bracket.rounds.length) {
        var next = bracket.rounds[r + 1][Math.floor(i / 2)];
        if (i % 2 === 0) next.a = match.winner;
        else next.b = match.winner;
      } else {
        bracket.champion = match.winner;
      }
      return { ok: true, bracket: bracket, champion: bracket.champion };
    }
  }
  return { ok: false, reason: 'MATCH_NOT_FOUND' };
}

export function matchesToPlay(bracket) {
  var out = [];
  for (var r = 0; r < bracket.rounds.length; r++) {
    var matches = bracket.rounds[r];
    for (var i = 0; i < matches.length; i++) {
      if (!matches[i].winner && matches[i].a && matches[i].b) out.push(matches[i]);
    }
  }
  return out;
}

import { t } from './i18n.js';
import { on, off, emit } from './eventBus.js';
import { getSession } from './session.js';
import { saveResult } from '../controllers/resultController.js';
import { createArcadeController } from '../controllers/arcadeController.js';
import { getProfile } from '../storage/local.js';
import { upsert as upsertDirectory } from '../storage/directoryRepo.js';

var TERMINAL = { TERMINEE: true, FORFAIT: true, INVALIDEE: true, ABANDON: true };

var ctx = null;
var saved = {};

function onStart(evt) {
  var e = (evt && evt.detail) || {};
  ctx = {
    payload: e.payload,
    role: e.role,
    bot: !!e.bot
  };
}

function onState(evt) {
  var e = (evt && evt.detail) || {};
  if (!ctx || !e.state) return;
  if (!TERMINAL[e.state.status]) return;

  var session = getSession();
  if (ctx.role === 'SPECTATOR' || session.role === 'SPECTATOR') return;

  var gameId = e.game;
  if (!gameId || saved[gameId]) return;
  saved[gameId] = true;

  var game = session.game;
  if (!game) return;

  var st = game.state();
  var participants = (session.room && session.room.state().participants) || [];
  var host = participants.filter(function (p) { return p.role === 'HOST'; })[0] || {};
  var guest = participants.filter(function (p) { return p.role === 'GUEST'; })[0] || {};

  var winnerRole = e.state.winner != null ? e.state.winner : st.winner;
  var arcadeCtx = session.arcade
    ? { usedBot: !!ctx.bot, role: ctx.role }
    : null;
  var tournoiCtx = session.tournamentMatch
    ? { matchId: session.tournamentMatch.matchId, role: ctx.role }
    : null;
  var terminalStatus = e.state.status;

  saveResult({
    gameId: gameId,
    code: session.code,
    seed: ctx.payload ? ctx.payload.seed : '',
    mode: ctx.payload ? ctx.payload.mode : 'CLASSIQUE',
    board: ctx.payload ? ctx.payload.board : [],
    config: ctx.payload && ctx.payload.config ? ctx.payload.config : null,
    events: st.events,
    winner: winnerRole,
    status: terminalStatus,
    finalHash: st.lastHash,
    myRole: ctx.role,
    hostId: host.id || session.code,
    hostPseudo: host.pseudo || t('room.host'),
    guestId: guest.id || session.opponentId || '',
    guestPseudo: guest.pseudo || (ctx.bot ? 'Bot' : t('end.guestFallback')),
    bot: ctx.bot,
    arcade: arcadeCtx,
    tournoi: tournoiCtx
  }).then(function (res) {
    if (arcadeCtx && terminalStatus !== 'INVALIDEE' && winnerRole) {
      var result = winnerRole === ctx.role ? 'WIN' : 'LOSE';
      var ctrl = createArcadeController({ profile: getProfile() });
      ctrl.recordOutcome(result, !!ctx.bot, { skipScore: true, delta: Number.isFinite(res.delta) ? res.delta : 0 });
    }
    var fresh = getProfile();
    upsertDirectory({
      peerId: fresh.peerId,
      pseudo: fresh.pseudo,
      score: fresh.score,
      lastSeen: Date.now()
    }).catch(function () {});
    emit('session:result', res);
    if (location.hash.indexOf('#/end/') !== 0) {
      location.hash = '#/end/' + gameId;
    }
  }).catch(function (err) {
    emit('session:result', { error: String(err) });
  });
}

export function installResultWatcher() {
  on('session:gameStart', onStart);
  on('game:state', onState);
}

export function removeResultWatcher() {
  off('session:gameStart', onStart);
  off('game:state', onState);
  ctx = null;
  saved = {};
}

import { on, off, emit } from './eventBus.js';
import { getSession } from './session.js';
import { saveResult } from '../controllers/resultController.js';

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
  var profile = { pseudo: 'Moi' };

  saveResult({
    gameId: gameId,
    code: session.code,
    seed: ctx.payload ? ctx.payload.seed : '',
    mode: ctx.payload ? ctx.payload.mode : 'CLASSIQUE',
    board: ctx.payload ? ctx.payload.board : [],
    events: st.events,
    winner: e.state.winner != null ? e.state.winner : st.winner,
    status: e.state.status,
    finalHash: st.lastHash,
    myRole: ctx.role,
    hostId: host.id || session.code,
    hostPseudo: host.pseudo || 'Hôte',
    guestId: guest.id || session.opponentId || '',
    guestPseudo: guest.pseudo || (ctx.bot ? 'Bot' : 'Invité'),
    bot: ctx.bot
  }).then(function (res) {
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

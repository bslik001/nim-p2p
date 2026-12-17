/**
 * Replay (archi §15.3) : charge un fichier, vérifie la chaîne d'empreintes,
 * puis pilote la revue coup par coup. Aucune manipulation du réseau.
 */
import { readTextFile, download } from '../utils/files.js';
import { parseGameFile, verifyReplay } from '../domain/replayFormat.js';

export function createReplayController(options) {
  var o = options || {};
  var setTimer = o.setTimer || setTimeout;
  var clearTimer = o.clearTimer || clearTimeout;
  var intervalMs = o.intervalMs || 900;

  var state = {
    game: null,
    format: null,
    check: null,
    slides: [],
    index: -1,
    playing: false,
    error: null
  };
  var timer = null;

  function emit() {
    if (o.onChange) o.onChange(state);
  }

  function stop() {
    state.playing = false;
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  function setParsed(text, name) {
    var parsed = parseGameFile(text, name);
    if (!parsed.ok) {
      stop();
      state.error = parsed.reason;
      state.game = null;
      state.slides = [];
      state.index = -1;
      emit();
      return Promise.resolve(state);
    }
    return verifyReplay(parsed.game).then(function (check) {
      state.game = parsed.game;
      state.format = parsed.format;
      state.check = check;
      state.slides = check.slides || [];
      state.index = state.slides.length ? 0 : -1;
      state.error = null;
      emit();
      return state;
    });
  }

  function goto(index) {
    if (!state.slides.length) return false;
    var requested = Number(index) || 0;
    var i = Math.max(0, Math.min(state.slides.length - 1, requested));
    if (i !== requested) return false;
    state.index = i;
    emit();
    return true;
  }

  function step(delta) {
    return goto(state.index + delta);
  }

  function tick() {
    if (!state.playing) return;
    if (state.index >= state.slides.length - 1) {
      stop();
      emit();
      return;
    }
    goto(state.index + 1);
    timer = setTimer(tick, intervalMs);
  }

  function play() {
    if (state.slides.length < 2 || state.playing) return false;
    state.playing = true;
    emit();
    timer = setTimer(tick, intervalMs);
    return true;
  }

  return {
    state: function () { return state; },
    current: function () { return state.slides[state.index] || null; },
    loadFile: function (file) { return readTextFile(file).then(function (text) { return setParsed(text, file && file.name); }); },
    loadText: function (text, name) { return setParsed(text, name); },
    goto: goto,
    next: function () { return step(1); },
    prev: function () { return step(-1); },
    first: function () { return goto(0); },
    last: function () { return goto(state.slides.length - 1); },
    play: play,
    stop: function () { stop(); emit(); },
    exportJson: function (name) {
      if (!state.game) return false;
      download(name || (state.game.gameId + '.json'), JSON.stringify(state.game, null, 2));
      return true;
    },
    destroy: function () {
      stop();
    }
  };
}

/** Battement de cœur PING/PONG (archi §11.1). */
export function createHeartbeat(options) {
  var o = options || {};
  var interval = o.intervalMs || 1000;
  var maxMiss = o.maxMiss || 3;
  var setTimer = o.setTimer || setTimeout;
  var clearTimer = o.clearTimer || clearTimeout;
  var send = o.send || function () {};
  var onLost = o.onLost || function () {};
  var timer = null;
  var missed = 0;
  var active = false;

  function tick() {
    if (!active) return;
    if (missed >= maxMiss) {
      active = false;
      onLost();
      return;
    }
    send({ n: Date.now(), t: Date.now() });
    missed += 1;
    timer = setTimer(tick, interval);
  }

  return {
    start: function () {
      if (active) return;
      active = true;
      missed = 0;
      tick();
    },
    pong: function () { missed = 0; },
    misses: function () { return missed; },
    isActive: function () { return active; },
    stop: function () {
      active = false;
      if (timer !== null) clearTimer(timer);
      timer = null;
    }
  };
}

/** Échéances absolues (archi §9) : insensible aux onglets en arrière-plan. */
export function createClock(options) {
  var o = options || {};
  var now = o.now || function () {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  };
  var setTimer = o.setTimer || setTimeout;
  var clearTimer = o.clearTimer || clearTimeout;
  var onExpire = o.onExpire || function () {};

  var timer = null;
  var deadline = 0;
  var remaining = 0;
  var active = false;

  function clear() {
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  function schedule() {
    clear();
    if (!active) return;
    var delay = Math.max(0, deadline - now());
    timer = setTimer(function () {
      if (!active) return;
      if (now() >= deadline) {
        active = false;
        timer = null;
        onExpire();
      } else {
        schedule();
      }
    }, delay);
  }

  return {
    start: function (ms) {
      remaining = Number.isFinite(ms) && ms > 0 ? ms : 0;
      deadline = now() + remaining;
      active = true;
      schedule();
    },
    pause: function () {
      if (!active) return;
      remaining = Math.max(0, deadline - now());
      active = false;
      clear();
    },
    resume: function () {
      if (active) return;
      deadline = now() + remaining;
      active = true;
      schedule();
    },
    stop: function () { active = false; clear(); },
    remaining: function () { return active ? Math.max(0, deadline - now()) : remaining; },
    isActive: function () { return active; }
  };
}

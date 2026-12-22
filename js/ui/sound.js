// Petits sons de feedback (Web Audio, sans fichier ni réseau).
var ctx = null;

function audio() {
  if (ctx) return ctx;
  var Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch (e) {
    ctx = null;
  }
  return ctx;
}

export function beep(kind) {
  var ac = audio();
  if (!ac) return;
  try {
    if (ac.state === 'suspended' && ac.resume) ac.resume();
    var osc = ac.createOscillator();
    var gain = ac.createGain();
    var freq = 440;
    var duration = 0.08;
    if (kind === 'move') freq = 520;
    else if (kind === 'joker') { freq = 700; duration = 0.14; }
    else if (kind === 'win') { freq = 880; duration = 0.2; }
    else if (kind === 'urgent') { freq = 330; duration = 0.06; }
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.value = 0.05;
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + duration);
  } catch (e) {
    // Audio indisponible : on ignore.
  }
}

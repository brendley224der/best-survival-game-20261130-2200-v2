// audio.js — every sound in Emberfall Vale is synthesised live with the
// Web Audio API: no audio files, nothing fetched. A chop, a pickup, a
// wolf's growl, fire crackle and a soft day-time birdsong.

export function createAudio() {
  return { ctx: null, muted: false, crackleTimer: 0, birdTimer: 4 };
}

export function ensureAudio(audio) {
  if (audio.ctx) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audio.ctx = new Ctx();
  } catch (e) {
    audio.ctx = null;
  }
}

function tone(audio, freq, dur, type, gainValue, slideTo) {
  if (!audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
  gain.gain.setValueAtTime(gainValue, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + dur);
}

function noiseBurst(audio, dur, gainValue, filterFreq) {
  if (!audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq || 1200;
  const gain = ctx.createGain();
  gain.gain.value = gainValue;
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start();
}

export function playSound(audio, name) {
  if (!audio.ctx || audio.muted) return;
  switch (name) {
    case 'chop': noiseBurst(audio, 0.09, 0.5, 900); tone(audio, 160, 0.08, 'triangle', 0.25, 90); break;
    case 'pickup': tone(audio, 660, 0.09, 'sine', 0.22); setTimeout(() => tone(audio, 880, 0.12, 'sine', 0.2), 70); break;
    case 'build': noiseBurst(audio, 0.16, 0.4, 700); tone(audio, 220, 0.14, 'triangle', 0.25, 330); break;
    case 'eat': tone(audio, 420, 0.1, 'sine', 0.2, 300); setTimeout(() => tone(audio, 520, 0.12, 'sine', 0.18), 90); break;
    case 'hurt': tone(audio, 200, 0.25, 'sawtooth', 0.3, 70); break;
    case 'wolf-die': tone(audio, 320, 0.4, 'sawtooth', 0.25, 60); break;
    case 'growl': tone(audio, 85, 0.7, 'sawtooth', 0.22, 55); tone(audio, 62, 0.7, 'square', 0.1, 48); break;
    case 'dawn': tone(audio, 523, 0.5, 'sine', 0.14); setTimeout(() => tone(audio, 659, 0.5, 'sine', 0.14), 180); setTimeout(() => tone(audio, 784, 0.7, 'sine', 0.14), 360); break;
    case 'gameover': tone(audio, 392, 0.6, 'triangle', 0.2, 370); setTimeout(() => tone(audio, 311, 0.9, 'triangle', 0.2, 294), 350); break;
    case 'denied': tone(audio, 140, 0.15, 'square', 0.12, 110); break;
    case 'cook': noiseBurst(audio, 0.2, 0.25, 2400); tone(audio, 520, 0.2, 'sine', 0.15, 700); break;
    default: break;
  }
}

// Ambient bed: fire crackle near a campfire, birdsong by day.
export function updateAmbient(audio, game, dt) {
  if (!audio.ctx || audio.muted) return;
  const nearFire = game.world.structures.some(
    (s) => s.kind === 'campfire' && Math.hypot(game.player.x - s.x, game.player.y - s.y) < 320,
  );
  audio.crackleTimer -= dt;
  if (nearFire && audio.crackleTimer <= 0) {
    audio.crackleTimer = 0.12 + Math.random() * 0.35;
    noiseBurst(audio, 0.05, 0.06 + Math.random() * 0.08, 3200);
  }
  audio.birdTimer -= dt;
  const dayTime = game.world.time < 0.5;
  if (dayTime && audio.birdTimer <= 0) {
    audio.birdTimer = 3 + Math.random() * 7;
    const base = 1800 + Math.random() * 1200;
    tone(audio, base, 0.12, 'sine', 0.05, base * 1.3);
    setTimeout(() => tone(audio, base * 1.1, 0.1, 'sine', 0.04), 140);
  }
}

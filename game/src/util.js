// util.js — small helpers shared by every Emberfall Vale module: a seeded
// random generator (so screenshot scenes are reproducible), math helpers and
// a tiny particle list the renderer draws.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

export function pickRandom(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

// A particle: a short-lived mote (ember, leaf, firefly, raindrop, snowflake)
// drawn by render.js. Spawned by world events, weather and the campfire.
export function makeParticle(kind, x, y, vx, vy, life, size, color) {
  return { kind, x, y, vx, vy, life, maxLife: life, size, color };
}

export function updateParticle(p, dt) {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.life -= dt;
  if (p.kind === 'ember') { p.vy -= 12 * dt; p.vx += Math.sin(p.life * 6) * 8 * dt; }
  if (p.kind === 'rain') { p.vy += 260 * dt; }
  if (p.kind === 'firefly') {
    p.vx += Math.sin(p.life * 3 + p.x * 0.05) * 14 * dt;
    p.vy += Math.cos(p.life * 2.4 + p.y * 0.05) * 14 * dt;
  }
  return p.life > 0;
}

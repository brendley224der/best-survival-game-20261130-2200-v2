// world.js — Emberfall Vale itself: procedural generation of the valley,
// its day/night cycle, weather, and the things built in it (campfire,
// shelter, spike trap). Everything is drawn from a seed, so the same seed
// always grows the same vale.

import { mulberry32, clamp, distance, pickRandom } from './util.js';

export const WORLD_WIDTH = 2600;
export const WORLD_HEIGHT = 1800;
export const DAY_LENGTH = 100; // seconds per full day

export const RESOURCE_KINDS = {
  tree: { name: 'Pine', hits: 3, yield: { wood: 3 }, label: 'Chop' },
  rock: { name: 'Boulder', hits: 3, yield: { stone: 3 }, label: 'Mine' },
  bush: { name: 'Berry Bush', hits: 1, yield: { berries: 3 }, label: 'Pick', regrow: 45 },
  tuft: { name: 'Flax Tuft', hits: 1, yield: { fiber: 2 }, label: 'Gather', regrow: 30 },
};

export function createWorld(seed) {
  const rng = mulberry32(seed);
  const world = {
    seed,
    time: 0.22, // 0..1 through the day; 0 = dawn, 0.5 = dusk
    day: 1,
    weather: 'clear', // clear | rain | embers
    weatherTimer: 40 + rng() * 40,
    resources: [],
    structures: [],
    particles: [],
    riverX: 1780 + Math.floor(rng() * 120),
    flowers: [],
    grassBlades: [],
  };

  const clearOfRiver = (x) => Math.abs(x - world.riverX) > 130;
  const clearOfSpawn = (x, y) => distance(x, y, WORLD_WIDTH / 2, WORLD_HEIGHT / 2) > 170;

  // Scatter the valley: pines in loose groves, boulders, berry bushes, flax.
  let guard = 0;
  const tryPlace = (kind, count, minGap) => {
    let placed = 0;
    while (placed < count && guard++ < 6000) {
      const x = 90 + rng() * (WORLD_WIDTH - 180);
      const y = 90 + rng() * (WORLD_HEIGHT - 180);
      if (!clearOfRiver(x) || !clearOfSpawn(x, y)) continue;
      let ok = true;
      for (const r of world.resources) {
        if (r.kind === kind && distance(x, y, r.x, r.y) < minGap) { ok = false; break; }
      }
      if (!ok) continue;
      world.resources.push({
        kind, x, y,
        hitsLeft: RESOURCE_KINDS[kind].hits,
        maxHits: RESOURCE_KINDS[kind].hits,
        regrowIn: 0,
        sway: rng() * Math.PI * 2,
        size: kind === 'tree' ? 0.85 + rng() * 0.45 : 0.8 + rng() * 0.4,
      });
      placed++;
    }
  };
  tryPlace('tree', 90, 70);
  tryPlace('rock', 34, 90);
  tryPlace('bush', 30, 110);
  tryPlace('tuft', 46, 80);

  // Wildflowers and grass texture, placed once and never moved.
  for (let i = 0; i < 260; i++) {
    const x = rng() * WORLD_WIDTH;
    const y = rng() * WORLD_HEIGHT;
    if (!clearOfRiver(x)) continue;
    world.flowers.push({
      x, y,
      color: pickRandom(rng, ['#e8b64c', '#d97b9c', '#f2ead8', '#9db8e8', '#e07a4c']),
      phase: rng() * Math.PI * 2,
    });
  }
  for (let i = 0; i < 900; i++) {
    const x = rng() * WORLD_WIDTH;
    const y = rng() * WORLD_HEIGHT;
    world.grassBlades.push({ x, y, lean: (rng() - 0.5) * 0.6, shade: rng() });
  }
  return world;
}

// Advance the clock, weather and regrowth. Returns 'nightfall' the moment
// the sun sets, so main.js can spawn the night's wolves.
export function updateWorld(world, dt) {
  const before = world.time;
  world.time += dt / DAY_LENGTH;
  if (world.time >= 1) {
    world.time -= 1;
    world.day += 1;
  }
  world.weatherTimer -= dt;
  if (world.weatherTimer <= 0) {
    world.weatherTimer = 45 + Math.random() * 55;
    const roll = Math.random();
    world.weather = roll < 0.55 ? 'clear' : roll < 0.8 ? 'rain' : 'embers';
  }
  for (const r of world.resources) {
    if (r.regrowIn > 0) {
      r.regrowIn -= dt;
      if (r.regrowIn <= 0) r.hitsLeft = r.maxHits;
    }
  }
  const crossedDusk = before < 0.5 && world.time >= 0.5;
  return crossedDusk ? 'nightfall' : null;
}

// 0 = noon brightness, 1 = deep night. Day holds until 0.42, dusk fades
// the light out over 0.42–0.62, night holds to 0.84, dawn returns by 0.96.
export function darknessAt(time) {
  if (time < 0.42) return 0;
  if (time < 0.62) return ((time - 0.42) / 0.2) * 0.92;
  if (time < 0.84) return 0.92;
  if (time < 0.96) return ((0.96 - time) / 0.12) * 0.92;
  return 0;
}

export function isNight(time) {
  return time >= 0.5 && time < 0.92;
}

export function timeLabel(world) {
  const t = world.time;
  if (t < 0.08) return 'Dawn';
  if (t < 0.32) return 'Morning';
  if (t < 0.5) return 'Afternoon';
  if (t < 0.62) return 'Dusk';
  if (t < 0.86) return 'Night';
  return 'Deep Night';
}

// Nearest harvestable resource within reach of (x, y), or null.
export function nearestResource(world, x, y, reach) {
  let best = null;
  let bestD = reach;
  for (const r of world.resources) {
    if (r.hitsLeft <= 0) continue;
    const d = distance(x, y, r.x, r.y);
    if (d < bestD) { best = r; bestD = d; }
  }
  return best;
}

export function nearestStructure(world, x, y, reach) {
  let best = null;
  let bestD = reach;
  for (const s of world.structures) {
    const d = distance(x, y, s.x, s.y);
    if (d < bestD) { best = s; bestD = d; }
  }
  return best;
}

export function structuresNear(world, x, y, radius, kind) {
  return world.structures.filter(
    (s) => (!kind || s.kind === kind) && distance(x, y, s.x, s.y) <= radius,
  );
}

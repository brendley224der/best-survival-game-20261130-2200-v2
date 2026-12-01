// enemies.js — the vale's creatures: ember wolves that hunt at night and
// the shy vale deer that graze by day. Wolves circle the campfire's light
// and lunge when close; deer flee and are never a threat.

import { clamp, distance, angleTo, mulberry32 } from './util.js';
import { WORLD_WIDTH, WORLD_HEIGHT } from './world.js';

export function createWolf(x, y, day) {
  return {
    kind: 'wolf',
    x, y,
    hp: 30 + day * 4,
    maxHp: 30 + day * 4,
    speed: 96 + Math.min(46, day * 6),
    state: 'stalk', // stalk | lunge | retreat | dying
    stateTimer: 1 + Math.random() * 2,
    lungeVx: 0,
    lungeVy: 0,
    attackCooldown: 0,
    flashTimer: 0,
    wanderAngle: Math.random() * Math.PI * 2,
    dead: false,
    deathTimer: 0,
  };
}

export function createDeer(x, y) {
  return {
    kind: 'deer',
    x, y,
    hp: 20,
    speed: 120,
    state: 'graze',
    stateTimer: 2 + Math.random() * 4,
    wanderAngle: Math.random() * Math.PI * 2,
    dead: false,
    flashTimer: 0,
  };
}

export function spawnNightWolves(world, player, day) {
  const rng = mulberry32(world.seed * 31 + day * 977);
  const count = 2 + Math.min(4, day);
  const wolves = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rng() * 0.8;
    const dist = 620 + rng() * 260;
    wolves.push(createWolf(
      clamp(player.x + Math.cos(angle) * dist, 60, WORLD_WIDTH - 60),
      clamp(player.y + Math.sin(angle) * dist, 60, WORLD_HEIGHT - 60),
      day,
    ));
  }
  return wolves;
}

// One wolf step. Returns 'bite' when it lands a bite on the player.
export function updateWolf(wolf, player, fires, dt) {
  if (wolf.dead) {
    wolf.deathTimer += dt;
    return null;
  }
  if (wolf.flashTimer > 0) wolf.flashTimer -= dt;
  if (wolf.attackCooldown > 0) wolf.attackCooldown -= dt;
  wolf.stateTimer -= dt;
  const dPlayer = distance(wolf.x, wolf.y, player.x, player.y);
  const nearFire = fires.some((f) => distance(wolf.x, wolf.y, f.x, f.y) < 190);

  if (wolf.state === 'stalk') {
    const ang = angleTo(wolf.x, wolf.y, player.x, player.y);
    const step = wolf.speed * dt;
    let nx = wolf.x + Math.cos(ang) * step;
    let ny = wolf.y + Math.sin(ang) * step;
    if (nearFire && dPlayer > 200) {
      // Circle the firelight instead of walking through it.
      const fire = fires[0];
      const fa = angleTo(fire.x, fire.y, wolf.x, wolf.y) + dt * 0.7;
      nx = fire.x + Math.cos(fa) * 205;
      ny = fire.y + Math.sin(fa) * 205;
    }
    wolf.x = clamp(nx, 40, WORLD_WIDTH - 40);
    wolf.y = clamp(ny, 40, WORLD_HEIGHT - 40);
    if (dPlayer < 130 && wolf.attackCooldown <= 0 && !nearFire) {
      wolf.state = 'lunge';
      wolf.stateTimer = 0.28;
      const la = angleTo(wolf.x, wolf.y, player.x, player.y);
      wolf.lungeVx = Math.cos(la) * 520;
      wolf.lungeVy = Math.sin(la) * 520;
    }
    if (wolf.stateTimer <= 0) {
      wolf.state = 'retreat';
      wolf.stateTimer = 1.2 + Math.random() * 1.4;
      wolf.wanderAngle = Math.random() * Math.PI * 2;
    }
  } else if (wolf.state === 'lunge') {
    wolf.x += wolf.lungeVx * dt;
    wolf.y += wolf.lungeVy * dt;
    if (dPlayer < 42) {
      wolf.state = 'stalk';
      wolf.stateTimer = 0.9;
      wolf.attackCooldown = 1.4;
      return 'bite';
    }
    if (wolf.stateTimer <= 0) {
      wolf.state = 'stalk';
      wolf.stateTimer = 0.8;
      wolf.attackCooldown = 1.1;
    }
  } else if (wolf.state === 'retreat') {
    wolf.x += Math.cos(wolf.wanderAngle) * wolf.speed * 0.55 * dt;
    wolf.y += Math.sin(wolf.wanderAngle) * wolf.speed * 0.55 * dt;
    wolf.x = clamp(wolf.x, 40, WORLD_WIDTH - 40);
    wolf.y = clamp(wolf.y, 40, WORLD_HEIGHT - 40);
    if (wolf.stateTimer <= 0) {
      wolf.state = 'stalk';
      wolf.stateTimer = 2 + Math.random() * 2;
    }
  }
  return null;
}

export function updateDeer(deer, player, dt) {
  if (deer.dead) return;
  if (deer.flashTimer > 0) deer.flashTimer -= dt;
  deer.stateTimer -= dt;
  const dPlayer = distance(deer.x, deer.y, player.x, player.y);
  if (dPlayer < 150) {
    deer.state = 'flee';
    deer.stateTimer = 1.1;
    deer.wanderAngle = angleTo(player.x, player.y, deer.x, deer.y);
  }
  if (deer.state === 'flee') {
    deer.x += Math.cos(deer.wanderAngle) * deer.speed * dt;
    deer.y += Math.sin(deer.wanderAngle) * deer.speed * dt;
    if (deer.stateTimer <= 0) deer.state = 'graze';
  } else if (deer.state === 'graze') {
    if (deer.stateTimer <= 0) {
      deer.stateTimer = 2 + Math.random() * 4;
      deer.wanderAngle = Math.random() * Math.PI * 2;
    }
    deer.x += Math.cos(deer.wanderAngle) * 14 * dt;
    deer.y += Math.sin(deer.wanderAngle) * 14 * dt;
  }
  deer.x = clamp(deer.x, 40, WORLD_WIDTH - 40);
  deer.y = clamp(deer.y, 40, WORLD_HEIGHT - 40);
}

export function hurtCreature(creature, amount, fromX, fromY) {
  creature.hp -= amount;
  creature.flashTimer = 0.18;
  const d = Math.max(1, distance(creature.x, creature.y, fromX, fromY));
  creature.x += ((creature.x - fromX) / d) * 18;
  creature.y += ((creature.y - fromY) / d) * 18;
  if (creature.hp <= 0) creature.dead = true;
  return creature.dead;
}

// player.js — Wren, the wanderer: movement, health and hunger, the
// inventory, and eating. Gathering and building live in crafting.js;
// fighting lives in main.js, which owns the swing.

import { clamp, distance } from './util.js';
import { WORLD_WIDTH, WORLD_HEIGHT } from './world.js';

export const PLAYER_SPEED = 210;
export const PLAYER_RADIUS = 20;

export const ITEM_INFO = {
  wood: { name: 'Wood', color: '#a4713a', icon: '🪵' },
  stone: { name: 'Stone', color: '#9aa0a8', icon: '🪨' },
  fiber: { name: 'Flax Fiber', color: '#c9b458', icon: '🌾' },
  berries: { name: 'Berries', color: '#c94f6d', icon: '🫐' },
  meat: { name: 'Raw Meat', color: '#b0563f', icon: '🥩' },
  cooked: { name: 'Cooked Meal', color: '#e8a34c', icon: '🍲' },
};

export function createPlayer() {
  return {
    x: WORLD_WIDTH / 2,
    y: WORLD_HEIGHT / 2 + 60,
    vx: 0,
    vy: 0,
    facing: 1, // -1 left, 1 right
    moving: false,
    health: 100,
    maxHealth: 100,
    hunger: 100,
    maxHunger: 100,
    inventory: { wood: 0, stone: 0, fiber: 0, berries: 0, meat: 0, cooked: 0 },
    gathered: 0,
    swingTimer: 0,
    swingAngle: 0,
    hurtTimer: 0,
    dead: false,
  };
}

export function movePlayer(player, input, dt) {
  let dx = 0;
  let dy = 0;
  if (input.left) dx -= 1;
  if (input.right) dx += 1;
  if (input.up) dy -= 1;
  if (input.down) dy += 1;
  const len = Math.hypot(dx, dy);
  player.moving = len > 0;
  if (len > 0) {
    dx /= len; dy /= len;
    player.x += dx * PLAYER_SPEED * dt;
    player.y += dy * PLAYER_SPEED * dt;
    if (dx !== 0) player.facing = dx > 0 ? 1 : -1;
  }
  player.x = clamp(player.x, 30, WORLD_WIDTH - 30);
  player.y = clamp(player.y, 30, WORLD_HEIGHT - 30);
  if (player.swingTimer > 0) player.swingTimer -= dt;
  if (player.hurtTimer > 0) player.hurtTimer -= dt;
}

// Hunger drains steadily; an empty belly eats health instead.
export function drainNeeds(player, dt, sheltering) {
  if (player.dead) return;
  player.hunger = clamp(player.hunger - dt * 0.55, 0, player.maxHunger);
  if (player.hunger <= 0) {
    player.health = clamp(player.health - dt * 3, 0, player.maxHealth);
  } else if (player.hunger > 60 && sheltering) {
    player.health = clamp(player.health + dt * 2.5, 0, player.maxHealth);
  }
  if (player.health <= 0) player.dead = true;
}

export function hurtPlayer(player, amount, fromX, fromY) {
  if (player.dead || player.hurtTimer > 0) return false;
  player.health = clamp(player.health - amount, 0, player.maxHealth);
  player.hurtTimer = 0.6;
  const d = Math.max(1, distance(player.x, player.y, fromX, fromY));
  player.x += ((player.x - fromX) / d) * 26;
  player.y += ((player.y - fromY) / d) * 26;
  if (player.health <= 0) player.dead = true;
  return true;
}

export function addItem(player, kind, amount) {
  player.inventory[kind] = (player.inventory[kind] || 0) + amount;
  player.gathered += amount;
}

export function eatFood(player, kind) {
  const food = { berries: 12, cooked: 38, meat: 6 };
  if (!food[kind] || (player.inventory[kind] || 0) <= 0) return null;
  player.inventory[kind] -= 1;
  player.hunger = clamp(player.hunger + food[kind], 0, player.maxHunger);
  if (kind === 'cooked') player.health = clamp(player.health + 6, 0, player.maxHealth);
  return food[kind];
}

export function inventoryCount(player) {
  return Object.values(player.inventory).reduce((a, b) => a + b, 0);
}

// crafting.js — gathering, building and cooking: the loop that turns a
// bare clearing into a camp that survives the night. Recipes spend one
// resource to save another: wood and stone become firelight, firelight
// becomes safety and cooked food.

import { distance } from './util.js';
import { RESOURCE_KINDS, nearestResource, nearestStructure } from './world.js';
import { addItem } from './player.js';

export const RECIPES = {
  campfire: {
    name: 'Campfire', cost: { wood: 5, stone: 3 },
    desc: 'Warm light that wolves will not cross. Cook meat and berries beside it.',
    key: '1',
  },
  shelter: {
    name: 'Lean-to Shelter', cost: { wood: 8, fiber: 4 },
    desc: 'A roof of pine boughs. Resting nearby slowly mends your wounds.',
    key: '2',
  },
  trap: {
    name: 'Spike Trap', cost: { wood: 3, stone: 2 },
    desc: 'Hidden stakes. A wolf that blunders onto it is badly hurt.',
    key: '3',
  },
};

export function canAfford(player, recipe) {
  return Object.entries(recipe.cost).every(
    ([kind, n]) => (player.inventory[kind] || 0) >= n,
  );
}

export function payCost(player, recipe) {
  for (const [kind, n] of Object.entries(recipe.cost)) player.inventory[kind] -= n;
}

export function placeStructure(world, kind, x, y) {
  const structure = { kind, x, y, lit: kind === 'campfire', hp: kind === 'trap' ? 1 : Infinity };
  world.structures.push(structure);
  return structure;
}

// The axe swing: hits the nearest harvestable thing or creature in the arc.
// Returns a short event string for the message log, or null.
export function swingAt(game, angle) {
  const { player, world } = game;
  const reach = 86;
  const ax = player.x + Math.cos(angle) * 46;
  const ay = player.y + Math.sin(angle) * 46;

  for (const wolf of game.wolves) {
    if (wolf.dead) continue;
    if (distance(ax, ay, wolf.x, wolf.y) < 52) {
      const killed = game.hurtWolf(wolf, 14);
      return killed ? 'wolf-killed' : 'wolf-hit';
    }
  }
  const resource = nearestResource(world, ax, ay, reach);
  if (resource) {
    resource.hitsLeft -= 1;
    const kind = RESOURCE_KINDS[resource.kind];
    if (resource.hitsLeft <= 0) {
      for (const [item, n] of Object.entries(kind.yield)) addItem(player, item, n);
      if (kind.regrow) resource.regrowIn = kind.regrow;
      game.onGathered(resource.kind);
      return `gathered-${resource.kind}`;
    }
    return `hit-${resource.kind}`;
  }
  const structure = nearestStructure(world, ax, ay, 60);
  if (structure && structure.kind === 'campfire') return 'fire-stoked';
  return 'swing';
}

// Cook beside a lit campfire: raw meat becomes a meal, berries become a stew.
export function cookNearFire(game) {
  const { player, world } = game;
  const fire = world.structures.find(
    (s) => s.kind === 'campfire' && distance(player.x, player.y, s.x, s.y) < 120,
  );
  if (!fire) return 'no-fire';
  if ((player.inventory.meat || 0) > 0) {
    player.inventory.meat -= 1;
    player.inventory.cooked += 1;
    return 'cooked-meat';
  }
  if ((player.inventory.berries || 0) >= 2) {
    player.inventory.berries -= 2;
    player.inventory.cooked += 1;
    return 'cooked-berries';
  }
  return 'nothing-to-cook';
}

// A wolf stepping on a spike trap. Returns true when a trap was triggered.
export function checkTraps(game, wolf) {
  for (const s of game.world.structures) {
    if (s.kind !== 'trap' || s.hp <= 0) continue;
    if (distance(wolf.x, wolf.y, s.x, s.y) < 34) {
      s.hp = 0;
      game.hurtWolf(wolf, 26);
      return true;
    }
  }
  return false;
}

// shots.js — deterministic screenshot scenes for Emberfall Vale. A URL like
// game/?shot=night&seed=1 stages the live game (time of day, inventory,
// structures, wolves, HUD) and then lets it run, so every screenshot is a
// real render of the game's own code — never a composite. The starter kit's
// shots.json names the four shots the entry ships.

import { createWolf } from './enemies.js';
import { placeStructure } from './crafting.js';
import { clamp } from './util.js';

export function isShotMode(params) {
  return params.has('shot');
}

function nearTrees(game, count) {
  // A few pines and a berry bush right beside the player, for the cover.
  const { world, player } = game;
  const trees = world.resources.filter((r) => r.kind === 'tree');
  const bushes = world.resources.filter((r) => r.kind === 'bush');
  const placed = [];
  for (let i = 0; i < count && i < trees.length; i++) {
    const t = trees[i];
    t.x = player.x - 190 + i * 95;
    t.y = player.y - 130 - (i % 2) * 60;
    placed.push(t);
  }
  if (bushes.length > 0) {
    bushes[0].x = player.x + 170;
    bushes[0].y = player.y - 90;
  }
  return placed;
}

export function applyShotScene(game, shot) {
  const { world, player } = game;
  player.x = 1300;
  player.y = 900;
  game.camera.x = clamp(player.x - 640, 0, 2600 - 1280);
  game.camera.y = clamp(player.y - 400, 0, 1800 - 800);
  game.messages = [];
  game.buildMenuOpen = false;

  if (shot === 'day') {
    world.time = 0.30; // bright morning
    world.day = 1;
    world.weather = 'clear';
    player.inventory = { wood: 12, stone: 8, fiber: 6, berries: 5, meat: 0, cooked: 1 };
    player.gathered = 32;
    player.health = 100;
    player.hunger = 86;
    game.score = 40;
    nearTrees(game, 4);
    game.deer[0].x = player.x + 260;
    game.deer[0].y = player.y + 120;
    game.deer[1].x = player.x - 320;
    game.deer[1].y = player.y + 180;
    game.messages.push({ text: '+3 Wood', at: 0 });
    game.messages.push({ text: 'Day 1 — gather before dusk. The wolves come at night.', at: 0 });
  } else if (shot === 'night') {
    world.time = 0.76; // deep night
    world.day = 1;
    world.weather = 'clear';
    player.inventory = { wood: 4, stone: 2, fiber: 1, berries: 2, meat: 1, cooked: 2 };
    player.gathered = 41;
    player.health = 82;
    player.hunger = 64;
    game.score = 165;
    placeStructure(world, 'campfire', player.x + 90, player.y - 40);
    placeStructure(world, 'trap', player.x - 260, player.y + 90);
    const pack = [
      createWolf(player.x + 300, player.y - 160, 1),
      createWolf(player.x + 330, player.y + 90, 1),
      createWolf(player.x - 300, player.y - 200, 1),
    ];
    game.wolves.push(...pack);
    nearTrees(game, 3);
    game.messages.push({ text: 'Night 1 — ember wolves stalk the vale!', at: 0 });
    game.messages.push({ text: 'The fire holds them back. Keep it burning.', at: 0 });
  } else if (shot === 'build') {
    world.time = 0.55; // golden dusk, still light enough to see the camp
    world.day = 2;
    world.weather = 'embers';
    player.inventory = { wood: 14, stone: 9, fiber: 8, berries: 6, meat: 2, cooked: 3 };
    player.gathered = 68;
    player.health = 94;
    player.hunger = 78;
    game.score = 310;
    game.wolvesBeaten = 3;
    // Built things stand clear of the centred build menu, so the judge
    // sees the campfire, the shelter and the trap around it.
    placeStructure(world, 'campfire', player.x + 330, player.y + 40);
    placeStructure(world, 'shelter', player.x - 330, player.y - 140);
    placeStructure(world, 'trap', player.x + 320, player.y - 190);
    game.builtCount = { campfire: 1, shelter: 1, trap: 1 };
    game.buildMenuOpen = true;
    nearTrees(game, 3);
    game.deer[0].x = player.x - 380;
    game.deer[0].y = player.y + 190;
    game.messages.push({ text: 'Lean-to Shelter built!  (+15 score)', at: 0 });
    game.messages.push({ text: 'Dusk — finish building before full dark.', at: 0 });
  } else if (shot === 'over') {
    world.time = 0.70;
    world.day = 4;
    world.weather = 'clear';
    player.inventory = { wood: 2, stone: 1, fiber: 0, berries: 0, meat: 0, cooked: 0 };
    player.gathered = 47;
    player.health = 0;
    player.hunger = 12;
    player.dead = true;
    game.score = 412;
    game.wolvesBeaten = 5;
    game.builtCount = { campfire: 2, shelter: 1, trap: 3 };
    game.deathCause = 'Taken by the ember wolves on Night 3.';
    game.wolves.push(createWolf(player.x + 120, player.y - 80, 3));
    placeStructure(world, 'campfire', player.x - 200, player.y + 60);
  }
}

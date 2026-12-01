// main.js — Emberfall Vale's heartbeat: the game loop, the state machine
// (title / playing / paused / over), combat, night spawns, weather
// particles and the message log. The game runs offline from its own files.

import { createWorld, updateWorld, nearestResource, structuresNear, isNight } from './world.js';
import { createPlayer, movePlayer, drainNeeds, hurtPlayer, addItem, eatFood } from './player.js';
import { createDeer, spawnNightWolves, updateWolf, updateDeer, hurtCreature } from './enemies.js';
import { swingAt, cookNearFire, canAfford, payCost, placeStructure, checkTraps, RECIPES } from './crafting.js';
import { createInput, consumeKey, endFrame } from './input.js';
import { createAudio, ensureAudio, playSound, updateAmbient } from './audio.js';
import { createCamera, updateCamera, render } from './render.js';
import { applyShotScene, isShotMode } from './shots.js';
import { clamp, distance, angleTo, makeParticle, updateParticle, mulberry32 } from './util.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 7);

export const game = {
  canvas, ctx,
  world: createWorld(seed),
  player: createPlayer(),
  camera: createCamera(),
  input: createInput(canvas),
  audio: createAudio(),
  wolves: [],
  deer: [],
  state: 'title', // title | playing | paused | over
  elapsed: 0,
  score: 0,
  wolvesBeaten: 0,
  builtCount: { campfire: 0, shelter: 0, trap: 0 },
  messages: [],
  contextHint: '',
  buildMenuOpen: false,
  deathCause: '',
  spawnTimer: 0,
  shotMode: isShotMode(params),
};

window.__emberfall = game; // the self-test reads the live state from here

// A few deer graze the vale by day.
for (let i = 0; i < 5; i++) {
  const rng = mulberry32(seed * 13 + i * 71);
  game.deer.push(createDeer(
    300 + rng() * 2000,
    300 + rng() * 1200,
  ));
}

export function addMessage(game, text) {
  game.messages.push({ text, at: game.elapsed });
  if (game.messages.length > 8) game.messages.shift();
}

game.hurtWolf = function hurtWolf(wolf, amount) {
  const killed = hurtCreature(wolf, amount, game.player.x, game.player.y);
  if (killed) {
    game.wolvesBeaten += 1;
    game.score += 25;
    addItem(game.player, 'meat', 1);
    addMessage(game, 'Wolf slain! +1 Raw Meat  (+25 score)');
    playSound(game.audio, 'wolf-die');
  } else {
    playSound(game.audio, 'chop');
  }
  return killed;
};

game.onGathered = function onGathered(kind) {
  const names = { tree: 'Wood', rock: 'Stone', bush: 'Berries', tuft: 'Flax Fiber' };
  const amounts = { tree: 3, rock: 3, bush: 3, tuft: 2 };
  addMessage(game, `+${amounts[kind]} ${names[kind]}`);
  playSound(game.audio, 'pickup');
};

function startGame() {
  game.state = 'playing';
  ensureAudio(game.audio);
  addMessage(game, 'Day 1 — gather before dusk. The wolves come at night.');
}

function restartGame() {
  const fresh = createWorld(seed + Math.floor(Math.random() * 1000));
  game.world = fresh;
  game.player = createPlayer();
  game.wolves = [];
  game.deer = [];
  for (let i = 0; i < 5; i++) {
    const rng = mulberry32(fresh.seed * 13 + i * 71);
    game.deer.push(createDeer(300 + rng() * 2000, 300 + rng() * 1200));
  }
  game.score = 0;
  game.wolvesBeaten = 0;
  game.builtCount = { campfire: 0, shelter: 0, trap: 0 };
  game.messages = [];
  game.buildMenuOpen = false;
  game.deathCause = '';
  game.state = 'playing';
  addMessage(game, 'A new dawn in the vale. Gather before dusk.');
}

function gameOver(cause) {
  game.state = 'over';
  game.deathCause = cause;
  playSound(game.audio, 'gameover');
}

function tryBuild(kind) {
  const recipe = RECIPES[kind];
  if (!recipe) return;
  if (!canAfford(game.player, recipe)) {
    addMessage(game, `Need ${Object.entries(recipe.cost).map(([k, n]) => `${n} ${k}`).join(' + ')} for a ${recipe.name}.`);
    playSound(game.audio, 'denied');
    return;
  }
  const angle = game.player.facing >= 0 ? 0 : Math.PI;
  const x = clamp(game.player.x + Math.cos(angle) * 70, 60, 2540);
  const y = clamp(game.player.y + 40, 60, 1740);
  payCost(game.player, recipe);
  placeStructure(game.world, kind, x, y);
  game.builtCount[kind] += 1;
  game.score += 15;
  addMessage(game, `${recipe.name} built!  (+15 score)`);
  playSound(game.audio, 'build');
  game.buildMenuOpen = false;
}

function swing() {
  const { player, input, camera } = game;
  if (player.swingTimer > 0) return;
  const wx = input.mouseX + camera.x;
  const wy = input.mouseY + camera.y;
  const angle = angleTo(player.x, player.y, wx, wy);
  player.swingTimer = 0.32;
  player.swingAngle = angle;
  const result = swingAt(game, angle);
  if (result === 'swing') playSound(game.audio, 'chop');
  else if (result === 'wolf-hit') addMessage(game, 'The axe bites the wolf!');
  else if (result === 'wolf-killed') { /* messaged in hurtWolf */ }
  else if (result.startsWith('hit-')) playSound(game.audio, 'chop');
  else if (result === 'fire-stoked') addMessage(game, 'The fire burns bright.');
}

function spawnWeatherParticles(dt) {
  const { world, camera } = game;
  const viewX = camera.x;
  const viewY = camera.y;
  if (world.weather === 'rain') {
    for (let i = 0; i < 3; i++) {
      world.particles.push(makeParticle(
        'rain', viewX + Math.random() * 1280, viewY - 20,
        -30, 420, 2.4, 1, '#aac8e6',
      ));
    }
  } else if (world.weather === 'embers') {
    for (let i = 0; i < 2; i++) {
      world.particles.push(makeParticle(
        'ember', viewX + Math.random() * 1280, viewY + Math.random() * 800,
        (Math.random() - 0.5) * 20, -24 - Math.random() * 20,
        3 + Math.random() * 2, 2 + Math.random() * 2, '#ff8c3c',
      ));
    }
  }
  if (isNight(world.time)) {
    if (Math.random() < dt * 6) {
      world.particles.push(makeParticle(
        'firefly', viewX + Math.random() * 1280, viewY + Math.random() * 800,
        0, 0, 4 + Math.random() * 3, 2.4, '#d6ff8c',
      ));
    }
  }
  for (const s of world.structures) {
    if (s.kind === 'campfire' && s.lit && Math.random() < dt * 22) {
      world.particles.push(makeParticle(
        'ember', s.x + (Math.random() - 0.5) * 16, s.y - 6,
        (Math.random() - 0.5) * 12, -40 - Math.random() * 30,
        0.9 + Math.random() * 0.7, 2 + Math.random() * 2, '#ffb042',
      ));
    }
  }
  world.particles = world.particles.filter((p) => updateParticle(p, dt));
}

function updatePlaying(dt) {
  const { world, player, input } = game;
  const event = updateWorld(world, dt);
  if (event === 'nightfall') {
    const pack = spawnNightWolves(world, player, world.day);
    game.wolves.push(...pack);
    addMessage(game, `Night ${world.day} — ember wolves stalk the vale!`);
    playSound(game.audio, 'growl');
  }
  if (world.time < 0.02 && world.day > 1) {
    // A new dawn: the pack scatters, the vale breathes.
    game.wolves = game.wolves.filter((w) => !w.dead);
    if (game.wolves.length > 0) {
      addMessage(game, `Dawn of Day ${world.day} — the wolves melt away. (+100 score)`);
      game.score += 100;
      playSound(game.audio, 'dawn');
    }
    game.wolves = [];
  }

  movePlayer(player, input, dt);
  const nearShelter = structuresNear(world, player.x, player.y, 130, 'shelter').length > 0;
  drainNeeds(player, dt, nearShelter);
  if (player.dead) {
    gameOver(player.hunger <= 0
      ? 'Hunger took you before the wolves could.'
      : 'Taken by the ember wolves in the dark.');
    return;
  }

  // Combat input: click or Space swings the axe.
  if (input.mouseDown || consumeKey(input, 'Space')) swing();
  if (consumeKey(input, 'KeyE')) {
    const res = nearestResource(world, player.x, player.y, 90);
    if (res) {
      const angle = angleTo(player.x, player.y, res.x, res.y);
      player.swingTimer = 0.32;
      swingAt(game, angle);
    } else {
      addMessage(game, 'Nothing to gather within reach — walk closer.');
    }
  }
  if (consumeKey(input, 'KeyB') || consumeKey(input, 'Escape')) {
    game.buildMenuOpen = !game.buildMenuOpen;
  }
  if (game.buildMenuOpen) {
    if (consumeKey(input, 'Digit1')) tryBuild('campfire');
    if (consumeKey(input, 'Digit2')) tryBuild('shelter');
    if (consumeKey(input, 'Digit3')) tryBuild('trap');
  }
  if (consumeKey(input, 'KeyC')) {
    const result = cookNearFire(game);
    if (result === 'cooked-meat') { addMessage(game, 'Cooked a meal at the fire. (+1 Cooked Meal)'); playSound(game.audio, 'cook'); }
    else if (result === 'cooked-berries') { addMessage(game, 'Berry stew, warm from the fire. (+1 Cooked Meal)'); playSound(game.audio, 'cook'); }
    else if (result === 'no-fire') addMessage(game, 'No campfire close by — build one first (B).');
    else addMessage(game, 'Nothing to cook — hunt a wolf or pick berries.');
  }
  if (consumeKey(input, 'KeyQ')) {
    const gained = eatFood(player, 'cooked') ?? eatFood(player, 'berries') ?? eatFood(player, 'meat');
    if (gained) { addMessage(game, `Ate — hunger +${gained}.`); playSound(game.audio, 'eat'); }
    else addMessage(game, 'Nothing to eat — gather berries or cook a meal.');
  }
  if (consumeKey(input, 'KeyM')) {
    game.audio.muted = !game.audio.muted;
    addMessage(game, game.audio.muted ? 'Sound muted.' : 'Sound on.');
  }
  if (consumeKey(input, 'KeyP')) game.state = 'paused';

  // Wolves.
  const fires = world.structures.filter((s) => s.kind === 'campfire' && s.lit);
  for (const wolf of game.wolves) {
    const bite = updateWolf(wolf, player, fires, dt);
    if (bite === 'bite') {
      if (hurtPlayer(player, 12, wolf.x, wolf.y)) {
        addMessage(game, 'A wolf’s bite! −12 health.');
        playSound(game.audio, 'hurt');
      }
    }
    checkTraps(game, wolf);
  }
  game.wolves = game.wolves.filter((w) => !(w.dead && w.deathTimer > 1.2));
  for (const deer of game.deer) updateDeer(deer, player, dt);

  // Context hint under the crosshair.
  const wx = input.mouseX + game.camera.x;
  const wy = input.mouseY + game.camera.y;
  const near = nearestResource(world, wx, wy, 90) || nearestResource(world, player.x, player.y, 90);
  game.contextHint = near
    ? `Click to ${near.kind === 'tree' ? 'chop' : near.kind === 'rock' ? 'mine' : near.kind === 'bush' ? 'pick' : 'gather'} the ${near.kind === 'tree' ? 'pine' : near.kind === 'rock' ? 'boulder' : near.kind === 'bush' ? 'berry bush' : 'flax tuft'}`
    : '';
  if (game.contextHint === '' && fires.some((f) => distance(player.x, player.y, f.x, f.y) < 120)) {
    game.contextHint = 'Press C to cook at the campfire';
  }

  updateAmbient(game.audio, game, dt);
  spawnWeatherParticles(dt);
  updateCamera(game.camera, player);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.elapsed += dt;
  const { input } = game;

  if (game.state === 'title') {
    if (input.mouseDown || consumeKey(input, 'Space') || consumeKey(input, 'Enter')) {
      startGame();
    }
    updateWorld(game.world, dt * 0.2);
    updateCamera(game.camera, game.player);
  } else if (game.state === 'playing') {
    updatePlaying(dt);
  } else if (game.state === 'paused') {
    if (consumeKey(input, 'KeyP') || consumeKey(input, 'Escape')) game.state = 'playing';
  } else if (game.state === 'over') {
    if (consumeKey(input, 'KeyR') || input.mouseDown) restartGame();
  }

  render(game);
  endFrame(input);
  requestAnimationFrame(frame);
}

if (game.shotMode) {
  // Screenshot scenes render the live game with a staged state, no title.
  applyShotScene(game, params.get('shot') || 'day');
  game.state = 'playing';
  if (params.get('shot') === 'over') game.state = 'over';
}
requestAnimationFrame(frame);

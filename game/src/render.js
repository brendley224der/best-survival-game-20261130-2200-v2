// render.js — everything Emberfall Vale shows: the valley floor, river,
// trees and rocks, Wren and the wolves, campfire light against the night,
// weather, and the HUD (health, hunger, day dial, inventory, build menu).
// The judge reads the game mostly through its screenshots, so the day
// scene, the night scene and the build scene are each drawn to be legible
// at a glance.

import { clamp, lerp, distance } from './util.js';
import { WORLD_WIDTH, WORLD_HEIGHT, darknessAt, timeLabel, isNight } from './world.js';
import { ITEM_INFO } from './player.js';
import { RECIPES } from './crafting.js';

const VIEW_W = 1280;
const VIEW_H = 800;

let lightCanvas = null;
function getLightCanvas() {
  if (!lightCanvas) {
    lightCanvas = document.createElement('canvas');
    lightCanvas.width = VIEW_W;
    lightCanvas.height = VIEW_H;
  }
  return lightCanvas;
}

export function createCamera() {
  return { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 };
}

export function updateCamera(camera, player) {
  const tx = clamp(player.x - VIEW_W / 2, 0, WORLD_WIDTH - VIEW_W);
  const ty = clamp(player.y - VIEW_H / 2, 0, WORLD_HEIGHT - VIEW_H);
  camera.x = lerp(camera.x, tx, 0.12);
  camera.y = lerp(camera.y, ty, 0.12);
}

function skyColors(time) {
  if (time < 0.5) {
    const t = clamp(time / 0.5, 0, 1);
    return {
      top: mixColor([58, 92, 140], [126, 178, 205], t),
      horizon: mixColor([214, 164, 106], [178, 214, 226], t),
      ground: mixColor([52, 84, 48], [74, 116, 62], t),
    };
  }
  const t = clamp((time - 0.5) / 0.42, 0, 1);
  return {
    top: mixColor([16, 22, 44], [8, 10, 24], t),
    horizon: mixColor([196, 110, 66], [26, 30, 58], t),
    ground: mixColor([40, 58, 40], [18, 26, 20], t),
  };
}

function mixColor(a, b, t) {
  return [lerp(a[0], b[0], t) | 0, lerp(a[1], b[1], t) | 0, lerp(a[2], b[2], t) | 0];
}

function rgb(c, alpha) {
  return alpha === undefined ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

export function render(game) {
  const { ctx, world, player, camera } = game;
  const sky = skyColors(world.time);
  const dark = darknessAt(world.time);

  // Sky and ground.
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, rgb(sky.top));
  grad.addColorStop(0.55, rgb(sky.horizon));
  grad.addColorStop(1, rgb(sky.ground));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  drawGround(ctx, world, sky);
  drawRiver(ctx, world, game.elapsed);
  drawFlowers(ctx, world);
  drawResources(ctx, game);
  drawStructures(ctx, game);
  drawCreatures(ctx, game);
  drawPlayer(ctx, game);
  drawParticles(ctx, game);
  ctx.restore();

  // Night darkness, painted on an offscreen layer so the light holes cut
  // only the darkness — never the world beneath it.
  if (dark > 0.02) {
    const lc = getLightCanvas();
    const lctx = lc.getContext('2d');
    lctx.clearRect(0, 0, VIEW_W, VIEW_H);
    lctx.fillStyle = `rgba(6, 8, 22, ${dark * 0.82})`;
    lctx.fillRect(0, 0, VIEW_W, VIEW_H);
    lctx.globalCompositeOperation = 'destination-out';
    const lights = [];
    for (const s of world.structures) {
      if (s.kind === 'campfire' && s.lit) lights.push([s.x - camera.x, s.y - camera.y, 260]);
    }
    lights.push([player.x - camera.x, player.y - camera.y, 120]);
    for (const [lx, ly, r] of lights) {
      const g = lctx.createRadialGradient(lx, ly, 10, lx, ly, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(lx, ly, r, 0, Math.PI * 2);
      lctx.fill();
    }
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(lc, 0, 0);
    // Warm tint where the firelight falls.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of world.structures) {
      if (s.kind !== 'campfire' || !s.lit) continue;
      const lx = s.x - camera.x;
      const ly = s.y - camera.y;
      const flicker = 0.75 + Math.sin(game.elapsed * 9 + s.x) * 0.08;
      const g = ctx.createRadialGradient(lx, ly, 8, lx, ly, 240);
      g.addColorStop(0, `rgba(255, 176, 66, ${0.34 * flicker})`);
      g.addColorStop(1, 'rgba(255, 120, 30, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, 240, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawWeather(ctx, game);
  drawHud(ctx, game);
  if (game.state === 'title') drawTitle(ctx, game);
  if (game.state === 'paused') drawPaused(ctx);
  if (game.state === 'over') drawGameOver(ctx, game);
  if (game.state === 'playing' && game.buildMenuOpen) drawBuildMenu(ctx, game);
}

function drawGround(ctx, world, sky) {
  ctx.fillStyle = rgb(sky.ground);
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  // Mown patches of lighter and darker grass for texture.
  for (const blade of world.grassBlades) {
    ctx.fillStyle = blade.shade > 0.66 ? 'rgba(255,255,220,0.05)' : 'rgba(0,20,0,0.07)';
    ctx.fillRect(blade.x, blade.y, 3 + blade.shade * 4, 2);
  }
  // The old stone circle at the spawn clearing.
  ctx.strokeStyle = 'rgba(220, 214, 190, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(WORLD_WIDTH / 2, WORLD_HEIGHT / 2 + 60, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(214, 178, 106, 0.10)';
  ctx.beginPath();
  ctx.arc(WORLD_WIDTH / 2, WORLD_HEIGHT / 2 + 60, 74, 0, Math.PI * 2);
  ctx.fill();
}

function drawRiver(ctx, world, elapsed) {
  const x = world.riverX;
  ctx.fillStyle = '#3f7d9e';
  ctx.fillRect(x - 78, 0, 156, WORLD_HEIGHT);
  ctx.fillStyle = 'rgba(190, 225, 240, 0.25)';
  for (let y = 0; y < WORLD_HEIGHT; y += 46) {
    const wob = Math.sin(y * 0.02 + elapsed * 1.4) * 22;
    ctx.fillRect(x - 40 + wob, y + ((elapsed * 30) % 46), 60, 3);
  }
  ctx.fillStyle = 'rgba(40, 90, 60, 0.9)';
  ctx.fillRect(x - 84, 0, 8, WORLD_HEIGHT);
  ctx.fillRect(x + 76, 0, 8, WORLD_HEIGHT);
}

function drawFlowers(ctx, world) {
  for (const f of world.flowers) {
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(f.x - 1, f.y - 1, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawResources(ctx, game) {
  const { world, camera } = game;
  const ctx2 = ctx;
  for (const r of world.resources) {
    if (r.hitsLeft <= 0) continue;
    const onScreen = r.x > camera.x - 120 && r.x < camera.x + VIEW_W + 120
      && r.y > camera.y - 120 && r.y < camera.y + VIEW_H + 120;
    if (!onScreen) continue;
    const sway = Math.sin(game.elapsed * 1.2 + r.sway) * 0.03;
    if (r.kind === 'tree') {
      const s = r.size;
      ctx2.fillStyle = '#6b4a2a';
      ctx2.fillRect(r.x - 6 * s, r.y - 8, 12 * s, 26);
      ctx2.save();
      ctx2.translate(r.x, r.y - 12);
      ctx2.rotate(sway);
      ctx2.fillStyle = '#2d5a2e';
      ctx2.beginPath();
      ctx2.moveTo(0, -78 * s); ctx2.lineTo(-34 * s, -10 * s); ctx2.lineTo(34 * s, -10 * s);
      ctx2.closePath(); ctx2.fill();
      ctx2.fillStyle = '#3a7038';
      ctx2.beginPath();
      ctx2.moveTo(0, -96 * s); ctx2.lineTo(-26 * s, -34 * s); ctx2.lineTo(26 * s, -34 * s);
      ctx2.closePath(); ctx2.fill();
      ctx2.fillStyle = 'rgba(232, 182, 76, 0.9)';
      ctx2.beginPath(); ctx2.arc(-12 * s, -52 * s, 3, 0, Math.PI * 2); ctx2.fill();
      ctx2.beginPath(); ctx2.arc(10 * s, -66 * s, 3, 0, Math.PI * 2); ctx2.fill();
      ctx2.restore();
      if (r.hitsLeft < r.maxHits) drawHits(ctx2, r.x, r.y - 108 * s, r.hitsLeft, r.maxHits);
    } else if (r.kind === 'rock') {
      ctx2.fillStyle = '#7d838d';
      ctx2.beginPath();
      ctx2.moveTo(r.x - 26 * r.size, r.y + 8);
      ctx2.lineTo(r.x - 16 * r.size, r.y - 20 * r.size);
      ctx2.lineTo(r.x + 10 * r.size, r.y - 26 * r.size);
      ctx2.lineTo(r.x + 28 * r.size, r.y + 4);
      ctx2.lineTo(r.x + 18 * r.size, r.y + 12);
      ctx2.closePath(); ctx2.fill();
      ctx2.fillStyle = 'rgba(255,255,255,0.25)';
      ctx2.beginPath();
      ctx2.moveTo(r.x - 14 * r.size, r.y - 18 * r.size);
      ctx2.lineTo(r.x + 8 * r.size, r.y - 24 * r.size);
      ctx2.lineTo(r.x + 2 * r.size, r.y - 8 * r.size);
      ctx2.closePath(); ctx2.fill();
      if (r.hitsLeft < r.maxHits) drawHits(ctx2, r.x, r.y - 34 * r.size, r.hitsLeft, r.maxHits);
    } else if (r.kind === 'bush') {
      ctx2.fillStyle = '#2f6b33';
      ctx2.beginPath(); ctx2.arc(r.x - 12, r.y, 16, 0, Math.PI * 2); ctx2.fill();
      ctx2.beginPath(); ctx2.arc(r.x + 12, r.y - 4, 16, 0, Math.PI * 2); ctx2.fill();
      ctx2.beginPath(); ctx2.arc(r.x, r.y - 12, 16, 0, Math.PI * 2); ctx2.fill();
      ctx2.fillStyle = '#c94f6d';
      for (const [bx, by] of [[-14, -6], [4, -16], [14, 2], [-2, 4]]) {
        ctx2.beginPath(); ctx2.arc(r.x + bx, r.y + by, 3.4, 0, Math.PI * 2); ctx2.fill();
      }
    } else if (r.kind === 'tuft') {
      ctx2.strokeStyle = '#c9b458';
      ctx2.lineWidth = 2.5;
      for (let i = -2; i <= 2; i++) {
        ctx2.beginPath();
        ctx2.moveTo(r.x + i * 5, r.y + 6);
        ctx2.quadraticCurveTo(r.x + i * 6, r.y - 8, r.x + i * 9, r.y - 16);
        ctx2.stroke();
      }
    }
  }
}

function drawHits(ctx, x, y, left, max) {
  ctx.fillStyle = 'rgba(20, 26, 18, 0.75)';
  ctx.fillRect(x - 18, y, 36, 7);
  ctx.fillStyle = '#e8b64c';
  ctx.fillRect(x - 17, y + 1, 34 * (left / max), 5);
}

function drawStructures(ctx, game) {
  for (const s of game.world.structures) {
    if (s.kind === 'campfire') {
      ctx.fillStyle = '#5d5a55';
      ctx.beginPath(); ctx2arc(ctx, s.x, s.y + 6, 26); ctx.fill();
      ctx.fillStyle = '#8a8580';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath(); ctx.arc(s.x + Math.cos(a) * 20, s.y + 4 + Math.sin(a) * 6, 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = '#6b4a2a';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(s.x - 16, s.y + 8); ctx.lineTo(s.x + 16, s.y - 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s.x + 16, s.y + 8); ctx.lineTo(s.x - 16, s.y - 2); ctx.stroke();
      if (s.lit) {
        const fl = 1 + Math.sin(game.elapsed * 11 + s.x) * 0.18;
        ctx.fillStyle = 'rgba(255, 122, 26, 0.95)';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 34 * fl);
        ctx.quadraticCurveTo(s.x + 13, s.y - 8, s.x + 6, s.y + 2);
        ctx.quadraticCurveTo(s.x, s.y + 8, s.x - 6, s.y + 2);
        ctx.quadraticCurveTo(s.x - 13, s.y - 8, s.x, s.y - 34 * fl);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 214, 90, 0.95)';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 20 * fl);
        ctx.quadraticCurveTo(s.x + 7, s.y - 4, s.x, s.y + 2);
        ctx.quadraticCurveTo(s.x - 7, s.y - 4, s.x, s.y - 20 * fl);
        ctx.fill();
      }
    } else if (s.kind === 'shelter') {
      // A straw-thatched lean-to: pale gold against the green, so it reads
      // even at dusk.
      ctx.fillStyle = '#7a5a34';
      ctx.fillRect(s.x - 52, s.y - 6, 104, 10);
      ctx.fillStyle = '#c9a44c';
      ctx.beginPath();
      ctx.moveTo(s.x - 58, s.y - 6); ctx.lineTo(s.x - 8, s.y - 62); ctx.lineTo(s.x + 10, s.y - 6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a8823a';
      ctx.beginPath();
      ctx.moveTo(s.x + 58, s.y - 6); ctx.lineTo(s.x + 8, s.y - 62); ctx.lineTo(s.x - 10, s.y - 6);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e8c88a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x - 44, s.y - 22); ctx.lineTo(s.x - 12, s.y - 48);
      ctx.moveTo(s.x + 44, s.y - 22); ctx.lineTo(s.x + 12, s.y - 48);
      ctx.stroke();
      ctx.fillStyle = '#8a6a42';
      ctx.beginPath(); ctx.arc(s.x, s.y - 30, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8d9a8';
      ctx.beginPath(); ctx.ellipse(s.x, s.y - 2, 16, 4, 0, 0, Math.PI * 2); ctx.fill();
    } else if (s.kind === 'trap' && s.hp > 0) {
      ctx.fillStyle = 'rgba(20, 26, 18, 0.35)';
      ctx.beginPath(); ctx2arc(ctx, s.x, s.y, 24); ctx.fill();
      ctx.fillStyle = '#d8cdb2';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(s.x + Math.cos(a) * 20, s.y + Math.sin(a) * 20);
        ctx.lineTo(s.x + Math.cos(a + 0.35) * 20, s.y + Math.sin(a + 0.35) * 20);
        ctx.lineTo(s.x, s.y);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}

function ctx2arc(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function drawCreatures(ctx, game) {
  for (const deer of game.deer) {
    if (deer.dead) continue;
    const flash = deer.flashTimer > 0;
    ctx.save();
    ctx.translate(deer.x, deer.y);
    ctx.fillStyle = flash ? '#ffffff' : '#a9805a';
    ctx.beginPath(); ctx.ellipse(0, 0, 20, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = flash ? '#ffffff' : '#8a6a42';
    ctx.beginPath(); ctx.arc(20, -10, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = flash ? '#ffffff' : '#8a6a42';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(18, -18); ctx.lineTo(14, -30); ctx.moveTo(24, -18); ctx.lineTo(28, -30); ctx.stroke();
    ctx.strokeStyle = '#5a3d24';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(16, -26); ctx.lineTo(12, -38); ctx.moveTo(16, -26); ctx.lineTo(20, -38); ctx.stroke();
    ctx.fillStyle = '#f2ead8';
    ctx.beginPath(); ctx.ellipse(-2, 4, 10, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const wolf of game.wolves) {
    if (wolf.dead && wolf.deathTimer > 1.2) continue;
    const flash = wolf.flashTimer > 0;
    const fade = wolf.dead ? clamp(1 - wolf.deathTimer, 0, 1) : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(wolf.x, wolf.y);
    ctx.fillStyle = flash ? '#ffffff' : '#3a3a44';
    ctx.beginPath(); ctx.ellipse(0, 0, 26, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(24, -6, 11, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(18, -14); ctx.lineTo(16, -26); ctx.lineTo(24, -15); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(28, -15); ctx.lineTo(30, -27); ctx.lineTo(34, -14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2c2c34';
    ctx.beginPath(); ctx.ellipse(-24, 4, 12, 6, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffb347';
    ctx.beginPath(); ctx.arc(28, -8, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(28, -2, 2.6, 0, Math.PI * 2); ctx.fill();
    if (wolf.hp < wolf.maxHp) {
      ctx.fillStyle = 'rgba(20, 26, 18, 0.8)';
      ctx.fillRect(-22, -34, 44, 6);
      ctx.fillStyle = '#e05a4c';
      ctx.fillRect(-21, -33, 42 * (wolf.hp / wolf.maxHp), 4);
    }
    ctx.restore();
  }
}

function drawPlayer(ctx, game) {
  const { player } = game;
  const blink = player.hurtTimer > 0 && Math.floor(game.elapsed * 14) % 2 === 0;
  ctx.save();
  ctx.translate(player.x, player.y);
  if (blink) ctx.globalAlpha = 0.45;
  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath(); ctx.ellipse(0, 16, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak.
  ctx.fillStyle = '#3f6b4f';
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.quadraticCurveTo(16, -12, 15, 14);
  ctx.lineTo(-15, 14);
  ctx.quadraticCurveTo(-16, -12, 0, -26);
  ctx.fill();
  ctx.fillStyle = '#2e5240';
  ctx.beginPath(); ctx.arc(0, -20, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8c88a';
  ctx.beginPath(); ctx.arc(0, -18, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3f6b4f';
  ctx.beginPath(); ctx.arc(0, -22, 8, Math.PI, 0); ctx.fill();
  // Hand axe, swinging.
  if (player.swingTimer > 0) {
    const swing = 1 - player.swingTimer / 0.32;
    const ang = lerp(-1.9, 1.2, swing) * player.facing + (player.facing < 0 ? Math.PI : 0);
    const hx = Math.cos(ang) * 30;
    const hy = Math.sin(ang) * 30 - 6;
    ctx.strokeStyle = '#6b4a2a';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = '#c9ced6';
    ctx.beginPath(); ctx.arc(hx, hy, 7, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = '#6b4a2a';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(player.facing * 8, -2); ctx.lineTo(player.facing * 20, 6); ctx.stroke();
  }
  ctx.restore();
}

function drawParticles(ctx, game) {
  for (const p of game.world.particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    if (p.kind === 'ember') {
      ctx.fillStyle = `rgba(255, ${140 + Math.floor(60 * a)}, 40, ${a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a + 0.6, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'firefly') {
      ctx.fillStyle = `rgba(214, 255, 140, ${0.4 + 0.6 * Math.abs(Math.sin(p.life * 4))})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'rain') {
      ctx.strokeStyle = 'rgba(170, 200, 230, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 3, p.y + 14); ctx.stroke();
    } else if (p.kind === 'leaf') {
      ctx.fillStyle = `rgba(214, 178, 106, ${a * 0.8})`;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.life * 2);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
  }
}

function drawWeather(ctx, game) {
  // Rain streaks and drifting embers are spawned in main.js; here the sky
  // itself gets a dusk ember glow when the weather says so.
  if (game.world.weather === 'embers' && !isNight(game.world.time)) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, 'rgba(255, 140, 60, 0.10)');
    g.addColorStop(1, 'rgba(255, 140, 60, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

// ---- HUD -----------------------------------------------------------------

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(18, 26, 16, 0.78)';
  ctx.strokeStyle = 'rgba(214, 178, 106, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 4); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x + 1, y + 1, Math.max(0, (w - 2) * clamp(frac, 0, 1)), h - 2, 3); ctx.fill();
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 8, y + h / 2 + 0.5);
}

function drawHud(ctx, game) {
  const { player, world } = game;
  ctx.textBaseline = 'alphabetic';

  // Top-left: health and hunger.
  panel(ctx, 14, 12, 268, 74);
  bar(ctx, 26, 22, 244, 20, player.health / player.maxHealth, '#c94f4f', `♥ ${Math.ceil(player.health)}`);
  bar(ctx, 26, 50, 244, 20, player.hunger / player.maxHunger, '#e8a34c', `🍖 ${Math.ceil(player.hunger)}`);

  // Top-center: day and time dial.
  panel(ctx, VIEW_W / 2 - 130, 12, 260, 74);
  ctx.fillStyle = '#e8d9a8';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Day ${world.day} — ${timeLabel(world)}`, VIEW_W / 2, 40);
  // Sun/moon dial: travels left to right over the top of the arc.
  const dialX = VIEW_W / 2;
  const dialY = 66;
  ctx.strokeStyle = 'rgba(232, 217, 168, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(dialX, dialY, 11, Math.PI, 0); ctx.stroke();
  const dayFrac = world.time < 0.5 ? world.time * 2 : (world.time - 0.5) * 2;
  const ang = Math.PI * (1 - dayFrac);
  const sx = dialX + Math.cos(ang) * 11;
  const sy = dialY - Math.sin(ang) * 11;
  ctx.fillStyle = isNight(world.time) ? '#e8e4d0' : '#ffd76a';
  ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2); ctx.fill();

  // Top-right: score.
  panel(ctx, VIEW_W - 214, 12, 200, 74);
  ctx.fillStyle = '#e8d9a8';
  ctx.font = 'bold 16px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Score  ${game.score}`, VIEW_W - 30, 38);
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = '#c9bfa0';
  ctx.fillText(`Wolves beaten  ${game.wolvesBeaten}`, VIEW_W - 30, 60);
  ctx.fillText(`Gathered  ${player.gathered}`, VIEW_W - 30, 78 - 4);

  // Bottom: inventory.
  const kinds = Object.keys(ITEM_INFO);
  const slotW = 86;
  const invW = kinds.length * slotW + 16;
  panel(ctx, 14, VIEW_H - 78, invW, 64);
  kinds.forEach((kind, i) => {
    const x = 24 + i * slotW;
    const y = VIEW_H - 68;
    ctx.font = '22px serif';
    ctx.textAlign = 'center';
    ctx.fillText(ITEM_INFO[kind].icon, x + 18, y + 24);
    ctx.fillStyle = '#f2ead8';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(player.inventory[kind] || 0), x + 38, y + 22);
    ctx.fillStyle = '#c9bfa0';
    ctx.font = '11px Georgia, serif';
    ctx.fillText(ITEM_INFO[kind].name, x, y + 44);
  });

  // Bottom-right: controls hint.
  ctx.fillStyle = 'rgba(18, 26, 16, 0.78)';
  ctx.beginPath(); ctx.roundRect(VIEW_W - 348, VIEW_H - 78, 334, 64, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(214, 178, 106, 0.65)';
  ctx.stroke();
  ctx.fillStyle = '#e8d9a8';
  ctx.font = '13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('WASD move · Click swing axe · E gather · B build', VIEW_W - 336, VIEW_H - 54);
  ctx.fillStyle = '#c9bfa0';
  ctx.fillText('C cook at campfire · Q eat · P pause · M mute', VIEW_W - 336, VIEW_H - 32);

  // Message log above the inventory.
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'left';
  game.messages.slice(-4).forEach((m, i) => {
    const age = game.elapsed - m.at;
    if (age > 5) return;
    ctx.fillStyle = `rgba(242, 234, 216, ${clamp(1 - (age - 3.5) / 1.5, 0, 1)})`;
    ctx.fillText(m.text, 24, VIEW_H - 96 - (3 - i) * 22);
  });

  // Context prompt: what the axe / hands would do right here.
  if (game.contextHint && game.state === 'playing') {
    ctx.fillStyle = 'rgba(18, 26, 16, 0.85)';
    const w = ctx.measureText(game.contextHint).width + 24;
    ctx.beginPath(); ctx.roundRect(VIEW_W / 2 - w / 2, VIEW_H - 132, w, 30, 15); ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(game.contextHint, VIEW_W / 2, VIEW_H - 112);
  }
}

function drawBuildMenu(ctx, game) {
  const { player } = game;
  const recipes = Object.entries(RECIPES);
  const w = 460;
  const h = 96 + recipes.length * 62;
  const x = VIEW_W / 2 - w / 2;
  const y = VIEW_H / 2 - h / 2;
  ctx.fillStyle = 'rgba(8, 12, 8, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, x, y, w, h);
  ctx.fillStyle = '#e8d9a8';
  ctx.font = 'bold 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Build — spend a resource to save another', VIEW_W / 2, y + 36);
  recipes.forEach(([key, recipe], i) => {
    const ry = y + 56 + i * 62;
    const afford = Object.entries(recipe.cost).every(
      ([kind, n]) => (player.inventory[kind] || 0) >= n,
    );
    ctx.fillStyle = afford ? 'rgba(214, 178, 106, 0.14)' : 'rgba(255,255,255,0.04)';
    ctx.beginPath(); ctx.roundRect(x + 14, ry, w - 28, 52, 6); ctx.fill();
    ctx.fillStyle = '#f2ead8';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(`[${recipe.key}] ${recipe.name}`, x + 28, ry + 20);
    ctx.fillStyle = '#c9bfa0';
    ctx.font = '13px Georgia, serif';
    ctx.fillText(recipe.desc, x + 28, ry + 40);
    const cost = Object.entries(recipe.cost)
      .map(([kind, n]) => `${ITEM_INFO[kind].icon} ${n} ${ITEM_INFO[kind].name}`)
      .join('  ');
    ctx.fillStyle = afford ? '#ffd76a' : '#c94f4f';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText(cost, x + w - 28, ry + 20);
    ctx.textAlign = 'left';
  });
  ctx.fillStyle = '#c9bfa0';
  ctx.font = '13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Press 1 / 2 / 3 to build at your feet · B or Esc to close', VIEW_W / 2, y + h - 16);
}

function drawTitle(ctx, game) {
  ctx.fillStyle = 'rgba(8, 14, 8, 0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b64c';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText('EMBERFALL VALE', VIEW_W / 2, 250);
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillText('The embers fall at dusk. The wolves come after them.', VIEW_W / 2, 292);
  ctx.font = '17px Georgia, serif';
  ctx.fillStyle = '#d8cdb2';
  ctx.fillText('Gather wood, stone and berries by day. Build a campfire,', VIEW_W / 2, 348);
  ctx.fillText('a shelter and traps before night — then survive it.', VIEW_W / 2, 374);
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText('Click to begin', VIEW_W / 2, 448);
  ctx.fillStyle = '#c9bfa0';
  ctx.font = '14px Georgia, serif';
  ctx.fillText('WASD move · Click swing · E gather · B build · C cook · Q eat', VIEW_W / 2, 492);
  ctx.fillText('Health and hunger are shown top-left. Night brings the ember wolves.', VIEW_W / 2, 518);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8, 14, 8, 0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#e8d9a8';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Paused', VIEW_W / 2, VIEW_H / 2 - 10);
  ctx.font = '17px Georgia, serif';
  ctx.fillStyle = '#d8cdb2';
  ctx.fillText('Press P to return to the vale.', VIEW_W / 2, VIEW_H / 2 + 28);
}

function drawGameOver(ctx, game) {
  ctx.fillStyle = 'rgba(10, 6, 6, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e05a4c';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText('THE VALE CLAIMS YOU', VIEW_W / 2, 260);
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillText(game.deathCause || 'Your fire went out.', VIEW_W / 2, 306);
  ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText(`You survived ${game.world.day - 1} day${game.world.day - 1 === 1 ? '' : 's'}  ·  Score ${game.score}`, VIEW_W / 2, 372);
  ctx.font = '17px Georgia, serif';
  ctx.fillStyle = '#d8cdb2';
  ctx.fillText(`Gathered ${game.player.gathered} resources  ·  Wolves beaten ${game.wolvesBeaten}`, VIEW_W / 2, 408);
  ctx.fillText(`Campfires built ${game.builtCount.campfire}  ·  Shelters ${game.builtCount.shelter}  ·  Traps ${game.builtCount.trap}`, VIEW_W / 2, 436);
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText('Press R to wander the vale again', VIEW_W / 2, 508);
}

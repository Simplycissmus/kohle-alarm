// Kohle-Alarm! Canvas simulation and rendering. Distances are in 400 × 640 logical pixels.
import { W, H, clamp } from './math.js';
import { message as tr } from './messages.js';
import { sfx, note, wakeSound } from './effects.js';
import { mountEncore } from './encore.js';
import {
  FEATURES, DAY_ICON, ALL_GAGS, activeDailyGag, GAG_ITEM, BOSS_ASSETS, DAILY_BOSS,
  bossAccAnchor, PET_BITE_BONUS, img, loadOne, loadPetSprite, loadPictures,
} from './calendar.js';

const SCORE_MAX = 200000;
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const KINDS = {
  gob: { h: 40, hp: 1, pts: 10 },
  'gob-fly': { h: 36, hp: 1, pts: 15 },
  'gob-pot': { h: 48, hp: 2, helmet: 2, pts: 35 },
  'gob-ice': { h: 44, hp: 2, pts: 20 },
  'gob-bomb': { h: 42, hp: 1, pts: 20 },
  'gob-gold': { h: 42, hp: 4, pts: 120 },
};
const SKIES = [
  ['#0a1330', '#27407a', '#6d7fb0'], ['#0c1026', '#3a2a66', '#a86a8c'], ['#061a2b', '#12506a', '#58a2a0'],
  ['#100d2a', '#42306f', '#d08a6a'], ['#071426', '#1c3f6b', '#8fb1d6'], ['#0a0f1f', '#2b2350', '#6b5aa0'],
];
const LAKE_SKY = ['#041322', '#0b384e', '#2f6d78'];
const FOREST_SKY = ['#081528', '#1f3959', '#6e8ea8'];
const FINALE_SKY = ['#0a102b', '#26245c', '#8a5d7c'];

export const mount = (canvas, {
  onWave, onOver, onPause, pad, day = 24, christmasSpecial = true,
  duel = false, initialGag = null,
} = {}) => {
  canvas._kohleDestroy?.();
  const ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (duel) christmasSpecial = true;
  day = christmasSpecial ? 24 : clamp(Math.trunc(day) || 24, 3, 24);
  loadPictures(day, initialGag);
  const has = (f) => day >= FEATURES[f];
  const isNewToday = (f) => day === FEATURES[f];
  const dailyGag = activeDailyGag(day);

  let s = null;
  let raf = 0;
  let last = 0;
  let paused = false;
  let destroyed = false;
  let drawReady = false;
  const keys = {};

  // Dynamic crisp backing resolution + adaptive FPS quality guard
  const MIN_SCALE = 1;
  const MAX_SCALE = 3.5;
  const isCoarseMobile = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const INITIAL_CAP = isCoarseMobile ? 2.5 : MAX_SCALE;
  let qualityCap = INITIAL_CAP;
  let renderScale = 1;
  let cachedSpriteScale = 0;
  let particleCap = isCoarseMobile ? 160 : 260;
  let avgDtMs = 16.67;
  let slowElapsed = 0;
  let fastElapsed = 0;
  let perfCooldown = 0;

  // Day 21 offscreen night mask at 0.5x resolution (4x less fillrate, smoothly stretched)
  const NIGHT_SCALE = 0.5;
  const nightCv = document.createElement('canvas');
  nightCv.width = Math.round(W * NIGHT_SCALE);
  nightCv.height = Math.round(H * NIGHT_SCALE);
  const nightCtx = nightCv.getContext('2d');
  const bossCutout = document.createElement('canvas');
  bossCutout.width = bossCutout.height = 64;
  {
    const bg = bossCutout.getContext('2d');
    const rg = bg.createRadialGradient(32, 32, 8, 32, 32, 32);
    rg.addColorStop(0, 'rgba(0,0,0,0.92)');
    rg.addColorStop(0.65, 'rgba(0,0,0,0.52)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    bg.fillStyle = rg;
    bg.fillRect(0, 0, 64, 64);
  }

  // Cached GPU-friendly gradients (no per-frame gradient allocations)
  const skyGrads = new Map();
  const getSkyGrad = (place) => {
    const key = `${place}|${day}`;
    if (skyGrads.has(key)) return skyGrads.get(key);
    const sky = place === 'finale' ? FINALE_SKY : place === 'lake' ? LAKE_SKY : place === 'forest' ? FOREST_SKY : SKIES[day % SKIES.length];
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, sky[0]);
    g.addColorStop(0.6, sky[1]);
    g.addColorStop(1, sky[2]);
    skyGrads.set(key, g);
    return g;
  };
  const auroraGrads = [0, 1, 2].map((r) => {
    const yBase = 88 + r * 42;
    const grad = ctx.createLinearGradient(0, yBase - 40, 0, yBase + 68);
    if (r === 0) {
      grad.addColorStop(0, 'rgba(60, 240, 175, 0)');
      grad.addColorStop(0.5, 'rgba(72, 238, 175, 0.22)');
      grad.addColorStop(1, 'rgba(40, 180, 220, 0)');
    } else if (r === 1) {
      grad.addColorStop(0, 'rgba(100, 210, 255, 0)');
      grad.addColorStop(0.5, 'rgba(110, 220, 255, 0.16)');
      grad.addColorStop(1, 'rgba(130, 110, 240, 0)');
    } else {
      grad.addColorStop(0, 'rgba(255, 220, 130, 0)');
      grad.addColorStop(0.5, 'rgba(145, 245, 190, 0.14)');
      grad.addColorStop(1, 'rgba(60, 200, 160, 0)');
    }
    return grad;
  });
  const lakeBandSpecs = [
    [H - 25, 11, 'rgba(72,238,180,0.22)', 0.9, 0.0],
    [H - 15, 9, 'rgba(115,222,255,0.20)', 1.2, 1.9],
    [H - 6, 7, 'rgba(145,245,195,0.16)', 0.8, 3.6],
  ];
  const lakeBandGrads = lakeBandSpecs.map(([by, , col]) => {
    const g = ctx.createLinearGradient(0, by, W, by);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.28, col);
    g.addColorStop(0.55, 'rgba(255,255,255,0.08)');
    g.addColorStop(0.8, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    return g;
  });
  const freezeGrad = ctx.createRadialGradient(W / 2, H / 2, W * 0.34, W / 2, H / 2, H * 0.62);
  freezeGrad.addColorStop(0, 'rgba(150,225,255,0)');
  freezeGrad.addColorStop(1, 'rgba(150,225,255,0.32)');
  const fondueGrad = ctx.createRadialGradient(W / 2, H / 2, W * 0.34, W / 2, H / 2, H * 0.62);
  fondueGrad.addColorStop(0, 'rgba(255,212,92,0)');
  fondueGrad.addColorStop(1, 'rgba(255,202,68,0.30)');
  const alphornGrad = ctx.createRadialGradient(W / 2, H / 2, W * 0.32, W / 2, H / 2, H * 0.62);
  alphornGrad.addColorStop(0, 'rgba(255,214,88,0)');
  alphornGrad.addColorStop(1, 'rgba(255,186,48,0.28)');
  const racletteGrad = ctx.createRadialGradient(W / 2, H / 2, W * 0.32, W / 2, H / 2, H * 0.62);
  racletteGrad.addColorStop(0, 'rgba(255,176,58,0)');
  racletteGrad.addColorStop(1, 'rgba(255,146,38,0.28)');
  const cowbellGrad = ctx.createRadialGradient(W / 2, H / 2, W * 0.32, W / 2, H / 2, H * 0.62);
  cowbellGrad.addColorStop(0, 'rgba(120,235,165,0)');
  cowbellGrad.addColorStop(1, 'rgba(110,220,145,0.26)');

  const scaled = new Map();
  const computeScale = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const rect = canvas.getBoundingClientRect();
    const displayW = rect.width > 0 ? rect.width : W;
    const displayH = rect.height > 0 ? rect.height : H;
    const target = clamp(Math.max(displayW / W, displayH / H) * dpr, MIN_SCALE, MAX_SCALE);
    return clamp(Math.min(target, qualityCap), MIN_SCALE, MAX_SCALE);
  };
  const syncBackingSize = (redraw = true) => {
    if (destroyed) return;
    const nextScale = computeScale();
    const nextW = Math.max(W, Math.round(W * nextScale));
    const nextH = Math.max(H, Math.round(H * nextScale));
    renderScale = nextScale;
    const changed = canvas.width !== nextW || canvas.height !== nextH;
    if (changed) {
      canvas.width = nextW;
      canvas.height = nextH;
    }
    if (!cachedSpriteScale || Math.abs(renderScale - cachedSpriteScale) > 0.08) {
      scaled.clear();
      cachedSpriteScale = renderScale;
    }
    if (redraw && changed && drawReady) draw();
  };
  syncBackingSize(false);

  const sprite = (name, h) => {
    const key = `${name}|${h}`;
    if (scaled.has(key)) return scaled.get(key);
    const im = img[name];
    if (!im?.complete || !im.naturalWidth) return null;
    const c = document.createElement('canvas');
    c.height = Math.max(1, Math.round(h * renderScale));
    c.width = Math.max(1, Math.round((c.height * im.naturalWidth) / im.naturalHeight));
    c._w = (h * im.naturalWidth) / im.naturalHeight;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, c.width, c.height);
    scaled.set(key, c);
    return c;
  };
  const put = (name, x, y, h, rot = 0, flash = 0, flipX = false, sx = 1, sy = 1) => {
    const c = sprite(name, h);
    if (!c) return;
    const w = c._w || (h * c.width) / c.height;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (flipX || sx !== 1 || sy !== 1) ctx.scale(flipX ? -sx : sx, sy);
    ctx.drawImage(c, -w / 2, -h / 2, w, h);
    if (flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, flash * 6);
      ctx.drawImage(c, -w / 2, -h / 2, w, h);
    }
    ctx.restore();
  };
  const putFrame = (name, frame, totalFrames, x, y, h, rot = 0, sx = 1, sy = 1) => {
    const im = img[name];
    if (!im?.complete || !im.naturalWidth) return;
    const fw = im.naturalWidth / totalFrames;
    const fh = im.naturalHeight;
    const w = (h * fw) / fh;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    ctx.drawImage(im, Math.floor(frame) * fw, 0, fw, fh, -w / 2, -h / 2, w, h);
    ctx.restore();
  };
  const putGridFrame = (name, cols, rows, frameIdx, x, y, h, rot = 0, flipX = false, sx = 1, sy = 1) => {
    const im = img[name];
    if (!im?.complete || !im.naturalWidth) return;
    const idx = clamp(Math.floor(frameIdx), 0, cols * rows - 1);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const fw = im.naturalWidth / cols;
    const fh = im.naturalHeight / rows;
    const w = (h * fw) / fh;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (flipX || sx !== 1 || sy !== 1) ctx.scale(flipX ? -sx : sx, sy);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(im, col * fw, row * fh, fw, fh, -w / 2, -h / 2, w, h);
    ctx.restore();
  };
  const glows = new Map();
  const glow = (x, y, r, color, a = 1) => {
    if (!glows.has(color)) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      q.addColorStop(0, color);
      q.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = q;
      g.fillRect(0, 0, 64, 64);
      glows.set(color, c);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a;
    ctx.drawImage(glows.get(color), x - r, y - r, r * 2, r * 2);
    ctx.restore();
  };

  const flakes = Array.from({ length: 70 }, () => ({ x: rand(0, W), y: rand(0, H), z: rand(0.3, 1), p: rand(0, 6) }));
  const stars = Array.from({ length: 60 }, () => ({ x: rand(0, W), y: rand(0, H * 0.6), r: rand(0.4, 1.3), p: rand(0, 6) }));

  // ---------- waves ----------
  const enemy = (kind, o = {}) => {
    const k = KINDS[kind];
    const hp = k.hp + Math.floor(s.wave / 5) + Math.max(0, s.wave - 12);
    return {
      kind, x: W / 2, y: -40, h: k.h, hp, max: hp, helmetHp: k.helmet || 0, potOff: false,
      pts: k.pts, flash: 0, mode: 'enter', t: 0, delay: 0, p: rand(0, 6), ...o,
    };
  };
  const mix = () => {
    const pool = ['gob', 'gob', 'gob', 'gob'];
    if (has('flyers')) {
      if (isNewToday('flyers') && s.wave === 1) pool.push('gob-fly', 'gob-fly', 'gob-fly', 'gob-fly');
      else if (s.wave === 1) pool.push('gob-fly');
      else pool.push('gob-fly', 'gob-fly');
    }
    if (has('pots')) {
      if (isNewToday('pots') && s.wave === 1) pool.push('gob-pot', 'gob-pot', 'gob-pot');
      else if (s.wave > 1) pool.push('gob-pot');
    }
    if (has('bombs')) {
      if (isNewToday('bombs') && s.wave === 1) pool.push('gob-bomb', 'gob-bomb', 'gob-bomb');
      else if (s.wave > 2) pool.push('gob-bomb');
    }
    if (has('ice')) {
      if (isNewToday('ice') && s.wave === 1) pool.push('gob-ice', 'gob-ice', 'gob-ice');
      else if (s.wave > 1) pool.push('gob-ice');
    }
    return pool;
  };
  const shapes = [
    (i, n) => [W / 2 + Math.cos((i / n) * TAU) * 130, 165 + Math.sin((i / n) * TAU) * 80], // wreath
    (i) => [50 + (i % 6) * 60, 80 + Math.floor(i / 6) * 50 + Math.abs((i % 6) - 2.5) * 9], // garland rows
    (i) => { // fir tree
      let row = 0;
      let k = i;
      while (k > row) {
        k -= row + 1;
        row += 1;
      }
      return [W / 2 + (k - row / 2) * 50, 62 + row * 43];
    },
    (i, n) => [40 + ((W - 80) * i) / Math.max(1, n - 1), 140 + Math.sin((i / n) * TAU * 1.5) * 60], // swag
  ];
  const bossConfigFor = (wave) => {
    const daily = DAILY_BOSS[clamp(day, 3, 24)] || DAILY_BOSS[24];
    if (christmasSpecial) {
      // Keep the gold king first, then cycle through all the Advent bosses.
      const index = (wave / 5 - 1) % 22;
      const boss = DAILY_BOSS[24 - index];
      for (const key of [boss.body, boss.acc]) {
        if (BOSS_ASSETS[key]) loadOne(key, BOSS_ASSETS[key].url);
      }
      return boss;
    }
    if (wave === 5) return daily;
    const bodies = [daily.body];
    for (const cand of ['boss-king', has('stove') ? 'boss-stove' : null, has('worm') ? 'boss-worm' : null]) {
      if (cand && !bodies.includes(cand)) bodies.push(cand);
    }
    const body = bodies[(wave / 5 - 1) % bodies.length];
    if (body === daily.body) return daily;
    const titleKey = `adv_game_${body.replace('-', '_')}`;
    const kit = body === 'boss-worm'
      ? ['spiral', 'split', 'bounce']
      : body === 'boss-stove' || body === 'boss-ember'
        ? ['aimed', 'lob', 'bounce']
        : ['fan', 'split', 'bounce'];
    return { body, acc: daily.acc, aura: daily.aura, kit, titleKey };
  };

  const placeForWave = (wave) => {
    if (christmasSpecial && wave % 6 === 2 && wave % 5 !== 0) return 'lake';
    if (has('finale')) return 'finale';
    if (isNewToday('storm')) return 'forest';
    if (isNewToday('lake')) return 'lake';
    const places = ['village'];
    if (has('lake')) places.push('lake');
    if (has('storm')) places.push('forest');
    if (places.length === 1) return 'village';
    return places[Math.floor((wave - 1) / 2) % places.length];
  };

  const spawnFirework = (x = rand(65, W - 65), y = rand(85, 250)) => {
    const pal = pick([
      ['#ff6b7a', '#ffe19c', '#ffffff'],
      ['#7cffb2', '#9be2ff', '#ffffff'],
      ['#ffe19c', '#ff9b42', '#ffffff'],
    ]);
    sfx.firework();
    s.shockwaves.push({ x, y, r: 8, max: 66, life: 0.9, color: pal[0] });
    burst(x, y, reduced ? 10 : 28, pal, reduced ? 120 : 220);
  };

  const spawnSquadron = () => {
    const id = ++s.squadSeq;
    const dir = pick([-1, 1]);
    const startX = dir > 0 ? -36 : W + 36;
    const baseY = rand(110, 175);
    s.squadCounts[id] = { total: 3, killed: 0 };
    for (let i = 0; i < 3; i += 1) {
      const lagX = -dir * i * 38;
      const offY = (i === 1 ? -24 : i === 2 ? 24 : 0);
      s.born.push(
        enemy('gob-fly', {
          mode: 'squad',
          squadId: id,
          hp: 1,
          max: 1,
          pts: 20,
          x: startX + lagX,
          y: baseY + offY,
          vx: dir * 138,
          baseY: baseY + offY,
          dir,
          delay: 0,
          t: i * 0.2,
        }),
      );
    }
    sfx.swoop();
  };

  const spawnSamichlaus = () => {
    if (s.visitor) return;
    const dir = pick([-1, 1]);
    s.visitor = {
      kind: 'samichlaus',
      dir,
      x: dir > 0 ? -36 : W + 36,
      y: H - 144,
      vx: dir * 56,
      t: 0,
      dropT: 0.9,
      drops: 0,
      caught: 0,
      bonusGiven: false,
    };
    sfx.bells();
    pop(W / 2, 118, tr('adv_game_sami_here'), '#ffe19c', 16);
  };

  const spawnChristkind = () => {
    if (s.visitor) return;
    const dir = pick([-1, 1]);
    s.visitor = {
      kind: 'christkind',
      dir,
      x: dir > 0 ? -48 : W + 48,
      y: 88,
      vx: dir * 64,
      t: 0,
      dropT: 0.85,
      drops: 0,
      trail: [],
    };
    sfx.bells();
    pop(W / 2, 118, tr('adv_game_christkind_here'), '#fff3c4', 17);
  };

  const spawnStoveVisit = () => {
    if (s.miniBoss || s.boss) return;
    s.miniBoss = { x: W / 2, y: -85, h: 108, hp: 8, max: 8, t: 0, left: 12.5, shot: 1.5, flash: 0, leaving: false };
    sfx.stoveWhistle();
    pop(W / 2, 126, tr('adv_game_stove_visit'), '#ffae52', 16);
  };

  const spawnWormVisit = () => {
    if (s.miniWorm || s.boss) return;
    s.miniWorm = { x: -60, y: 118, h: 78, hp: 8, max: 8, t: 0, left: 12.0, flash: 0, trail: [], leaving: false };
    sfx.wormRoar();
    pop(W / 2, 124, tr('adv_game_worm_visit'), '#7cffb2', 16);
  };

  const spawnWishStar = () => {
    if (s.wishStar) return;
    const dir = pick([-1, 1]);
    s.wishStar = {
      x: dir > 0 ? -42 : W + 42,
      y: rand(88, 138),
      vx: dir * 105,
      vy: 14,
      dir,
      droppedFree: false,
      t: 0,
    };
    sfx.wishStar();
    pop(W / 2, 116, tr('adv_game_wish_seen'), '#ffe19c', 15);
  };

  const spawnFirefly = () => {
    s.fireflies.push({
      x: rand(44, W - 44),
      y: rand(120, H * 0.62),
      vx: rand(-26, 26),
      vy: rand(16, 32),
      t: rand(0, 6),
      taken: false,
    });
  };

  const spawnGoldHeist = () => {
    const dir = pick([-1, 1]);
    s.born.push(
      enemy('gob-gold', {
        mode: 'heist',
        x: dir > 0 ? -36 : W + 36,
        y: 125,
        vx: dir * 115,
        dir,
        hp: 4,
        max: 4,
        pts: 120,
        heistT: 9.5,
        delay: 0,
      }),
    );
    sfx.goldGoblinSpawn();
    pop(W / 2, 118, tr('adv_game_gold_here'), '#ffe19c', 15);
  };

  const spawnLightRing = (x = rand(72, W - 72)) => {
    s.rings.push({ x: clamp(x, 66, W - 66), y: -44, vy: 66, r: 34, t: rand(0, 6), taken: false });
  };

  const startWave = (wave) => {
    s.wave = wave;
    s.coal = [];
    s.rings = [];
    s.fireflies = [];
    s.miniBoss = null;
    s.miniWorm = null;
    s.wishStar = null;
    s.chuteStreak = 0;
    s.lanternBoost = 0;
    s.banner = 1.7;
    s.bannerSub = '';
    s.boss = null;
    s.bossDying = null;
    s.bellRings = [];
    s.enemies = [];
    s.mode = 'fight';
    s.wind = 0;
    s.windT = 1e9;
    s.dark = false;
    s.place = placeForWave(wave);
    s.giftTimer = duel ? Infinity : isNewToday('shower') && wave === 1 ? 3.2 : rand(5, 9);
    s.goldTimer = !has('gold')
      ? 1e9
      : isNewToday('gold')
        ? (wave === 1 ? 3.8 : rand(8, 13))
        : rand(15, 25);
    s.dropT = isNewToday('bubble') && wave === 1 ? 1.1 : 1.4;

    // Spotlight timers: today's new feature ALWAYS arrives within the first 3–5 seconds of Wave 1,
    // while earlier days blend cleanly into later waves without overloading the screen!
    s.bubbleGiftT = isNewToday('bubble') && wave <= 2 && s.shield === 0 ? 2.6 : 1e9;
    s.samiTimer = !has('samichlaus') || has('finale')
      ? 1e9
      : isNewToday('samichlaus')
        ? (wave === 1 ? 4.8 : rand(8, 13))
        : (wave % 3 === 2 ? rand(5, 9) : 1e9);
    s.christkindTimer = !has('finale')
      ? 1e9
      : (wave === 1 ? 3.8 : wave % 2 === 1 ? rand(7, 11) : 1e9);
    s.squadTimer = !has('flyers')
      ? 1e9
      : isNewToday('flyers')
        ? (wave === 1 ? 4.4 : rand(6, 10))
        : (wave % 3 === 0 ? rand(6, 11) : 1e9);
    s.ringTimer = !has('lake')
      ? 1e9
      : isNewToday('lake')
        ? (wave === 1 ? 3.8 : rand(5, 8))
        : (s.place === 'lake' ? rand(5, 9) : 1e9);
    s.stoveVisitT = isNewToday('stove') && wave === 1 ? 3.8 : 1e9;
    s.wormVisitT = isNewToday('worm') && wave === 1 ? 3.6 : 1e9;
    s.freezeGiftT = isNewToday('freeze') && wave <= 2 ? 2.6 : 1e9;
    s.reindeerGiftT = (isNewToday('reindeer') || isNewToday('herd')) && wave <= 2 ? 2.6 : 1e9;
    s.caneGiftT = isNewToday('canes') && wave <= 2 ? 2.6 : 1e9;
    s.wishTimer = !has('lucky')
      ? 1e9
      : isNewToday('lucky')
        ? (wave === 1 ? 3.6 : rand(8, 13))
        : (wave % 3 === 1 && wave > 1 ? rand(6, 11) : 1e9);
    s.chuteTimer = !has('shower')
      ? 1e9
      : isNewToday('shower') && wave === 1
        ? 2.8
        : (wave % 3 === 2 && wave > 1 ? rand(6, 10) : 1e9);
    s.fireflyTimer = 1e9;
    s.finaleFwTimer = isNewToday('finale') ? 3.2 : 1e9;
    s.nutDropT = 1e9;
    s.fondueDropT = 1e9;
    s.gagDropT = 1e9;
    s.gagDropKind = null;

    // One spotlight per wave. The original calendars keep their day-specific rules.
    if (christmasSpecial) {
      if (wave === 2) s.reindeerGiftT = 1.8;
      if (wave === 6) s.wormVisitT = 2.2;
      if (wave === 7) s.samiTimer = 3.5;
      if (wave === 11) s.stoveVisitT = 2.8;
    }

    if (wave % 5 === 0) {
      const cfg = bossConfigFor(wave);
      const kind = cfg.body;
      const hp = duel ? 220 : 50 + wave * wave * 2.2 + wave * 8;
      s.boss = {
        kind,
        acc: cfg.acc,
        aura: cfg.aura,
        kit: duel ? ['aimed', 'spiral', 'split', 'aimed', 'bounce'] : cfg.kit,
        titleKey: cfg.titleKey,
        x: W / 2,
        y: -130,
        prevX: W / 2,
        vx: 0,
        h: kind === 'boss-worm' ? 110 : 150,
        hp,
        max: hp,
        t: 0,
        introTimer: 1.25,
        introSlammed: false,
        squashX: 1,
        squashY: 1,
        accLagX: 0,
        accLagY: 0,
        accLagRot: 0,
        flash: 0,
        hitFlash: 0,
        recoil: 0,
        hitRecoil: 0,
        segFlash: [0, 0, 0, 0, 0, 0, 0],
        shot: 1.4,
        telegraph: 0,
        nextPat: null,
        trail: [],
        patIdx: 0,
        phase: 1,
        phaseFlash: 0,
        enraged: false,
        enrageFlash: 0,
        enrageSteamT: 0,
        gluedTimer: 0,
        burstLeft: 0,
        burstGap: 0,
        burstPat: null,
        burstAim: Math.PI / 2,
        burstStep: 0,
        spiralSpin: 0,
        biteWiggleT: 0,
        biteJoltY: 0,
        biteSide: 1,
        petPrankKind: null,
        petPrankT: 0,
      };
      // Rare & surprising Stube pet visit (Hamster or Pup) — not on every boss!

      const canSurprise = (!encore || (christmasSpecial && kind !== 'boss-gold')) && (wave - (s.lastPetPrankWave ?? -10)) >= 10 && Math.random() < (wave === 5 ? 0.38 : 0.34);
      if (canSurprise) {
        const pet = (s.lastPetKind === 'hamster' ? (Math.random() < 0.72 ? 'pup' : 'hamster') : s.lastPetKind === 'pup' ? (Math.random() < 0.72 ? 'hamster' : 'pup') : (Math.random() < 0.5 ? 'hamster' : 'pup'));
        s.boss.petPrankKind = pet;
        s.boss.petPrankT = rand(4.0, 8.2);
        loadPetSprite(pet);
      }
      if (isNewToday('night')) {
        s.dark = true;
        s.fireflyTimer = 3.2;
      }
      s.banner = 2.0;
      s.bannerSub = tr(cfg.titleKey);
      sfx.boss();
      return;
    }
    if (has('shower') && (wave % 4 === 0 || (isNewToday('shower') && wave === 2))) {
      s.mode = 'shower';
      s.showerLeft = 11.5;
      s.showerDrop = 0;
      s.bannerSub = tr('adv_game_shower');
      sfx.wave();
      return;
    }
    if (has('night') && (isNewToday('night') || (wave % 6 === 3 && (christmasSpecial || !has('finale'))))) {
      s.dark = true;
      s.fireflyTimer = 2.4;
      s.bannerSub = tr('adv_game_night');
    } else if (has('storm') && (isNewToday('storm') || (wave % 6 === 1 && wave > 1 && (christmasSpecial || !has('finale'))))) {
      s.place = 'forest';
      s.wind = pick([-1, 1]) * 74;
      s.windT = 7.5;
      s.bannerSub = tr('adv_game_storm');
      sfx.gust();
    } else if (has('finale') && wave === 1) {
      s.bannerSub = tr('adv_game_merry_xmas');
    } else if (s.place === 'lake' && (wave === 1 || wave % 2 === 1)) {
      s.bannerSub = tr('adv_game_lake');
    }

    const n = Math.min(24, 10 + wave * 2);
    // Varied, not-too-frequent Swiss Gag Superpowers: all 5 gags can surprise in any run,
    // with today's spotlight gag slightly favored, never back-to-back, ~1-2 per 5-wave cycle!
    const bossCycle = Math.floor((wave - 1) / 5);
    const wavesSinceGag = wave - (s.lastGagWave || 0);
    const canDropGag = wave >= 2 && wave % 5 !== 0 && wavesSinceGag >= 2;
    if (canDropGag && (wavesSinceGag >= 3 || Math.random() < 0.55)) {
      const poolGags = ALL_GAGS.filter((g) => g !== s.lastGag && (g !== 'fondue' || s.fondueCycle < bossCycle));
      let chosen;
      if (dailyGag !== 'mix' && poolGags.includes(dailyGag) && Math.random() < 0.35) {
        chosen = dailyGag;
      } else {
        chosen = pick(poolGags);
      }
      if (chosen === 'fondue') s.fondueCycle = bossCycle;
      s.lastGag = chosen;
      s.lastGagWave = wave;
      s.gagDropKind = GAG_ITEM[chosen];
      s.gagDropT = rand(3.5, 6.2);
    }
    const shape = shapes[(wave - 1) % shapes.length];
    const pool = mix();
    const side = pick([-1, 1]);
    for (let i = 0; i < n; i += 1) {
      const [tx, ty] = shape(i, n);
      let kind = pick(pool);
      if (christmasSpecial && wave === 2 && (i === 2 || i === 7)) kind = 'gob-ice';
      else if (isNewToday('pots') && wave === 1 && i < 4) kind = 'gob-pot';
      else if (isNewToday('bombs') && wave === 1 && i < 4) kind = 'gob-bomb';
      else if (isNewToday('ice') && wave === 1 && i < 4) kind = 'gob-ice';
      else if (encore?.supperSeat(wave, i)) kind = 'gob';
      s.enemies.push(enemy(kind, { tx, ty, sx: W / 2 + side * (i % 2 ? 1 : -1) * 260, sy: rand(-60, 200), delay: i * 0.08 }));
    }
    if (has('finale') && wave === 1) sfx.finaleChime();
    else sfx.wave();
  };

  const reset = () => {
    s = {
      x: W / 2, y: H - 120, tx: W / 2, ty: H - 120, vx: 0, sqx: 1, sqy: 1,
      lives: 3, score: 0, shown: 0, wave: 0, level: 1, combo: 0, comboT: 0,
      balls: [], coal: [], items: [], parts: [], puffs: [], pops: [], tumbles: [], rings: [], shockwaves: [], bellRings: [], fireflies: [], sneezeFlakes: [],
      fire: 0, shots: 0, hurt: 0, shake: 0, time: 0, shield: 0, enemies: [],
      power: {}, gift: null, visitor: null, miniBoss: null, miniWorm: null, wishStar: null, bossDying: null, petBite: null,
      lastPetPrankWave: -10, lastPetKind: null, petBiteCount: 0,
      over: false, banner: 0, sinceItem: 0, fondueCycle: -1, lastSneezeSfx: 0,
      dark: false, lanternBoost: 0, wind: 0, windT: 1e9, mode: 'fight', place: placeForWave(1),
      squadSeq: 0, squadCounts: {}, splitSeq: 0, splitCounts: {}, chuteStreak: 0,
      heroThrowT: 0, heroThrowSide: 0, heroCheerT: 0, heroAceOn: false,
      heroCarveCd: 0, heroCarveDir: 0, heroTrailT: 0, heroBlinkT: rand(2.4, 4.4),
      reinPos: [{ x: W / 2 + 56, y: H - 110 }, { x: W / 2 - 56, y: H - 110 }],
    };
    if (has('finale')) {
      s.level = 3;
      if (!duel) {
        s.shield = 3;
        s.power.reindeer = 14;
      }
    }
    startWave(duel ? 5 : 1);
    encore?.wave(s);
    if (initialGag === 'fondue') triggerFondue();
    if (initialGag === 'peanut') s.power.peanut = 5.0;
    if (initialGag === 'alphorn') triggerAlphorn();
    if (initialGag === 'raclette') triggerRaclette();
    if (initialGag === 'cowbell') triggerCowbell();
  };

  // ---------- effects ----------
  const burst = (x, y, n, colors, speed = 150) => {
    if (s.parts.length > particleCap) return;
    const count = reduced ? Math.min(n, 8) : n;
    for (let i = 0; i < count; i += 1) {
      const a = rand(0, TAU);
      const v = rand(0.25, 1) * speed;
      s.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, d: rand(1.2, 2.4), r: rand(1.2, 3.6), c: pick(colors) });
    }
  };
  const pop = (x, y, text, color = '#ffe19c', size = 14) => {
    const px = clamp(x, 64, W - 64);
    const minY = 68;
    let py = clamp(y, minY, H - 56);
    if (s.banner > 0.15 && py > H * 0.35 && py < H * 0.56) {
      py = py < H * 0.45 ? Math.max(minY, H * 0.33) : H * 0.57;
    }
    for (let tries = 0; tries < 5; tries += 1) {
      const clash = s.pops.some((p) => p.life > 0.25 && Math.abs(p.x - px) < 115 && Math.abs(p.y - py) < 23);
      if (!clash) break;
      py = Math.max(minY, py - 24);
    }
    s.pops.push({ x: px, y: py, text, color, size, life: 1 });
  };
  const mult = () => 1 + Math.min(2, Math.floor(s.combo / 15));
  const award = (pts, x, y, color, label = '', size = 14) => {
    const got = Math.round(pts * mult() * (1 + s.wave * 0.04) * (s.power.lucky > 0 ? 2 : 1) * (s.wind || s.dark ? 1.5 : 1));
    s.score = Math.min(SCORE_MAX, s.score + got);
    pop(x, y, label ? `${label} +${got}` : `+${got}`, color, size);
    return got;
  };

  const ITEMS = {
    zstar: { on: 'stars', w: 6 },
    punch: { on: 'punch', w: 3 },
    bubble: { on: 'bubble', w: 2.4 },
    mandarin: { on: 'samichlaus', w: 1.6 },
    wreath: { on: 'lake', w: 1.6 },
    snowflake: { on: 'freeze', w: 2.2 },
    bell: { on: 'reindeer', w: 2.2 },
    candycane: { on: 'canes', w: 2.2 },
    star: { on: 'lucky', w: 1.6 },
  };
  const drop = (x, y, kind, extra = {}) => {
    let k = kind;
    if (!k) {
      const list = Object.keys(ITEMS).filter((n) => has(ITEMS[n].on) && !(n === 'zstar' && s.level >= 5) && !(n === 'bubble' && s.shield >= 3));
      let roll = rand(0, list.reduce((m, n) => m + ITEMS[n].w, 0));
      k = list.find((n) => (roll -= ITEMS[n].w) <= 0) || 'zstar';
    }
    s.items.push({ kind: k, x: clamp(x, 28, W - 28), y, vx: 0, t: rand(0, 6), ...extra });
  };

  const triggerGlobeShockwave = () => {
    sfx.globePop();
    if (!reduced) s.shake = 0.25;
    s.shockwaves.push({ x: s.x, y: s.y, r: 22, max: 135, life: 1, color: '#bfe6ff' });
    burst(s.x, s.y, 26, ['#bfe6ff', '#ffffff', '#ffe19c'], 230);
    for (const c of s.coal) if (Math.hypot(c.x - s.x, c.y - s.y) < 135) c.gone = true;
    for (const e of s.enemies) if (!e.dead && Math.hypot(e.x - s.x, e.y - s.y) < 135) hurtEnemy(e, 2);
  };

  const deflectCoal = (c) => {
    let target = s.boss && !s.boss.dead ? s.boss : s.miniBoss || s.miniWorm || null;
    let bestDist = target ? Math.hypot(target.x - s.x, target.y - s.y) : 1e9;
    for (const e of s.enemies) {
      if (e.dead || e.delay > 0 || e.y > s.y) continue;
      const dd = Math.hypot(e.x - s.x, e.y - s.y);
      if (dd < bestDist) {
        bestDist = dd;
        target = e;
      }
    }
    let vx = clamp(-c.vx * 1.1, -180, 180);
    let vy = -520;
    if (target) {
      const a = Math.atan2(target.y - s.y, target.x - s.x);
      vx = Math.cos(a) * 540;
      vy = Math.min(-240, Math.sin(a) * 540);
    }
    s.balls.push({ x: c.x, y: Math.min(c.y, s.y - 24), vx, vy, dmg: 3, kind: 'comet', r: 13, pierce: 2, hit: new Set() });
    s.shield = Math.max(0, s.shield - 1);
    sfx.deflect();
    burst(c.x, c.y, 12, ['#9be2ff', '#ffe19c', '#ffffff'], 160);
    award(20, s.x, s.y - 46, '#9be2ff', tr('adv_game_deflect'), 15);
    if (s.shield === 0) triggerGlobeShockwave();
  };

  const kill = (e, fromChain = false, bombChain = 0) => {
    if (e.dead) return;
    e.dead = true;
    const prevMult = mult();
    s.combo += 1;
    s.comboT = 2.6;
    const nextMult = mult();
    if (nextMult > prevMult) sfx.comboTier(nextMult);
    const inAir = e.kind === 'gob-fly' && (e.mode === 'swoop' || e.mode === 'telegraph' || e.mode === 'dive');
    if (inAir) {
      sfx.bonk();
      award(e.pts + 30, e.x, e.y, '#7ce8ff');
      pop(e.x, e.y - 22, tr('adv_game_air_hit'), '#7ce8ff', 13);
      if (!reduced) {
        s.tumbles.push({
          kind: 'gob-fly-dive', x: e.x, y: e.y, vx: pick([-1, 1]) * rand(90, 150), vy: -135, rot: 0, vr: pick([-1, 1]) * 11, h: e.h, life: 0.9,
        });
      }
    } else if (e.kind === 'gob-gold') {
      sfx.coin();
      award(e.pts, e.x, e.y, '#ffe19c');
      pop(e.x, e.y - 24, tr('adv_game_gold_catch'), '#ffe19c', 15);
      for (let i = -1; i <= 1; i += 1) drop(e.x + i * 20, e.y, 'coin', { vx: i * 55 });
      drop(e.x, e.y - 12);
    } else {
      sfx.kill(s.combo);
      award(e.pts, e.x, e.y);
    }

    // Day 22: clearing both mini ice-goblin splits awards Eis-Doppel!
    if (e.splitId && s.splitCounts[e.splitId]) {
      const sp = s.splitCounts[e.splitId];
      sp.killed += 1;
      if (sp.killed >= 2) {
        sfx.iceSplit();
        encore?.iceDouble(s);
        award(30, e.x, e.y - 18, '#9be2ff');
        pop(e.x, e.y - 36, tr('adv_game_ice_double'), '#9be2ff', 14);
      }
    }

    // Day 10: Crystal Chain-Shatter when smashing a frozen goblin!
    if (s.power.freeze > 0 && !fromChain) {
      sfx.shatter();
      burst(e.x, e.y, 18, ['#c8f1ff', '#7ce8ff', '#ffffff'], 220);
      let chained = 0;
      for (const o of s.enemies) {
        if (o.dead || o.delay > 0 || chained >= 2) continue;
        if (Math.hypot(o.x - e.x, o.y - e.y) < 95) {
          chained += 1;
          o.hp -= 2;
          o.flash = 0.14;
          if (o.hp <= 0) {
            kill(o, true);
            award(25, o.x, o.y - 16, '#9be2ff');
            pop(o.x, o.y - 34, tr('adv_game_ice_chain'), '#9be2ff', 13);
          }
        }
      }
    }

    // Day 7: V-squadron completion bonus
    if (e.squadId && s.squadCounts[e.squadId]) {
      const sq = s.squadCounts[e.squadId];
      sq.killed += 1;
      if (sq.killed >= sq.total) {
        sfx.squadClear();
        award(80, e.x, e.y - 16, '#ffe19c');
        pop(e.x, e.y - 38, tr('adv_game_squad_clear'), '#ffe19c', 15);
        drop(e.x, e.y);
      }
    }

    burst(e.x, e.y, 12, e.kind === 'gob-gold' ? ['#ffe19c', '#ffc23d'] : e.kind === 'gob-ice' ? ['#bfe6ff', '#ffffff'] : e.kind === 'gob-fly' ? ['#7ce8ff', '#ffe19c', '#ffffff'] : ['#ff9a3c', '#5a5560', '#ffffff']);
    s.sinceItem += 1;
    const chance = (has('finale') ? 0.08 : 0.05) + s.sinceItem * 0.005;
    if (e.kind !== 'gob-gold' && !e.squadId && Math.random() < chance) {
      drop(e.x, e.y);
      s.sinceItem = 0;
    }
    // Day 17: Glut-Kobold explosive blast ring & domino chain reaction!
    if (e.kind === 'gob-bomb') {
      if (bombChain > 0) {
        sfx.boomChain(bombChain);
        award(40, e.x, e.y - 18, '#ffae52');
        pop(e.x, e.y - 38, tr('adv_game_chain_boom', { n: bombChain + 1 }), '#ffae52', 15);
      } else {
        sfx.boom();
      }
      if (!reduced) s.shake = 0.28;
      s.shockwaves.push({ x: e.x, y: e.y, r: 16, max: 98, life: 0.9, color: '#ff8a3a' });
      burst(e.x, e.y, 24, ['#ff6a1f', '#ffd27a', '#ffffff'], 250);
      for (const o of s.enemies) if (!o.dead && Math.hypot(o.x - e.x, o.y - e.y) < 96) hurtEnemy(o, 3, false, bombChain + 1);
    }
    // Day 22: Eiskobold cracks into 2 bouncy mini-splits!
    if (e.kind === 'gob-ice' && !e.small) {
      sfx.iceSplit();
      s.shockwaves.push({ x: e.x, y: e.y, r: 12, max: 62, life: 0.75, color: '#9be2ff' });
      const sid = ++s.splitSeq;
      s.splitCounts[sid] = { killed: 0 };
      for (const d of [-1, 1]) {
        s.born.push(enemy('gob-ice', { small: true, splitId: sid, h: 28, hp: 1, max: 1, pts: 12, x: e.x + d * 12, y: e.y, tx: clamp(e.x + d * 46, 30, W - 30), ty: e.ty + 10, mode: 'hover' }));
      }
    }
  };

  const hurtEnemy = (e, dmg, fromPot = false, bombChain = 0) => {
    if (e.dead) return;
    e.flash = 0.12;
    if (e.kind === 'gob-gold' && e.hp > dmg) {
      sfx.coin();
      drop(e.x, e.y + 8, 'coin', { vx: rand(-60, 60) });
    }
    if (e.kind === 'gob-pot' && e.helmetHp > 0) {
      e.helmetHp -= dmg;
      if (e.helmetHp > 0) {
        sfx.clang();
        burst(e.x, e.y - 12, 8, ['#d8e2f0', '#ffe19c', '#ffffff'], 130);
        return;
      }
      e.potOff = true;
      sfx.potPop();
      burst(e.x, e.y - 16, 12, ['#d8e2f0', '#ffe19c', '#ffffff'], 170);
      s.balls.push({ x: e.x, y: e.y - 18, vx: rand(-55, 55), vy: -380, dmg: 2, kind: 'pot-lid', r: 16, pierce: 2, hit: new Set([e]), spin: pick([-1, 1]) * 10 });
      return;
    }
    e.hp -= dmg;
    if (e.hp <= 0) {
      kill(e, false, bombChain);
      if (fromPot) {
        award(25, e.x, e.y - 20, '#d8e6ff');
        pop(e.x, e.y - 38, tr('adv_game_pot_bonk'), '#d8e6ff', 14);
      }
    } else sfx.hit();
  };

  const hurtMiniBoss = (dmg) => {
    const m = s.miniBoss;
    if (!m || m.leaving || m.y < 20) return;
    m.hp -= dmg;
    m.flash = 0.1;
    sfx.hit();
    if (m.hp <= 0) {
      m.leaving = true;
      sfx.stoveWhistle();
      burst(m.x, m.y, 38, ['#ff9a3c', '#ffe19c', '#ffffff'], 250);
      award(75, m.x, m.y + 10, '#ffe19c');
      pop(m.x, m.y + 34, tr('adv_game_stove_lid'), '#ffe19c', 16);
      drop(m.x, m.y + 18, 'zstar');
    }
  };

  const hurtMiniWorm = (dmg, hx, hy) => {
    const w = s.miniWorm;
    if (!w || w.leaving) return;
    encore?.pong(s, w);
    w.hp -= dmg;
    w.flash = 0.1;
    sfx.coin();
    award(15, hx, hy, '#7cffb2');
    burst(hx, hy, 8, ['#7cffb2', '#ffe19c'], 130);
    if (w.hp <= 0) {
      w.leaving = true;
      sfx.wormRoar();
      burst(w.x, w.y, 38, ['#7cffb2', '#ffe19c', '#ffffff'], 250);
      award(80, w.x, w.y + 12, '#7cffb2');
      pop(w.x, w.y + 34, tr('adv_game_worm_scale'), '#7cffb2', 16);
      drop(w.x, w.y + 18, 'zstar');
    }
  };

  const hurtBoss = (dmg, hx = null, hy = null, segIdx = 0) => {
    const b = s.boss;
    if (!b || b.dead || (b.introTimer || 0) > 0.25 || b.y < 30) return;
    if (b.kind === 'boss-worm') encore?.pong(s, b);
    b.hp -= dmg;
    encore?.bossHit(s, b);
    b.flash = 0.11;
    b.hitFlash = 0.12;
    if (b.hp > 0) {
      b.recoil = Math.min(1, (b.recoil || 0) + 0.45);
      b.hitRecoil = Math.min(1, (b.hitRecoil || 0) + 0.55);
      if (!reduced) {
        b.squashX = Math.max(b.squashX || 1, 1.07);
        b.squashY = Math.min(b.squashY || 1, 0.93);
      }
      const ix = hx ?? b.x;
      const iy = hy ?? b.y;
      if (b.phase === 1 && b.hp <= b.max * 0.5) {
        b.phase = 2;
        b.phaseFlash = 1.25;
        b.burstLeft = 0;
        b.telegraph = 0;
        b.nextPat = null;
        b.shot = Math.max(b.shot, 1.05);
        sfx.bossPhase();
        s.shockwaves.push({ x: b.x, y: b.y, r: 30, max: 145, life: 1.0, color: b.aura || '#ffe19c' });
        burst(b.x, b.y, reduced ? 10 : 28, ['#ffe19c', '#ffffff', '#9be2ff'], 220);
        pop(b.x, b.y + 52, tr('adv_game_boss_phase2'), '#ffe19c', 17);
      }
      if (!b.enraged && b.hp <= b.max * 0.4) {
        b.enraged = true;
        b.enrageFlash = 1.3;
        b.enrageSteamT = 0.05;
        sfx.bossEnrage();
        if (!reduced) {
          s.shake = Math.max(s.shake, 0.34);
          b.squashX = 1.18;
          b.squashY = 0.84;
        }
        s.shockwaves.push({ x: b.x, y: b.y, r: 28, max: 165, life: 1.0, color: '#ff5c38' });
        burst(b.x, b.y, reduced ? 10 : 34, ['#ff5c38', '#ffe19c', '#ffffff', '#ff9638'], 250);
        pop(b.x, b.y + 58, tr('adv_game_boss_enrage'), '#ff784f', 18);
      }
      if (b.kind === 'boss-worm' && segIdx > 0) {
        if (b.segFlash) b.segFlash[segIdx] = 0.18;
        sfx.scaleHit();
        burst(ix, iy, 7, ['#7cffb2', '#ffe19c', '#ffffff'], 135);
      } else {
        sfx.bossHit(clamp(b.hp / b.max, 0, 1));
        const cols = b.kind === 'boss-worm'
          ? ['#7cffb2', '#ffe19c', '#ffffff']
          : b.kind === 'boss-frost'
            ? ['#9be2ff', '#d6f4ff', '#ffffff']
            : b.kind === 'boss-gold'
              ? ['#ffe19c', '#ff6b7a', '#ffffff']
              : b.kind === 'boss-stove' || b.kind === 'boss-ember'
                ? ['#ffae52', '#ffe19c', '#ffffff']
                : ['#ffd27a', '#ff9a3c', '#ffffff'];
        burst(ix, iy, 6, cols, 120);
      }
      return;
    }
    b.dead = true;
    if (duel) s.clearTime = s.time;
    s.coal = [];
    award(250, b.x, b.y, '#7cffb2');
    s.bossDying = {
      kind: b.kind,
      acc: b.acc,
      aura: b.aura,
      x: b.x,
      y: b.y,
      h: b.h,
      trail: b.trail ? b.trail.slice() : [],
      t: 0,
      duration: 1.35,
      nextPop: 0.06,
      popsDone: 0,
      boomed: false,
    };
  };

  const hurtPlayer = () => {
    if (s.hurt > 0 || (duel && s.boss?.dead)) return;
    s.hurt = 1.6;
    if (!reduced) s.shake = 0.35;
    s.combo = 0;
    if (!reduced) navigator.vibrate?.(40);
    if (s.shield > 0) {
      s.shield = 0;
      triggerGlobeShockwave();
      return;
    }
    sfx.hurt();
    sfx.heroOuch();
    s.lives -= 1;
    if (!duel) s.level = Math.max(1, s.level - 1);
    pop(s.x, s.y - 40, '−♥', '#ff6b7a', 20);
    burst(s.x, s.y, 20, ['#ffffff', '#ff6b7a'], 200);
  };

  const launchFondueBread = (count = 5) => {
    for (let i = 0; i < count; i += 1) {
      const u = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      s.balls.push({
        x: clamp(s.x + u * 22, 24, W - 24),
        y: s.y - 26,
        originX: s.x,
        originY: s.y - 18,
        vx: u * 112,
        vy: -435 - (1 - Math.abs(u)) * 45,
        dmg: 1,
        kind: 'fondue-bread',
        fondueBread: true,
        r: 18,
        pierce: 6,
        age: 0,
        hit: new Set(),
      });
    }
  };

  const triggerFondue = () => {
    s.power.fondue = 6.5;
    s.fonduePopChain = 0;
    sfx.fondueStart();
    if (!reduced) s.shake = Math.max(s.shake, 0.22);
    s.shockwaves.push({ x: s.x, y: s.y - 16, r: 22, max: 210, life: 1.0, color: '#ffd95e' });
    burst(s.x, s.y - 16, reduced ? 8 : 26, ['#ffe885', '#ffd04a', '#fff6cc', '#ffae42'], 220);
    launchFondueBread(5);
    let stuckAny = false;
    for (const e of s.enemies) {
      if (!e.dead && e.delay <= 0) {
        e.cheesed = Math.max(e.cheesed || 0, 6.5);
        stuckAny = true;
      }
    }
    for (const c of s.coal) {
      if (!c.gone) {
        c.cheesed = Math.max(c.cheesed || 0, 6.5);
        stuckAny = true;
      }
    }
    if (s.boss && !s.boss.dead) {
      s.boss.cheesed = Math.max(s.boss.cheesed || 0, 4.5);
      stuckAny = true;
    }
    if (stuckAny) sfx.cheeseStick();
    pop(s.x, s.y - 48, tr('adv_game_item_fondue'), '#ffe68a', 16);
  };

  // 1) 🎺 Alphorn-Schallwelle: expanding golden sound-waves + curving twin golden notes
  const launchAlphornBlast = () => {
    sfx.alphornBlast();
    s.balls.push({
      x: s.x,
      y: s.y - 38,
      vx: 0,
      vy: -365,
      dmg: 2,
      kind: 'alphorn-wave',
      alphornWave: true,
      r: 18,
      pierce: 4,
      coalCleared: 0,
      age: 0,
      hit: new Set(),
    });
    for (const dir of [-1, 1]) {
      s.balls.push({
        x: clamp(s.x + dir * 20, 22, W - 22),
        y: s.y - 30,
        vx: dir * 130,
        vy: -435,
        curve: -dir * 155,
        dmg: 1,
        kind: 'alphorn-note',
        alphornNote: true,
        r: 12,
        pierce: 0,
        spin: dir * 7.5,
        age: 0,
        hit: new Set(),
      });
    }
  };

  const triggerAlphorn = () => {
    s.power.alphorn = 6.0;
    sfx.alphornStart();
    if (!reduced) s.shake = Math.max(s.shake, 0.20);
    s.shockwaves.push({ x: s.x, y: s.y - 20, r: 22, max: 185, life: 1.0, color: '#ffd866' });
    burst(s.x, s.y - 20, reduced ? 8 : 26, ['#ffe47a', '#ffbe3d', '#ffffff', '#ff9f43'], 225);
    pop(s.x, s.y - 48, tr('adv_game_alphorn_on'), '#ffe47a', 16);
    launchAlphornBlast();
  };

  // 2) 🧀 Raclette-Schaber: stretchy molten cheese globs glue goblins + Gschwellti potatoes bonk for 2x!
  const launchRacletteCheese = (count = 2) => {
    for (let i = 0; i < count; i += 1) {
      const u = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      s.balls.push({
        x: clamp(s.x + u * 20, 22, W - 22),
        y: s.y - 30,
        vx: u * 85,
        vy: -460 - (1 - Math.abs(u)) * 35,
        dmg: 1,
        kind: 'raclette-cheese',
        racletteCheese: true,
        r: 14,
        pierce: 1,
        age: 0,
        hit: new Set(),
      });
    }
  };

  const triggerRaclette = () => {
    s.power.raclette = 6.5;
    sfx.racletteStart();
    if (!reduced) s.shake = Math.max(s.shake, 0.18);
    s.shockwaves.push({ x: s.x, y: s.y - 20, r: 20, max: 180, life: 0.95, color: '#ffb845' });
    burst(s.x, s.y - 18, reduced ? 8 : 24, ['#ffd662', '#ffae38', '#fff4c2', '#d97a2b'], 210);
    pop(s.x, s.y - 48, tr('adv_game_raclette_on'), '#ffd978', 16);
    launchRacletteCheese(2);
  };

  // 3) 🐄 Kuhglocken-Sturm: ricocheting golden cowbells with luminous cowbell-ring shockwaves!
  const launchCowbellShot = (dir = 1) => {
    s.balls.push({
      x: clamp(s.x + dir * 14, 24, W - 24),
      y: s.y - 32,
      vx: dir * rand(175, 240),
      vy: -435,
      dmg: 1,
      kind: 'cowbell-shot',
      cowbellShot: true,
      bounces: 3,
      bounceCount: 0,
      r: 13,
      pierce: 3,
      spin: dir * 14,
      hit: new Set(),
    });
  };

  const triggerCowbell = () => {
    s.power.cowbell = 6.5;
    sfx.cowbellStart();
    if (!reduced) s.shake = Math.max(s.shake, 0.20);
    s.shockwaves.push({ x: s.x, y: s.y - 20, r: 22, max: 185, life: 1.0, color: '#ffe066' });
    burst(s.x, s.y - 18, reduced ? 8 : 24, ['#ffe066', '#ffb830', '#7cffb2', '#ffffff'], 215);
    pop(s.x, s.y - 48, tr('adv_game_cowbell_on'), '#ffe57a', 16);
    launchCowbellShot(pick([-1, 1]));
  };

  const triggerCheer = (dur = 0.72, playBell = false) => {
    if (!s) return;
    s.heroCheerT = Math.max(s.heroCheerT || 0, dur);
    if (playBell) sfx.heroCheer();
  };

  const isAceMode = () => {
    if (!s || !s.power) return false;
    const p = s.power;
    return Boolean(
      p.punch > 0 || p.wreath > 0 || p.freeze > 0 || p.reindeer > 0 ||
      p.canes > 0 || p.lucky > 0 || p.fondue > 0 || p.peanut > 0 ||
      p.alphorn > 0 || p.raclette > 0 || p.cowbell > 0
    );
  };

  const take = (it) => {
    encore?.pickup(s, it);
    const p = s.power;
    if (!reduced) {
      s.sqx = 1.13;
      s.sqy = 0.89;
    }
    if (it.kind !== 'peanut' && it.kind !== 'coin') {
      triggerCheer(0.62, it.kind === 'gift' || it.kind === 'gift-chute');
    }
    if (it.kind === 'peanut') {
      sfx.crunch();
      burst(it.x, it.y, 12, ['#f4c27a', '#ffe19c', '#d88c42']);
      award(35, it.x, it.y, '#ffd891');
    } else if (it.kind === 'coin') {
      sfx.coin();
      burst(it.x, it.y, 10, ['#ffe19c', '#ffc23d', '#ffffff']);
      award(20, it.x, it.y, '#ffe19c');
    } else if (it.kind === 'gift-chute') {
      sfx.chutePop();
      burst(it.x, it.y, 14, ['#ff6b7a', '#ffe19c', '#7cffb2']);
      award(25, it.x, it.y, '#7cffb2');
      s.chuteStreak += 1;
      if (s.chuteStreak % 3 === 0) {
        award(60, it.x, it.y - 18, '#ffe19c');
        pop(it.x, it.y - 36, tr('adv_game_chute_streak'), '#ffe19c', 15);
      }
    } else if (it.kind === 'fondue') {
      triggerFondue();
    } else if (it.kind === 'alphorn-power') {
      triggerAlphorn();
    } else if (it.kind === 'raclette-power') {
      triggerRaclette();
    } else if (it.kind === 'cowbell-power') {
      triggerCowbell();
    } else if (it.kind === 'peanut-power') {
      s.power.peanut = 5.0;
      sfx.peanutPower();
      burst(it.x, it.y, reduced ? 8 : 20, ['#f4c27a', '#ffe19c', '#ffffff', '#ff6b7a'], 180);
      pop(s.x, s.y - 46, tr('adv_game_item_peanut'), '#ffd891', 16);
    } else if (it.kind === 'mandarin') {
      sfx.mandarin();
      burst(it.x, it.y, 16, ['#ff9b26', '#ffe19c', '#ffffff']);
      for (let i = 0; i < 14; i += 1) {
        s.balls.push({ x: rand(18, W - 18), y: H + i * 24, vx: rand(-22, 22), vy: -440, dmg: 2, kind: 'mandarin', r: 13, pierce: 2, hit: new Set() });
      }
      pop(s.x, s.y - 46, tr('adv_game_item_mandarin'), '#ffb84d', 15);
    } else {
      if (it.kind === 'snowflake') sfx.freeze();
      else if (it.kind === 'bell') (has('herd') ? sfx.herdBells : sfx.reindeer)();
      else if (it.kind === 'star') sfx.wishStar();
      else if (it.kind === 'gingerheart') sfx.heartUp();
      else if (it.kind === 'zstar') sfx.levelUp();
      else if (it.kind === 'bubble') sfx.shieldUp();
      else if (it.kind === 'wreath') sfx.wreathSpin();
      else if (it.kind === 'punch') sfx.punchWarm();
      else if (it.kind === 'candycane') sfx.candyPickup();
      else sfx.item();
      burst(it.x, it.y, 14, ['#ffe19c', '#7cffb2']);
      if (it.kind === 'zstar') s.level = Math.min(5, s.level + 1);
      else if (it.kind === 'punch') p.punch = 8;
      else if (it.kind === 'bubble') s.shield = 3;
      else if (it.kind === 'wreath') p.wreath = 10;
      else if (it.kind === 'snowflake') p.freeze = 5.5;
      else if (it.kind === 'bell') p.reindeer = 14;
      else if (it.kind === 'candycane') p.canes = 11;
      else if (it.kind === 'star') p.lucky = 10;
      else if (it.kind === 'gingerheart') s.lives = Math.min(5, s.lives + 1);
      if (it.kind === 'gift') award(25, it.x, it.y, '#7cffb2');
      else pop(s.x, s.y - 46, tr(it.kind === 'bell' && has('herd') ? 'adv_game_herd_call' : `adv_game_item_${it.kind}`), '#ffe19c', 14);
    }

    if (it.fromSami && s.visitor && s.visitor.kind === 'samichlaus') {
      s.visitor.caught += 1;
      if (s.visitor.caught === 3 && !s.visitor.bonusGiven) {
        s.visitor.bonusGiven = true;
        sfx.bells();
        award(100, clamp(s.visitor.x, 76, W - 76), s.visitor.y - 54, '#ffe19c', tr('adv_game_sami_bonus'), 15);
        drop(clamp(s.visitor.x, 44, W - 44), s.visitor.y - 28, 'zstar', { vy: -305, vx: rand(-30, 30), arc: true, pickDelay: 0.4 });
      }
    }
  };

  const giantInterval = () => (isNewToday('giant') ? 8 : 12);

  const shoot = () => {
    const nutty = s.power.peanut > 0;
    const add = (dx, vx, o = {}) => s.balls.push({
      x: s.x + dx,
      y: s.y - 34,
      vx,
      vy: nutty ? -540 : -560,
      dmg: 1,
      kind: nutty ? 'peanut-shot' : 'snowball',
      peanutShot: nutty,
      r: nutty ? 10 : 7,
      pierce: 0,
      hit: new Set(),
      ...o,
    });
    s.shots += 1;
    s.heroThrowT = 0.135;
    s.heroThrowSide = s.shots % 2;
    if (nutty) sfx.peanutThrow();
    else sfx.throw(s.power.punch > 0, s.heroThrowSide);
    if (!reduced) {
      s.sqx = 0.94;
      s.sqy = 1.07;
      s.puffs.push({ x: s.x, y: s.y - 31, r: 5, max: 18, life: 1 });
      if (s.parts.length < Math.min(220, particleCap)) {
        for (let i = 0; i < 2; i += 1) {
          s.parts.push({ x: s.x + rand(-8, 8), y: s.y - 32, vx: rand(-38, 38), vy: rand(-75, -25), life: 0.42, d: 2.6, r: rand(1.3, 2.5), c: '#e6f4ff' });
        }
      }
    }
    // Day 23: rolling 3D Mega-Snowball avalanche (crushes coal & plows columns!)
    if (has('giant') && s.shots % giantInterval() === 0) {
      sfx.avalanche();
      add(0, 0, { kind: img.megasnow ? 'megasnow' : 'snowball', r: 24, dmg: 4, pierce: 8, vy: -395, mega: true, megaHits: 0 });
    }
    const fan = [[[0, 0]], [[-8, 0], [8, 0]], [[0, 0], [-10, -55], [10, 55]], [[-7, 0], [7, 0], [-14, -75], [14, 75]], [[0, 0], [-9, -40], [9, 40], [-18, -110], [18, 110]]][s.level - 1];
    for (const [dx, vx] of fan) add(dx, vx);
    encore?.volley(s, fan, add);
    if (s.power.canes > 0 && s.shots % 4 === 0) {
      sfx.candyThrow();
      for (const d of [-1, 1]) add(d * 18, d * 190, { kind: 'candycane', r: 14, dmg: 2, pierce: 9, vy: -450, curve: -d * 290, boomerang: true, age: 0 });
    }
    if (s.power.fondue > 0 && s.shots % 6 === 0) {
      sfx.fondueToss();
      launchFondueBread(2);
    }
    if (s.power.alphorn > 0 && s.shots % 8 === 0) {
      launchAlphornBlast();
    }
    if (s.power.raclette > 0) {
      if (s.shots % 6 === 0) {
        sfx.racletteFlip();
        launchRacletteCheese(2);
      }
      if (s.shots % 4 === 2) {
        add(rand(-10, 10), rand(-40, 40), {
          kind: 'raclette-potato',
          raclettePotato: true,
          r: 12,
          dmg: 1,
          vy: -535,
          spin: pick([-1, 1]) * 12,
        });
      }
    }
    if (s.power.cowbell > 0 && s.shots % 6 === 0) {
      launchCowbellShot(s.shots % 12 === 0 ? 1 : -1);
    }
    if (s.power.reindeer > 0) {
      const count = has('herd') ? 2 : 1;
      const starBurst = has('herd') && s.shots % 8 === 0;
      for (let i = 0; i < count; i += 1) {
        const rp = s.reinPos[i];
        const crossVx = starBurst ? (i === 0 ? -95 : 95) : 0;
        s.balls.push({
          x: rp.x,
          y: rp.y - 18,
          vx: crossVx,
          vy: -540,
          dmg: starBurst ? 2 : 1,
          kind: nutty ? 'peanut-shot' : 'snowball',
          peanutShot: nutty,
          r: nutty ? 10 : (starBurst ? 9 : 7),
          pierce: starBurst ? 1 : 0,
          hit: new Set(),
        });
      }
    }
  };

  // ---------- one step ----------
  const playSneezeSfx = () => {
    if (s.time - (s.lastSneezeSfx || 0) < 0.22) return;
    s.lastSneezeSfx = s.time;
    sfx.sneeze();
  };
  const spawnSneezeSnow = (x, y, count = 4) => {
    const cap = reduced ? 18 : 68;
    if (s.sneezeFlakes.length > cap) return;
    const n = reduced ? Math.min(2, count) : count;
    for (let i = 0; i < n; i += 1) {
      s.sneezeFlakes.push({
        x: x + rand(-14, 14),
        y: y + rand(-6, 10),
        vx: rand(-34, 34),
        vy: rand(56, 108),
        sz: rand(12, 21),
        rot: rand(0, TAU),
        vr: rand(-2.2, 2.2),
        p: rand(0, TAU),
        t: 0,
      });
    }
  };
  const noseAnimFrame = (age) => {
    if (reduced) return age > 2.55 ? 3 : 0;
    if (age < 0.42) return 0;
    if (age < 1.28) return Math.floor((age - 0.42) * 5.2) % 2 === 0 ? 1 : 2;
    if (age < 1.72) return 3;
    if (age < 2.55) return Math.floor((age - 1.72) * 6.0) % 2 === 0 ? 1 : 2;
    return 3;
  };

  const moveEnemies = (dt) => {
    const slow = s.power.freeze > 0 ? 0.1 : 1;
    for (const e of s.enemies) {
      if (e.cheesed > 0) e.cheesed = Math.max(0, e.cheesed - dt);
      else if (s.power.fondue > 0 && e.delay <= 0 && e.y > 0) e.cheesed = Math.min(4.0, s.power.fondue);
      if (e.gluedTimer > 0) e.gluedTimer = Math.max(0, e.gluedTimer - dt);
      if (e.knockT > 0) {
        e.knockT = Math.max(0, e.knockT - dt);
        e.x = clamp(e.x + (e.knockVx || 0) * dt, 24, W - 24);
        e.tx = clamp((e.tx ?? e.x) + (e.knockVx || 0) * dt * 0.55, 28, W - 28);
        e.knockVx = (e.knockVx || 0) * Math.max(0, 1 - dt * 6);
      }
      if (e.sneezeT > 0) {
        const prevAge = e.sneezeAge || 0;
        e.sneezeT = Math.max(0, e.sneezeT - dt);
        e.sneezeAge = prevAge + dt;
        e.snowDropT = (e.snowDropT ?? 0.35) - dt;
        if (e.snowDropT <= 0) {
          spawnSneezeSnow(e.x, e.y + 8, 3);
          e.snowDropT = rand(0.45, 0.72);
        }
        if (prevAge < 1.35 && e.sneezeAge >= 1.35) {
          playSneezeSfx();
          spawnSneezeSnow(e.x, e.y + 6, 6);
          burst(e.x, e.y, reduced ? 4 : 10, ['#ffffff', '#cfe8ff', '#9be2ff'], 140);
          pop(e.x, e.y - 22, tr('adv_game_sneeze'), '#d8f3ff', 13);
        }
        if (e.sneezeT <= 0 && !e.dead) {
          playSneezeSfx();
          spawnSneezeSnow(e.x, e.y + 6, 8);
          burst(e.x, e.y, reduced ? 6 : 16, ['#ffffff', '#bfe6ff', '#f4c27a'], 185);
          kill(e);
          continue;
        }
      }
      const d = dt * slow * (e.cheesed > 0 ? 0.05 : 1) * (e.gluedTimer > 0 ? 0.02 : 1) * (e.sneezeT > 0 ? 0.22 : 1);
      e.flash -= dt;
      if (e.delay > 0) {
        e.delay -= d;
        e.x = e.sx;
        e.y = e.sy;
        continue;
      }
      e.t += d;
      if (e.mode === 'enter') {
        const k = Math.min(1, e.t / 1.4);
        const q = 1 - (1 - k) ** 3;
        e.x = e.sx + (e.tx - e.sx) * q + Math.sin(k * Math.PI) * 60 * Math.sign(W / 2 - e.sx);
        e.y = e.sy + (e.ty - e.sy) * q + Math.sin(k * Math.PI) * 70;
        if (k >= 1) e.mode = 'hover';
      } else if (e.mode === 'hover') {
        e.ty += 2.2 * d;
        const gx = e.tx + Math.sin(s.time * 0.9) * 24;
        const gy = e.ty + Math.sin(s.time * 2 + e.p) * 5;
        e.x += (gx - e.x) * Math.min(1, d * 4);
        e.y += (gy - e.y) * Math.min(1, d * 4);
        const eager = (e.kind === 'gob-fly' ? (isNewToday('flyers') ? 0.24 : 0.16) : 0.018) * (1 + s.wave * 0.08);
        if (!(e.sneezeT > 0) && !(e.gluedTimer > 0) && Math.random() < eager * d) {
          if (e.kind === 'gob-fly') {
            e.mode = 'telegraph';
            e.warnT = 0.65;
            e.swoopX0 = e.x;
            e.swoopY0 = e.y;
            e.swoopSide = e.x < s.x ? 1 : -1;
            e.swoopAimX = clamp(s.x, 48, W - 48);
            sfx.swoop();
          } else {
            e.mode = 'dive';
            e.vx = clamp((s.x - e.x) * 0.5, -110, 110);
            e.vy = 60;
          }
        }
      } else if (e.mode === 'telegraph') {
        e.warnT -= d;
        e.x = e.swoopX0 + Math.sin(e.warnT * 28) * 2.5;
        e.y = e.swoopY0 - (0.65 - e.warnT) * 14;
        if (e.warnT <= 0) {
          e.mode = 'swoop';
          e.swoopP = 0;
        }
      } else if (e.mode === 'swoop') {
        e.swoopP += d * (0.48 + s.wave * 0.012);
        const u = e.swoopP;
        const midX = (e.swoopX0 + e.swoopAimX) * 0.5 + e.swoopSide * 55;
        const lowY = Math.min(H - 115, s.y - 12);
        const endX = clamp(e.swoopAimX + e.swoopSide * 115, 36, W - 36);
        const inv = 1 - u;
        e.x = inv * inv * e.swoopX0 + 2 * inv * u * midX + u * u * endX;
        e.y = e.swoopY0 + Math.sin(u * Math.PI) * (lowY - e.swoopY0);
        if (u >= 1) {
          e.mode = 'hover';
          e.tx = clamp(e.x, 44, W - 44);
          e.ty = Math.min(e.ty, 210);
        }
      } else if (e.mode === 'squad') {
        e.x += e.vx * d;
        e.y = e.baseY + Math.sin(e.t * 3.8) * 34;
        if (e.x < -70 || e.x > W + 70) {
          e.dead = true;
          e.gone = true;
        }
      } else if (e.mode === 'heist') {
        e.heistT -= d;
        e.x += e.vx * d;
        e.y = 132 + Math.sin(e.t * 3.1) * 44;
        if (!reduced && s.parts.length < particleCap && Math.random() < 0.35) {
          s.parts.push({ x: e.x, y: e.y, vx: rand(-20, 20), vy: rand(10, 40), life: 0.5, d: 2.0, r: rand(1.4, 2.8), c: '#ffe19c' });
        }
        if (e.heistT > 0) {
          if (e.x < 34 && e.vx < 0) e.vx = -e.vx;
          if (e.x > W - 34 && e.vx > 0) e.vx = -e.vx;
        } else if (e.x < -50 || e.x > W + 50) {
          e.dead = true;
          e.gone = true;
        }
      } else if (e.mode === 'dive') {
        e.vy = Math.min(190 + s.wave * 8, e.vy + 190 * d);
        e.x += (e.vx + Math.sin(e.t * 5) * 50) * d;
        e.y += e.vy * d;
        if (e.y > H + 40) {
          e.y = -40;
          e.sx = clamp(e.x, 30, W - 30);
          e.sy = -40;
          e.t = 0;
          e.mode = 'enter';
          e.ty = Math.min(e.ty, 230);
        }
      } else if (e.mode === 'cross') {
        e.x += e.vx * d;
        e.y += Math.sin(e.t * 4) * 60 * d;
        if (e.x < -50 || e.x > W + 50) {
          e.dead = true;
          e.gone = true;
        }
      }
      if (!e.dead && Math.hypot(e.x - s.x, e.y - s.y) < e.h * 0.36 + 15) {
        const was = s.hurt;
        hurtPlayer();
        if (was <= 0) hurtEnemy(e, 3);
      }
    }
    const ready = s.enemies.filter((e) => e.mode === 'hover' && e.y > 0 && !(e.cheesed > 0) && !(e.gluedTimer > 0) && !(e.sneezeT > 0));
    s.dropT = (s.dropT ?? 1.5) - dt * slow;
    if (s.dropT <= 0 && ready.length) {
      const e = pick(ready);
      const aimFactor = (isNewToday('bubble') && s.shield > 0) ? 0.38 : (s.wave > 5 ? 0.3 : 0);
      if (!encore?.misfire(s, e)) {
        s.coal.push({ x: e.x, y: e.y + 14, vx: aimFactor ? clamp((s.x - e.x) * aimFactor, -72, 72) : 0, vy: 135 + s.wave * 11, r: 8, a: rand(0, 6) });
      }
      s.dropT = Math.max(0.16, 1.35 - s.wave * 0.085) * rand(0.6, 1.3);
    }
  };

  const spawnBossCoal = (o) => {
    s.coal.push({
      x: o.x,
      y: o.y,
      baseX: o.x,
      vx: o.vx || 0,
      vy: o.vy || 150,
      ay: o.ay || 0,
      r: o.r || 9,
      a: o.a ?? rand(0, 6),
      age: 0,
      kind: o.kind || 'coal',
      hot: Boolean(o.hot),
      fire: Boolean(o.fire),
      splitAt: o.splitAt || 0,
      bounces: o.bounces || 0,
      amp: o.amp || 0,
      phase: o.phase || 0,
      curveRate: o.curveRate || 0,
      cheesed: s.power.fondue > 0 ? Math.min(4.5, s.power.fondue) : 0,
    });
  };

  const fireBossPattern = (b, pat, p2, v) => {
    const originY = b.y + (b.kind === 'boss-worm' ? 28 : 48);
    if (pat === 'fan') {
      for (let i = -2; i <= 2; i += 1) {
        const isSplit = p2 && i === 0;
        spawnBossCoal({
          x: b.x + i * 10,
          y: originY,
          vx: i * 48,
          vy: isSplit ? v * 0.86 : v,
          r: isSplit ? 11 : 9,
          kind: isSplit ? 'coal-split' : 'coal',
          splitAt: isSplit ? 0.85 : 0,
          hot: isSplit || Math.abs(i) === 2,
        });
      }
      return 1.85;
    }
    if (pat === 'bounce') {
      for (const dir of [-1, 1]) {
        spawnBossCoal({
          x: b.x + dir * 24,
          y: originY,
          vx: dir * 148,
          vy: v * 0.88,
          r: 10,
          kind: 'coal-bounce',
          bounces: 1,
          hot: true,
        });
      }
      spawnBossCoal({ x: b.x, y: originY, vx: 0, vy: v * 0.90, r: 9, kind: 'coal' });
      if (p2) {
        b.burstLeft = 1;
        b.burstGap = 0.44;
        b.burstPat = 'bounce-2';
        b.burstStep = 0;
      }
      return 2.05;
    }
    if (pat === 'split') {
      for (const dir of [-1, 1]) {
        spawnBossCoal({
          x: b.x + dir * 34,
          y: originY,
          vx: dir * 32,
          vy: v * 0.82,
          r: 11,
          kind: 'coal-split',
          splitAt: 0.85,
          hot: true,
        });
      }
      if (p2) {
        spawnBossCoal({
          x: b.x,
          y: originY - 6,
          vx: 0,
          vy: v * 0.74,
          r: 11,
          kind: 'coal-split',
          splitAt: 0.98,
          hot: true,
        });
      }
      return 2.15;
    }
    if (pat === 'ice') {
      sfx.coalIce();
      const lanes = p2 ? [-2, -1, 0, 1, 2] : [-1.5, -0.5, 0.5, 1.5];
      for (let i = 0; i < lanes.length; i += 1) {
        const lane = lanes[i];
        spawnBossCoal({
          x: clamp(b.x + lane * 56, 40, W - 40),
          y: originY - 6,
          vx: lane * 14,
          vy: v * 0.78,
          r: 10,
          kind: 'coal-ice',
          amp: p2 ? 28 : 34,
          phase: i * 0.95,
        });
      }
      return 2.05;
    }
    if (pat === 'aimed') {
      b.burstAim = Math.atan2(s.y - originY, s.x - b.x);
      const useFire = Boolean(img.fireball);
      spawnBossCoal({
        x: b.x,
        y: originY,
        vx: Math.cos(b.burstAim) * v * 1.15,
        vy: Math.sin(b.burstAim) * v * 1.15,
        r: useFire ? 11 : 9,
        kind: useFire ? 'fireball' : 'coal',
        hot: true,
        fire: useFire,
      });
      b.burstLeft = p2 ? 3 : 2;
      b.burstGap = 0.30;
      b.burstPat = 'aimed-next';
      b.burstStep = 1;
      return 1.95;
    }
    if (pat === 'spiral') {
      sfx.coalSpiral();
      const count = p2 ? 7 : 6;
      const spinDir = b.patIdx % 2 === 0 ? 1 : -1;
      b.spiralSpin += 0.42;
      for (let i = 0; i < count; i += 1) {
        const ang = (i / count) * TAU + b.spiralSpin;
        spawnBossCoal({
          x: b.x,
          y: b.y + 18,
          vx: Math.cos(ang) * v * 0.76,
          vy: Math.sin(ang) * v * 0.76 + 38,
          r: 9,
          kind: 'coal-spiral',
          curveRate: spinDir * 0.28,
          hot: true,
        });
      }
      if (p2) {
        b.burstLeft = 1;
        b.burstGap = 0.48;
        b.burstPat = 'spiral-2';
        b.burstStep = 0;
      }
      return 2.25;
    }
    // 'lob': arching fireplace spark shower
    const count = p2 ? 5 : 4;
    const useFire = Boolean(img.fireball);
    for (let i = 0; i < count; i += 1) {
      const u = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      const isBounce = Math.abs(u) > 0.8;
      spawnBossCoal({
        x: b.x + u * 26,
        y: originY - 12,
        vx: u * 118,
        vy: -62 - (1 - Math.abs(u)) * 28,
        ay: 235,
        r: isBounce ? 10 : 9,
        kind: isBounce ? 'coal-bounce' : (useFire && i % 2 === 1 ? 'fireball' : 'coal'),
        bounces: isBounce ? 1 : 0,
        hot: true,
        fire: !isBounce && useFire && i % 2 === 1,
      });
    }
    return 2.05;
  };

  const moveBoss = (dt) => {
    const b = s.boss;
    if (!b || b.dead) return;
    if (b.cheesed > 0) b.cheesed = Math.max(0, b.cheesed - dt);
    if (b.gluedTimer > 0) b.gluedTimer = Math.max(0, b.gluedTimer - dt);
    if (b.sneezeT > 0) {
      const prev = b.sneezeAge || 0;
      b.sneezeT = Math.max(0, b.sneezeT - dt);
      b.sneezeAge = prev + dt;
      b.snowDropT = (b.snowDropT ?? 0.3) - dt;
      if (b.snowDropT <= 0) {
        spawnSneezeSnow(b.x, b.y + 18, 5);
        b.snowDropT = 0.42;
      }
      if (prev < 1.35 && b.sneezeAge >= 1.35) {
        playSneezeSfx();
        spawnSneezeSnow(b.x, b.y + 18, 9);
        pop(b.x, b.y + 48, tr('adv_game_sneeze'), '#d8f3ff', 15);
      }
    }
    const d = dt * (s.power.freeze > 0 ? 0.25 : 1) * (b.cheesed > 0 ? 0.35 : 1) * (b.gluedTimer > 0 ? 0.45 : 1);
    b.flash = Math.max(0, b.flash - dt);
    b.hitFlash = Math.max(0, (b.hitFlash || 0) - dt);
    b.phaseFlash = Math.max(0, (b.phaseFlash || 0) - dt);
    b.enrageFlash = Math.max(0, (b.enrageFlash || 0) - dt);
    b.recoil = Math.max(0, (b.recoil || 0) - dt * 5.5);
    b.hitRecoil = Math.max(0, (b.hitRecoil || 0) - dt * 6.2);
    if (b.biteWiggleT > 0) b.biteWiggleT = Math.max(0, b.biteWiggleT - dt);
    if (b.biteJoltY < 0) b.biteJoltY = Math.min(0, b.biteJoltY + dt * 48);
    b.squashX = (b.squashX ?? 1) + (1 - (b.squashX ?? 1)) * Math.min(1, dt * 11);
    b.squashY = (b.squashY ?? 1) + (1 - (b.squashY ?? 1)) * Math.min(1, dt * 11);
    if (b.segFlash) {
      for (let i = 0; i < b.segFlash.length; i += 1) b.segFlash[i] = Math.max(0, b.segFlash[i] - dt);
    }

    const prevX = b.x;
    // 1) Dramatic Boss Entrance Swoop + Stomp Squash (~1.25s)
    if ((b.introTimer || 0) > 0) {
      b.introTimer = Math.max(0, b.introTimer - dt);
      const swoopP = clamp((1.25 - b.introTimer) / 0.85, 0, 1);
      const ease = swoopP < 1 ? swoopP * swoopP * swoopP : 1;
      b.x = W / 2;
      b.y = -130 + (158 - -130) * ease;
      if (b.introTimer <= 0.40 && !b.introSlammed) {
        b.introSlammed = true;
        b.y = 158;
        if (!reduced) {
          b.squashX = 1.24;
          b.squashY = 0.78;
          s.shake = Math.max(s.shake, 0.28);
        }
        s.shockwaves.push({ x: b.x, y: b.y + 30, r: 24, max: 168, life: 1.0, color: b.aura || '#ffe19c' });
        burst(b.x, b.y + 36, reduced ? 8 : 30, ['#ffffff', '#cfe8ff', '#ffae52', '#ffe19c'], 235);
      }
    } else {
      const pace = b.enraged ? 1.22 : 1.0;
      b.t += d * pace;
      b.y += ((b.kind === 'boss-worm' ? 162 + Math.sin(b.t * 1.5) * 66 : 158 + Math.sin(b.t * 1.2) * 14) - b.y) * Math.min(1, d * 1.9);
      const pathX = W / 2 + Math.sin(b.t * (b.kind === 'boss-worm' ? 1.05 : 0.72)) * 122;
      // Follow Pup, then ease back into the existing flight path.
      if (b.chaseX != null || b.returning) {
        b.x += clamp((b.chaseX ?? pathX) - b.x, -190 * d, 190 * d);
        b.returning = b.x !== pathX;
      } else b.x = pathX;
    }
    b.vx = (b.x - prevX) / Math.max(dt, 0.001);
    // Secondary spring lag for boss accessory (hat/antlers/lantern/star bounces playfully behind body)
    const tgtLagX = reduced ? 0 : clamp(-b.vx * 0.026, -7, 7);
    const tgtLagY = reduced ? 0 : -(b.hitRecoil || 0) * 6.5 + Math.sin(b.t * 3.4 - 0.85) * 3.2;
    const tgtLagRot = reduced ? 0 : clamp(-b.vx / 1100, -0.12, 0.12);
    b.accLagX = (b.accLagX || 0) + (tgtLagX - (b.accLagX || 0)) * Math.min(1, dt * 8.5);
    b.accLagY = (b.accLagY || 0) + (tgtLagY - (b.accLagY || 0)) * Math.min(1, dt * 9.5);
    b.accLagRot = (b.accLagRot || 0) + (tgtLagRot - (b.accLagRot || 0)) * Math.min(1, dt * 8.5);

    // Continuous comical stove-kettle steam puffs & angry ember sparks when enraged (< 40% HP)!
    if (b.enraged && !reduced) {
      b.enrageSteamT = (b.enrageSteamT || 0) - dt;
      if (b.enrageSteamT <= 0 && s.parts.length < particleCap) {
        b.enrageSteamT = 0.09;
        for (const side of [-1, 1]) {
          s.parts.push({
            x: b.x + side * (b.h * 0.34),
            y: b.y - b.h * 0.14 + rand(-8, 6),
            vx: side * rand(38, 76),
            vy: rand(-85, -42),
            life: 0.65,
            d: 1.8,
            r: rand(2.4, 5.0),
            c: pick(['#ffffff', '#ffe5d9', '#ff7a4a', '#ffd27a']),
          });
        }
      }
    }

    if (b.kind === 'boss-worm') {
      b.trail.unshift([b.x, b.y]);
      b.trail.length = Math.min(b.trail.length, 90);
    }

    if (b.chaseX != null) return;
    const v = 148 + Math.min(48, s.wave * 3.2);
    if (b.burstLeft > 0 && b.y > 60 && (b.introTimer || 0) <= 0) {
      b.burstGap -= d;
      if (b.burstGap <= 0) {
        const originY = b.y + (b.kind === 'boss-worm' ? 28 : 48);
        if (b.burstPat === 'aimed-next') {
          const useFire = Boolean(img.fireball);
          const spread = (b.burstStep % 2 === 1 ? 0.06 : -0.06) * Math.ceil(b.burstStep / 2);
          const a = b.burstAim + spread;
          spawnBossCoal({
            x: b.x,
            y: originY,
            vx: Math.cos(a) * v * 1.15,
            vy: Math.sin(a) * v * 1.15,
            r: useFire ? 11 : 9,
            kind: useFire ? 'fireball' : 'coal',
            hot: true,
            fire: useFire,
          });
          b.burstStep += 1;
          b.burstGap = 0.30;
        } else if (b.burstPat === 'bounce-2') {
          for (const dir of [-1, 1]) {
            spawnBossCoal({
              x: b.x + dir * 24,
              y: originY,
              vx: dir * 165,
              vy: v * 0.80,
              r: 10,
              kind: 'coal-bounce',
              bounces: 1,
              hot: true,
            });
          }
        } else if (b.burstPat === 'spiral-2') {
          sfx.coalSpiral();
          const count = 6;
          b.spiralSpin -= 0.35;
          for (let i = 0; i < count; i += 1) {
            const ang = (i / count) * TAU + b.spiralSpin;
            spawnBossCoal({
              x: b.x,
              y: b.y + 18,
              vx: Math.cos(ang) * v * 0.74,
              vy: Math.sin(ang) * v * 0.74 + 38,
              r: 9,
              kind: 'coal-spiral',
              curveRate: -0.26,
              hot: true,
            });
          }
        }
        b.burstLeft -= 1;
      }
    }

    // 3) Attack Telegraph Wind-Up (~0.52s) before every special coal barrage!
    if ((b.introTimer || 0) <= 0 && b.y > 60) {
      if ((b.telegraph || 0) > 0) {
        b.telegraph = Math.max(0, b.telegraph - d);
        if (b.telegraph <= 0 && b.nextPat) {
          const p2 = b.phase >= 2;
          const pat = b.nextPat;
          b.nextPat = null;
          b.patIdx += 1;
          const cd = fireBossPattern(b, pat, p2, v);
          if (!reduced) {
            b.hitRecoil = Math.max(b.hitRecoil || 0, 0.55);
            b.squashX = 1.14;
            b.squashY = 0.88;
          }
          b.shot = cd * (b.enraged ? 0.74 : p2 ? 0.82 : 1.0);
        }
      } else {
        b.shot -= d;
        if (b.shot <= 0) {
          const kit = b.kit && b.kit.length ? b.kit : ['fan', 'bounce', 'split'];
          b.nextPat = kit[b.patIdx % kit.length];
          b.telegraph = 0.52;
          sfx.bossCharge();
        }
      }
    }
    if ((b.introTimer || 0) <= 0.2 && Math.hypot(b.x - s.x, b.y - s.y) < b.h * 0.42) hurtPlayer();
  };

  // Rare comical Stube cameo: Hamster or Pup sneaks up behind the Coal King and nips his Füdli!
  const updatePetBite = (dt) => {
    const b = s.boss;
    if (b && !b.dead && (b.introTimer || 0) <= 0 && !s.petBite && b.petPrankKind && b.petPrankT > 0) {
      b.petPrankT -= dt;
      if (b.petPrankT <= 0 && b.hp > 2) {
        const pet = b.petPrankKind;
        b.petPrankKind = null;
        loadPetSprite(pet);
        const side = b.x > W * 0.5 ? -1 : 1; // approach from the wider side so kids clearly see them run in
        const startX = side < 0 ? -44 : W + 44;
        const startY = clamp(b.y + b.h * 0.34, 150, H * 0.48);
        s.lastPetPrankWave = s.wave;
        s.lastPetKind = pet;
        s.petBite = {
          pet,
          side,
          stage: 'sneak',
          t: 0,
          x: startX,
          y: startY,
          startX,
          startY,
          fleeFromX: startX,
          fleeFromY: startY,
          flipX: side < 0, // assets face -X; flip when moving right (+X)
          bitDone: false,
          dustT: 0,
        };
        sfx.petSneak(pet);
      }
    }
    const pb = s.petBite;
    if (!pb) return;
    pb.t += dt;
    pb.dustT = (pb.dustT || 0) - dt;
    const targetX = b && !b.dead ? b.x + pb.side * (b.h * 0.35) : W * 0.5;
    const targetY = b && !b.dead ? b.y + b.h * 0.24 : 185;

    if (pb.stage === 'sneak') {
      const dur = reduced ? 0.45 : 0.85;
      const u = clamp(pb.t / dur, 0, 1);
      const ease = u * (2 - u);
      pb.x = pb.startX + (targetX - pb.startX) * ease;
      pb.y = pb.startY + (targetY - pb.startY) * ease - (reduced ? 0 : Math.sin(u * Math.PI) * 18);
      pb.flipX = targetX > pb.startX;
      if (!reduced && pb.dustT <= 0 && s.parts.length < particleCap) {
        pb.dustT = 0.08;
        s.parts.push({
          x: pb.x - (pb.flipX ? 12 : -12),
          y: pb.y + 16,
          vx: (pb.flipX ? -1 : 1) * rand(18, 42),
          vy: rand(-14, 10),
          life: 0.38,
          d: 2.2,
          r: rand(2.2, 4.2),
          c: pick(['#fff8e6', '#ffe49e', '#d6f0ff']),
        });
      }
      if (u >= 1) {
        pb.stage = 'chomp';
        pb.t = 0;
      }
    } else if (pb.stage === 'chomp') {
      pb.x = targetX;
      pb.y = targetY;
      pb.flipX = pb.side < 0;
      if (!pb.bitDone) {
        pb.bitDone = true;
        s.petBiteCount = (s.petBiteCount || 0) + 1;
        sfx.petBite(pb.pet);
        if (b && !b.dead) {
          b.biteWiggleT = 1.65;
          b.biteJoltY = reduced ? -14 : -30;
          b.biteSide = pb.side;
          b.hitFlash = 0.24;
          b.telegraph = 0;
          b.nextPat = null;
          b.shot = Math.max(b.shot, 1.55);
          if (!reduced) {
            b.squashX = 0.78;
            b.squashY = 1.28;
            s.shake = Math.max(s.shake, 0.22);
          }
          const nipDmg = Math.min(Math.max(4, Math.round(b.max * 0.08)), Math.max(1, b.hp - 1));
          b.hp -= nipDmg;
          // Clear nearby coal right around the startled boss into bright golden sparkles
          for (const c of s.coal) {
            if (!c.gone && Math.hypot(c.x - b.x, c.y - b.y) < 115) {
              c.gone = true;
              burst(c.x, c.y, 4, ['#ffe89c', '#ffffff'], 95);
            }
          }
          s.shockwaves.push({ x: pb.x, y: pb.y, r: 8, max: 66, life: 0.9, color: '#ffe47a' });
          burst(pb.x, pb.y, reduced ? 8 : 24, ['#ffe47a', '#ff92a8', '#ffffff', '#9be8ff'], 190);
          award(PET_BITE_BONUS, b.x, b.y + 38, '#ffe19c');
          pop(b.x, b.y - b.h * 0.44, tr('adv_game_bite_boss_ouch'), '#ff9e80', 22);
          pop(
            W * 0.5,
            b.y + b.h * 0.58,
            tr(pb.pet === 'pup' ? 'adv_game_bite_pup' : 'adv_game_bite_hamster', { p: PET_BITE_BONUS }),
            '#ffe89c',
            15,
          );
          // Small festive bonus drops for the player to catch
          drop(clamp(b.x - 26, 40, W - 40), b.y + 24, 'coin', { vx: -28 });
          drop(clamp(b.x + 26, 40, W - 40), b.y + 24, 'zstar', { vx: 28 });
        }
      }
      if (pb.t >= (reduced ? 0.55 : 0.48)) {
        pb.stage = 'gloat';
        pb.t = 0;
        pb.fleeFromX = pb.x + pb.side * 28;
        pb.fleeFromY = pb.y + 8;
      }
    } else if (pb.stage === 'gloat') {
      const dur = 0.58;
      const u = clamp(pb.t / dur, 0, 1);
      pb.x += (pb.fleeFromX - pb.x) * Math.min(1, dt * 10);
      pb.y = pb.fleeFromY - (reduced ? 0 : Math.sin(u * Math.PI) * 20);
      if (u >= 1) {
        pb.stage = 'flee';
        pb.t = 0;
        pb.fleeFromX = pb.x;
        pb.fleeFromY = pb.y;
      }
    } else if (pb.stage === 'flee') {
      const dur = reduced ? 0.45 : 0.85;
      const u = clamp(pb.t / dur, 0, 1);
      const exitX = pb.side < 0 ? -56 : W + 56;
      pb.x = pb.fleeFromX + (exitX - pb.fleeFromX) * (u * u);
      pb.y = pb.fleeFromY + Math.sin(u * Math.PI) * 14;
      pb.flipX = exitX > pb.fleeFromX;
      if (!reduced && pb.dustT <= 0 && s.parts.length < particleCap) {
        pb.dustT = 0.07;
        s.parts.push({
          x: pb.x,
          y: pb.y + 18,
          vx: (pb.flipX ? -1 : 1) * rand(28, 58),
          vy: rand(-18, 8),
          life: 0.35,
          d: 2.4,
          r: rand(2.5, 4.6),
          c: pick(['#ffffff', '#ffe49e']),
        });
      }
      if (u >= 1) s.petBite = null;
    }
  };

  const step = (dt) => {
    for (const f of flakes) {
      f.y += (20 + f.z * 60) * dt;
      f.x += (Math.sin(f.p + f.y * 0.02) * 10 + (s?.wind || 0) * 2.8) * f.z * dt;
      if (f.y > H) f.y = -4;
      f.x = (f.x + W) % W;
    }
    if (!s || s.over) return;
    s.born = [];
    // the snowman
    const kx = ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) || pad?.x || 0;
    const ky = ((keys.down ? 1 : 0) - (keys.up ? 1 : 0)) || pad?.y || 0;
    s.tx = clamp(s.tx + kx * 340 * dt + s.wind * 0.35 * dt, 26, W - 26);
    s.ty = clamp(s.ty + ky * 300 * dt, H * 0.42, H - 46);
    const ox = s.x;
    s.x += (s.tx - s.x) * Math.min(1, dt * 16);
    s.y += (s.ty - s.y) * Math.min(1, dt * 16);
    s.vx += ((s.x - ox) / Math.max(dt, 0.001) - s.vx) * Math.min(1, dt * 10);
    s.sqx += (1 - s.sqx) * Math.min(1, dt * 15);
    s.sqy += (1 - s.sqy) * Math.min(1, dt * 15);

    encore?.update(s, dt);
    s.time += dt;
    s.banner -= dt;

    s.hurt = Math.max(0, s.hurt - dt);
    s.shake = Math.max(0, s.shake - dt);
    s.lanternBoost = Math.max(0, s.lanternBoost - dt * 12);
    s.comboT -= dt;
    if (s.comboT <= 0) s.combo = 0;
    for (const k of Object.keys(s.power)) {
      const prev = s.power[k];
      if (prev > 0) {
        s.power[k] = Math.max(0, prev - dt);
        if (s.power[k] === 0) sfx.powerFade();
      }
    }
    s.shown += (s.score - s.shown) * Math.min(1, dt * 9);

    // Day 24: festive Christmas Eve celebration fireworks during Wave 1!
    if (s.finaleFwTimer < 1e8 && s.mode === 'fight') {
      s.finaleFwTimer -= dt;
      if (s.finaleFwTimer <= 0) {
        spawnFirework();
        s.finaleFwTimer = rand(4.5, 7.5);
      }
    }

    // Day 16: dynamic storm wind gusts shift direction smoothly!
    if (s.wind && s.windT < 1e8) {
      s.windT -= dt;
      if (s.windT <= 0) {
        s.wind = -s.wind;
        s.windT = rand(6.5, 9.5);
        sfx.gust();
      }
    }

    // Snowman 12-pose animation timers, Ace-Pilot goggles click, sled carve SFX & frost trail
    s.heroThrowT = Math.max(0, (s.heroThrowT || 0) - dt);
    s.heroCheerT = Math.max(0, (s.heroCheerT || 0) - dt);
    s.heroCarveCd = Math.max(0, (s.heroCarveCd || 0) - dt);
    s.heroBlinkT = (s.heroBlinkT ?? 3.0) - dt;
    if (s.heroBlinkT <= -0.15) s.heroBlinkT = rand(2.6, 5.0);

    const aceNow = isAceMode();
    if (aceNow && !s.heroAceOn) {
      sfx.heroGoggles();
      if (!reduced) {
        burst(s.x, s.y - 10, 10, ['#9ce8ff', '#ffe484', '#ffffff'], 135);
      }
    }
    s.heroAceOn = aceNow;

    const bankDir = s.vx < -210 ? -1 : s.vx > 210 ? 1 : 0;
    if (bankDir !== 0 && bankDir !== s.heroCarveDir && s.heroCarveCd <= 0) {
      sfx.heroCarve();
      s.heroCarveCd = 0.58;
      s.heroCarveDir = bankDir;
    } else if (Math.abs(s.vx) < 75) {
      s.heroCarveDir = 0;
    }

    if (!reduced) {
      s.heroTrailT = (s.heroTrailT || 0) - dt;
      const fastMove = Math.abs(s.vx) > 130;
      if (s.heroTrailT <= 0 && s.parts.length < Math.min(240, particleCap)) {
        s.heroTrailT = aceNow ? 0.045 : fastMove ? 0.065 : 0.13;
        const runnerSide = s.shots % 2 === 0 ? -1 : 1;
        const spawnBoth = aceNow || fastMove;
        for (const rs of spawnBoth ? [-1, 1] : [runnerSide]) {
          s.parts.push({
            x: s.x + rs * 16 + rand(-2, 2),
            y: s.y + 30 + rand(-2, 2),
            vx: -s.vx * 0.14 + rand(-14, 14),
            vy: rand(aceNow ? 75 : 32, aceNow ? 135 : 68),
            life: aceNow ? 0.42 : 0.34,
            d: 2.3,
            r: rand(aceNow ? 1.8 : 1.2, aceNow ? 3.4 : 2.3),
            c: aceNow ? pick(['#8ae8ff', '#d6f7ff', '#ffe89a', '#ffffff']) : pick(['#d8f2ff', '#ffffff']),
          });
        }
      }
    }

    // Day 12 & 20: flying reindeer wingman(s) smoothly follow snowman AND fetch nearby items/coins!
    if (s.power.reindeer > 0) {
      const count = has('herd') ? 2 : 1;
      for (let i = 0; i < count; i += 1) {
        const rp = s.reinPos[i];
        const side = i === 0 ? 1 : -1;
        let gx = clamp(s.x + side * 56, 26, W - 26);
        let gy = s.y + 6;
        let bestIt = null;
        let bestD = 125;
        for (const it of s.items) {
          if (it.gone) continue;
          const dd = Math.hypot(it.x - s.x, it.y - s.y);
          if (dd < bestD && (count === 1 || (side > 0 ? it.x >= s.x - 20 : it.x <= s.x + 20))) {
            bestD = dd;
            bestIt = it;
          }
        }
        if (bestIt) {
          gx = bestIt.x;
          gy = bestIt.y;
        }
        rp.x += (gx - rp.x) * Math.min(1, dt * 7.5);
        rp.y += (gy - rp.y) * Math.min(1, dt * 7.5);
        for (const it of s.items) {
          if (!it.gone && Math.hypot(it.x - rp.x, it.y - rp.y) < 32) {
            it.gone = true;
            take(it);
          }
        }
      }
    } else {
      s.reinPos[0] = { x: clamp(s.x + 56, 26, W - 26), y: s.y + 6 };
      s.reinPos[1] = { x: clamp(s.x - 56, 26, W - 26), y: s.y + 6 };
    }

    s.fire -= dt;
    if (s.fire <= 0 && s.mode === 'fight') {
      shoot();
      s.fire = s.power.punch > 0 ? 0.11 : 0.21;
    }
    for (const b of s.balls) {
      if (b.curve) b.vx += b.curve * dt;
      if (b.boomerang) {
        b.age += dt;
        b.vy += 510 * dt;
        if (b.age > 0.55 && b.vy > 0 && Math.hypot(b.x - s.x, b.y - s.y) < 38) {
          b.gone = true;
          sfx.caneCatch();
          s.power.canes = Math.min(11, (s.power.canes || 0) + 1.5);
          award(25, s.x, s.y - 36, '#ff9aa8');
          pop(s.x, s.y - 54, tr('adv_game_cane_catch'), '#ffe19c', 14);
          burst(s.x, s.y - 20, 10, ['#ff6b7a', '#ffffff', '#ffe19c'], 140);
          continue;
        }
      }
      b.x += (b.vx + s.wind * 0.72) * dt;
      b.y += b.vy * dt;
      // Day 23: Mega-Snowball crushes incoming enemy coal in its path!
      if (b.mega) {
        for (const c of s.coal) {
          if (!c.gone && Math.hypot(c.x - b.x, c.y - b.y) < b.r + c.r + 4) {
            c.gone = true;
            encore?.rack(s, b);
            burst(c.x, c.y, 6, ['#ffffff', '#cfe4ff'], 110);
          }
        }
        if (!reduced && s.parts.length < particleCap && Math.random() < 0.5) {
          s.parts.push({ x: b.x + rand(-14, 14), y: b.y + 12, vx: rand(-24, 24), vy: rand(20, 65), life: 0.48, d: 2.0, r: rand(2, 4), c: '#e8f4ff' });
        }
      }
      if (b.kind === 'comet' && !reduced && s.parts.length < particleCap && Math.random() < 0.45) {
        s.parts.push({ x: b.x + rand(-4, 4), y: b.y + 8, vx: rand(-18, 18), vy: rand(20, 60), life: 0.45, d: 2.2, r: rand(1.4, 2.8), c: pick(['#9be2ff', '#ffe19c', '#ffffff']) });
      }
      if (b.fondueBread) {
        b.age = (b.age || 0) + dt;
        if (!reduced && s.parts.length < particleCap && Math.random() < 0.55) {
          s.parts.push({ x: b.x + rand(-8, 8), y: b.y + 12, vx: rand(-22, 22), vy: rand(25, 78), life: 0.55, d: 1.9, r: rand(1.8, 3.6), c: pick(['#ffe885', '#ffd04a', '#fff5cc']) });
        }
      }
      // 🎺 Alphorn Sound-Wave: widens as it climbs & deflects up to 2 enemy coals per wave!
      if (b.alphornWave) {
        b.age = (b.age || 0) + dt;
        b.r = clamp(18 + b.age * 46, 18, 52);
        for (const c of s.coal) {
          if ((b.coalCleared || 0) >= 2) break;
          if (!c.gone && Math.hypot(c.x - b.x, c.y - b.y) < b.r + c.r + 4) {
            c.gone = true;
            b.coalCleared = (b.coalCleared || 0) + 1;
            burst(c.x, c.y, reduced ? 4 : 10, ['#ffe47a', '#ffbe3d', '#ffffff'], 140);
          }
        }
        if (!reduced && s.parts.length < particleCap && Math.random() < 0.55) {
          s.parts.push({ x: b.x + rand(-b.r * 0.7, b.r * 0.7), y: b.y + 6, vx: rand(-28, 28), vy: rand(18, 60), life: 0.45, d: 2.2, r: rand(1.6, 3.2), c: pick(['#ffe47a', '#ffbe3d', '#ffffff']) });
        }
      }
      if (b.racletteCheese) {
        b.age = (b.age || 0) + dt;
        if (!reduced && s.parts.length < particleCap && Math.random() < 0.5) {
          s.parts.push({ x: b.x + rand(-6, 6), y: b.y + 10, vx: rand(-20, 20), vy: rand(24, 72), life: 0.5, d: 2.0, r: rand(1.6, 3.4), c: pick(['#ffd662', '#ffae38', '#fff4c2']) });
        }
      }
      // 🐄 Cowbell Ricochet: bounces up to 4 times off left/right/top walls with luminous cowbell-ring shockwaves!
      if (b.cowbellShot && b.bounces > 0) {
        let bounced = false;
        if (b.x <= 18 && b.vx < 0) {
          b.x = 18;
          b.vx = -b.vx;
          bounced = true;
        } else if (b.x >= W - 18 && b.vx > 0) {
          b.x = W - 18;
          b.vx = -b.vx;
          bounced = true;
        }
        if (b.y <= 24 && b.vy < 0) {
          b.y = 24;
          b.vy = Math.abs(b.vy) * 0.85;
          if (Math.abs(b.vx) < 120) b.vx = (b.vx >= 0 ? 1 : -1) * 165;
          bounced = true;
        }
        if (bounced) {
          b.bounces -= 1;
          b.bounceCount = (b.bounceCount || 0) + 1;
          b.hit.clear();
          sfx.cowbellKlonk(b.bounceCount);
          s.bellRings.push({ x: b.x, y: b.y, r: 22, max: 96, life: 1.0 });
          s.shockwaves.push({ x: b.x, y: b.y, r: 12, max: 66, life: 0.85, color: '#ffe066' });
          burst(b.x, b.y, reduced ? 4 : 12, ['#ffe066', '#ffb830', '#7cffb2', '#ffffff'], 165);
          for (const o of s.enemies) {
            if (!o.dead && o.delay <= 0 && Math.hypot(o.x - b.x, o.y - b.y) < 64) hurtEnemy(o, 1);
          }
        }
      }
    }

    // Spotlight guaranteed item drops (Days 5, 10, 12, 14, 20)
    const checkSpot = (timerKey, itemKind, cond = true) => {
      if (s[timerKey] < 1e8 && s.mode === 'fight') {
        s[timerKey] -= dt;
        if (s[timerKey] <= 0) {
          s[timerKey] = 1e9;
          if (cond) drop(clamp(s.x + rand(-36, 36), 70, W - 70), -20, itemKind);
        }
      }
    };
    checkSpot('bubbleGiftT', 'bubble', s.shield === 0);
    checkSpot('freezeGiftT', 'snowflake', !(s.power.freeze > 0));
    checkSpot('reindeerGiftT', 'bell', christmasSpecial || !(s.power.reindeer > 0));
    checkSpot('caneGiftT', 'candycane', !(s.power.canes > 0));
    checkSpot('nutDropT', 'peanut-power', true);
    checkSpot('fondueDropT', 'fondue', true);
    checkSpot('gagDropT', s.gagDropKind, Boolean(s.gagDropKind));

    // Day 9: Cannon Stove Wave 1 mini-duel
    if (s.stoveVisitT < 1e8 && s.mode === 'fight' && !s.boss) {
      s.stoveVisitT -= dt;
      if (s.stoveVisitT <= 0) {
        s.stoveVisitT = 1e9;
        spawnStoveVisit();
      }
    }
    if (s.miniBoss) {
      const m = s.miniBoss;
      const md = dt * (s.power.freeze > 0 ? 0.25 : 1);
      m.flash -= dt;
      m.t += md;
      m.left -= md;
      if (m.left <= 0 && !m.leaving) {
        m.leaving = true;
        sfx.stoveWhistle();
        pop(m.x, m.y + 30, tr('adv_game_stove_bye'), '#ffae52', 15);
      }
      if (m.leaving) {
        m.y -= 170 * dt;
        if (m.y < -120) s.miniBoss = null;
      } else {
        m.y += (88 + Math.sin(m.t * 2) * 10 - m.y) * Math.min(1, md * 3);
        m.x = W / 2 + Math.sin(m.t * 1.1) * 115;
        if (!reduced && s.parts.length < particleCap && Math.random() < 0.28) {
          s.parts.push({ x: m.x + 12, y: m.y - 44, vx: rand(-14, 14), vy: rand(-48, -22), life: 0.7, d: 1.5, r: rand(2.5, 4.5), c: '#8b8d99' });
        }
        m.shot -= md;
        if (m.shot <= 0 && m.y > 55) {
          const a = Math.atan2(s.y - m.y, s.x - m.x);
          s.coal.push({ x: m.x, y: m.y + 30, vx: Math.cos(a) * 155, vy: Math.sin(a) * 155, r: 10, a: 0, hot: true, fire: true });
          m.shot = 2.0;
        }
      }
    }

    // Day 19: Kohle-Lindwurm Wave 1 serpentine slither visit!
    if (s.wormVisitT < 1e8 && s.mode === 'fight' && !s.boss) {
      s.wormVisitT -= dt;
      if (s.wormVisitT <= 0) {
        s.wormVisitT = 1e9;
        spawnWormVisit();
      }
    }
    if (s.miniWorm) {
      const w = s.miniWorm;
      const wd = dt * (s.power.freeze > 0 ? 0.25 : 1);
      w.flash -= dt;
      w.t += wd;
      w.left -= wd;
      if (w.left <= 0 && !w.leaving) w.leaving = true;
      if (w.leaving) {
        w.y -= 180 * dt;
        if (w.y < -150) s.miniWorm = null;
      } else {
        w.x = W / 2 + Math.sin(w.t * 1.15) * 145;
        w.y = 116 + Math.sin(w.t * 2.3) * 38;
      }
      w.trail.unshift([w.x, w.y]);
      w.trail.length = Math.min(w.trail.length, 64);
    }

    // Day 18: Golden Wishing Shooting Star streaking across the sky!
    if (s.wishTimer < 1e8 && s.mode === 'fight' && !s.boss && !s.wishStar) {
      s.wishTimer -= dt;
      if (s.wishTimer <= 0) {
        spawnWishStar();
        s.wishTimer = isNewToday('lucky') ? rand(15, 21) : 1e9;
      }
    }
    if (s.wishStar) {
      const ws = s.wishStar;
      ws.t += dt;
      ws.x += ws.vx * dt;
      ws.y += ws.vy * dt;
      if (!reduced && s.parts.length < particleCap && Math.random() < 0.6) {
        s.parts.push({ x: ws.x - ws.dir * 16, y: ws.y, vx: -ws.dir * 30, vy: rand(-12, 24), life: 0.65, d: 1.7, r: rand(1.5, 3.2), c: pick(['#ffe19c', '#fff4cc', '#ffae52']) });
      }
      if (!ws.droppedFree && isNewToday('lucky') && Math.abs(ws.x - W / 2) < 18) {
        ws.droppedFree = true;
        drop(ws.x, ws.y + 12, 'star');
      }
      if ((ws.dir > 0 && ws.x > W + 70) || (ws.dir < 0 && ws.x < -70)) s.wishStar = null;
    }

    // Day 21: Glowing Golden Solstice Fireflies in the Longest Night!
    if (s.dark && s.fireflyTimer < 1e8) {
      s.fireflyTimer -= dt;
      if (s.fireflyTimer <= 0) {
        spawnFirefly();
        s.fireflyTimer = rand(3.0, 4.8);
      }
    }
    for (const ff of s.fireflies) {
      ff.t += dt;
      ff.x = clamp(ff.x + (ff.vx + Math.sin(ff.t * 3) * 26) * dt, 24, W - 24);
      ff.y += ff.vy * dt;
      if (!ff.taken && Math.hypot(ff.x - s.x, ff.y - s.y) < 44) {
        ff.taken = true;
        if (!reduced) {
          s.sqx = 1.11;
          s.sqy = 0.91;
        }
        sfx.firefly();
        s.lanternBoost = Math.min(120, s.lanternBoost + 75);
        award(35, ff.x, ff.y, '#ffe89c');
        pop(ff.x, ff.y - 20, tr('adv_game_lantern_light'), '#ffe89c', 14);
        burst(ff.x, ff.y, 16, ['#ffe89c', '#ffffff', '#ffae52'], 160);
      }
    }
    s.fireflies = s.fireflies.filter((ff) => !ff.taken && ff.y < H + 30);

    // Day 6: Swiss Samichlaus, Eseli & Schmutzli walking across the snowy roofs!
    if (s.samiTimer < 1e8 && s.mode === 'fight' && !s.boss && !s.visitor) {
      s.samiTimer -= dt;
      if (s.samiTimer <= 0) {
        spawnSamichlaus();
        s.samiTimer = isNewToday('samichlaus') ? rand(18, 24) : 1e9;
      }
    }
    // Day 24 (Christmas Eve): the Swiss Christkind gliding with a soft trail of golden stars!
    if (s.christkindTimer < 1e8 && s.mode === 'fight' && !s.boss && !s.visitor) {
      s.christkindTimer -= dt;
      if (s.christkindTimer <= 0) {
        spawnChristkind();
        s.christkindTimer = rand(18, 24);
      }
    }
    if (s.visitor) {
      const v = s.visitor;
      v.t += dt;
      v.x += v.vx * dt;
      if (v.kind === 'christkind') {
        v.y = 88 + Math.sin(v.t * 2.2) * 14;
        v.trail.unshift({ x: v.x - v.dir * 20, y: v.y + rand(-10, 10), life: 1, r: rand(2.2, 4.6) });
        if (v.trail.length > 26) v.trail.length = 26;
        for (const st of v.trail) st.life -= dt * 1.1;
        if (!reduced && s.parts.length < particleCap && Math.random() < 0.55) {
          s.parts.push({ x: v.x - v.dir * 18, y: v.y + rand(-8, 12), vx: -v.dir * rand(12, 34), vy: rand(6, 28), life: 0.75, d: 1.4, r: rand(1.4, 3.0), c: pick(['#fff7d4', '#ffe19c', '#ffffff']) });
        }
        v.dropT -= dt;
        if (v.dropT <= 0 && v.x > 46 && v.x < W - 46 && v.drops < 4) {
          const giftKind = v.drops === 1 ? 'star' : v.drops === 3 ? 'zstar' : 'gift';
          drop(v.x, v.y + 18, giftKind, { vx: rand(-28, 28) });
          v.drops += 1;
          v.dropT = 1.05;
        }
        if ((v.dir > 0 && v.x > W + 76) || (v.dir < 0 && v.x < -76)) s.visitor = null;
      } else {
        v.y = H - 144;
        v.dropT -= dt;
        if (v.dropT <= 0 && v.x > 44 && v.x < W - 44 && v.drops < 5) {
          const isMandarin = v.drops === 2 || v.drops === 4;
          const throwX = clamp(v.x - (v.drops % 2 ? v.dir * 102 : 0), 36, W - 36);
          drop(throwX, v.y - 26, isMandarin ? 'mandarin' : 'peanut', {
            vx: rand(-55, 55),
            vy: rand(-345, -285),
            arc: true,
            pickDelay: 0.42,
            fromSami: true,
          });
          v.drops += 1;
          v.dropT = 0.95;
        }
        const tailX = v.x - v.dir * 124;
        if ((v.dir > 0 && tailX > W + 52) || (v.dir < 0 && tailX < -52)) s.visitor = null;
      }
    }

    // Day 7: Flug-Kobold V-Squadron
    if (s.squadTimer < 1e8 && s.mode === 'fight' && !s.boss) {
      s.squadTimer -= dt;
      if (s.squadTimer <= 0) {
        spawnSquadron();
        s.squadTimer = isNewToday('flyers') ? rand(14, 19) : 1e9;
      }
    }

    // Day 8: Fly-through glowing Light-Wreath Rings
    if (s.ringTimer < 1e8 && s.mode === 'fight' && !s.boss) {
      s.ringTimer -= dt;
      if (s.ringTimer <= 0) {
        spawnLightRing();
        s.ringTimer = isNewToday('lake') ? rand(7.5, 10.5) : rand(10, 14);
      }
    }
    for (const rg of s.rings) {
      rg.t += dt;
      rg.y += rg.vy * dt;
      rg.x += Math.sin(rg.t * 1.8) * 18 * dt;
      if (!rg.taken && Math.hypot(rg.x - s.x, rg.y - s.y) < 46) {
        rg.taken = true;
        if (!reduced) {
          s.sqx = 1.14;
          s.sqy = 0.88;
        }
        sfx.ring();
        s.power.wreath = 8;
        award(30, rg.x, rg.y, '#7cffb2');
        pop(rg.x, rg.y - 26, tr('adv_game_ring_bonus'), '#ffe19c', 15);
        s.shockwaves.push({ x: rg.x, y: rg.y, r: 28, max: 115, life: 1, color: '#ffe19c' });
        burst(rg.x, rg.y, 24, ['#7cffb2', '#ffe19c', '#ffffff'], 220);
        for (let i = 0; i < 6; i += 1) {
          const a = -Math.PI * 0.15 - (i / 5) * Math.PI * 0.7;
          s.balls.push({ x: s.x, y: s.y - 16, vx: Math.cos(a) * 320, vy: Math.sin(a) * 440, dmg: 2, kind: 'snowball', r: 9, pierce: 1, hit: new Set() });
        }
      }
    }
    s.rings = s.rings.filter((rg) => !rg.taken && rg.y < H + 50);

    // Day 15: Parachute presents
    if (s.chuteTimer < 1e8 && s.mode === 'fight' && !s.boss) {
      s.chuteTimer -= dt;
      if (s.chuteTimer <= 0) {
        drop(rand(52, W - 52), -28, 'gift-chute');
        s.chuteTimer = isNewToday('shower') ? rand(3.2, 4.8) : rand(8, 12);
      }
    }

    moveEnemies(dt);
    moveBoss(dt);
    updatePetBite(dt);

    // 5) Epic Multi-Pop Boss Defeat Finale (~1.35s): dizzy spin + 6 staggered popcorn pops + final boom!
    if (s.bossDying) {
      const bd = s.bossDying;
      bd.t += dt;
      if (bd.popsDone < 6 && bd.t >= bd.nextPop) {
        const px = bd.x + rand(-bd.h * 0.36, bd.h * 0.36);
        const py = bd.y + rand(-bd.h * 0.32, bd.h * 0.32);
        sfx.bossPop(bd.popsDone);
        if (!reduced) s.shake = Math.max(s.shake, 0.16);
        const pal = pick([
          ['#ffe47a', '#ff7a4a', '#ffffff'],
          ['#7cffb2', '#9be2ff', '#ffe47a'],
          ['#ffd27a', '#ff6b7a', '#ffffff'],
        ]);
        s.shockwaves.push({ x: px, y: py, r: 8, max: 54, life: 0.9, color: pal[0] });
        burst(px, py, reduced ? 6 : 22, pal, 210);
        bd.popsDone += 1;
        bd.nextPop += 0.175;
      }
      if (!bd.boomed && bd.t >= 1.12) {
        bd.boomed = true;
        encore?.unmask(s, bd);
        sfx.boom();
        sfx.bossWin();
        triggerCheer(1.25, true);
        if (!reduced) s.shake = 0.65;
        s.shockwaves.push({ x: bd.x, y: bd.y, r: 22, max: 210, life: 1.0, color: '#ffe47a' });
        s.shockwaves.push({ x: bd.x, y: bd.y, r: 12, max: 145, life: 1.0, color: '#ffffff' });
        burst(bd.x, bd.y, 90, ['#ffd27a', '#ff6a1f', '#ffffff', '#7cffb2'], 340);
        pop(bd.x, bd.y - 12, tr('adv_game_boss_down'), '#ffe47a', 20);
        drop(bd.x - 45, bd.y);
        drop(bd.x + 45, bd.y);
        for (const cvx of [-55, 0, 55]) drop(bd.x + cvx * 0.3, bd.y + 8, 'coin', { vx: cvx });
        if (s.lives < 5) drop(bd.x, bd.y - 20, 'gingerheart');
      }
      if (bd.t >= bd.duration) s.bossDying = null;
    }

    // hits
    for (const b of s.balls) {
      if (b.gone || b.y > H + 30) continue;
      encore?.ball(s, b);
      for (const e of s.enemies) {
        if (e.dead || e.delay > 0 || b.hit.has(e) || Math.hypot(b.x - e.x, b.y - e.y) > e.h * 0.44 + b.r * 0.85) continue;
        b.hit.add(e);
        encore?.enemyHit(s, e, b);
        if (b.fondueBread) {
          e.cheesed = Math.max(e.cheesed || 0, 5.5);
          sfx.cheeseStick();
          burst(e.x, e.y, reduced ? 4 : 10, ['#ffe885', '#ffd04a', '#fff6cc'], 140);
        }
        if (b.alphornWave) {
          const pushDir = e.x >= b.x ? 1 : -1;
          e.knockVx = pushDir * 185;
          e.knockT = 0.28;
          e.y = Math.max(36, e.y - 16);
          burst(e.x, e.y, reduced ? 4 : 12, ['#ffe47a', '#ffbe3d', '#ffffff'], 180);
        }
        if (b.racletteCheese) {
          e.gluedTimer = Math.max(e.gluedTimer || 0, 2.6);
          sfx.cheeseStick();
          burst(e.x, e.y, reduced ? 4 : 11, ['#ffd662', '#ffae38', '#fff4c2'], 145);
        }
        if (b.cowbellShot) {
          sfx.cowbellKlonk(b.bounceCount || 0);
          s.bellRings.push({ x: e.x, y: e.y, r: 22, max: 88, life: 0.95 });
          s.shockwaves.push({ x: e.x, y: e.y, r: 10, max: 58, life: 0.8, color: '#ffe066' });
          burst(e.x, e.y, reduced ? 4 : 12, ['#ffe066', '#ffb830', '#7cffb2', '#ffffff'], 165);
          for (const o of s.enemies) {
            if (o !== e && !o.dead && o.delay <= 0 && Math.hypot(o.x - e.x, o.y - e.y) < 64) hurtEnemy(o, 1);
          }
        }
        if (b.peanutShot) {
          if (!(e.sneezeT > 0)) {
            e.sneezeT = 3.0;
            e.sneezeAge = 0;
            e.snowDropT = 0.28;
            e.flash = 0.12;
            if (e.hp > 1) e.hp = Math.max(1, e.hp - 1);
            sfx.nosePlug();
            burst(e.x, e.y, reduced ? 4 : 10, ['#f4c27a', '#ffe19c', '#dff2ff'], 135);
            award(10, e.x, e.y - 18, '#ffe6a3', tr('adv_game_peanut_nose'), 13);
          } else {
            // Already has a peanut in its nose — playful tickle & extra snowflakes!
            spawnSneezeSnow(e.x, e.y + 8, 2);
            burst(b.x, b.y, 4, ['#f4c27a', '#ffffff'], 90);
          }
        } else if (b.raclettePotato) {
          const wasGlued = e.gluedTimer > 0;
          sfx.racletteBonk(wasGlued);
          burst(e.x, e.y, reduced ? 5 : 16, ['#fff1a8', '#ffd24d', '#ffae38', '#ffffff'], wasGlued ? 200 : 135);
          if (wasGlued) {
            award(e.pts * 2, e.x, e.y - 18, '#ffe078', '🥔 ×2!', 15);
            hurtEnemy(e, b.dmg * 2, false);
          } else {
            hurtEnemy(e, b.dmg, false);
          }
        } else {
          hurtEnemy(e, b.dmg, b.kind === 'pot-lid');
        }
        if (b.mega) {
          b.megaHits += 1;
          if (b.megaHits === 2) {
            award(35, b.x, b.y - 16, '#bfe6ff');
            pop(b.x, b.y - 34, tr('adv_game_avalanche'), '#bfe6ff', 15);
          }
        }
        if (b.pierce-- <= 0) {
          b.gone = true;
          burst(b.x, b.y, 3, b.kind === 'comet' ? ['#9be2ff', '#ffe19c'] : ['#ffffff', '#cfe4ff'], 80);
          break;
        }
      }
      // Lucy's Fondue Superpower: stuck cheese-glued coal can be shot down with snowballs!
      for (const c of s.coal) {
        if (c.gone || b.gone || b.hit.has(c)) continue;
        if (Math.hypot(b.x - c.x, b.y - c.y) > c.r + b.r + 11) continue;
        if (b.fondueBread) {
          b.hit.add(c);
          c.cheesed = Math.max(c.cheesed || 0, 5.5);
          sfx.cheeseStick();
          burst(c.x, c.y, reduced ? 4 : 8, ['#ffe885', '#ffd04a', '#fff6cc'], 120);
        } else if (c.cheesed > 0) {
          b.hit.add(c);
          c.gone = true;
          s.fonduePopChain = (s.fonduePopChain || 0) + 1;
          sfx.cheesePop(s.fonduePopChain);
          burst(c.x, c.y, reduced ? 6 : 16, ['#ffe885', '#ffd04a', '#ffffff', '#cfe4ff'], 175);
          s.shockwaves.push({ x: c.x, y: c.y, r: 7, max: 34, life: 0.8, color: '#ffe078' });
          award(15, c.x, c.y, '#ffe68a', tr('adv_game_fondue_pop'), 13);
          if (b.pierce-- <= 0) {
            b.gone = true;
            break;
          }
        }
      }
      // Day 18: shooting the Golden Wishing Star!
      const ws = s.wishStar;
      if (ws && !b.gone && Math.hypot(b.x - ws.x, b.y - ws.y) < 34 + b.r) {
        b.gone = true;
        sfx.wishStar();
        award(60, ws.x, ws.y, '#ffe19c');
        pop(ws.x, ws.y - 22, tr('adv_game_wish_free'), '#ffe19c', 16);
        burst(ws.x, ws.y, 30, ['#ffe19c', '#fff4cc', '#ffae52'], 230);
        drop(ws.x, ws.y, 'star');
        s.wishStar = null;
      }
      // Day 21: snowballs can also light up solstice fireflies!
      for (const ff of s.fireflies) {
        if (!ff.taken && !b.gone && Math.hypot(b.x - ff.x, b.y - ff.y) < 22 + b.r) {
          ff.taken = true;
          sfx.firefly();
          s.lanternBoost = Math.min(120, s.lanternBoost + 75);
          award(35, ff.x, ff.y, '#ffe89c');
          pop(ff.x, ff.y - 20, tr('adv_game_lantern_light'), '#ffe89c', 14);
          burst(ff.x, ff.y, 16, ['#ffe89c', '#ffffff', '#ffae52'], 160);
        }
      }
      const m = s.miniBoss;
      if (!b.gone && m && !m.leaving && !b.hit.has(m) && Math.hypot(b.x - m.x, b.y - m.y) < m.h * 0.42 + b.r) {
        b.hit.add(m);
        b.gone = true;
        hurtMiniBoss(b.dmg);
        burst(b.x, b.y, 4, ['#ffae52', '#ffe19c'], 100);
      }
      // Day 19: hit Kohle-Lindwurm head OR body segments during its Wave 1 visit!
      const mw = s.miniWorm;
      if (!b.gone && mw && !mw.leaving && !b.hit.has(mw)) {
        let hitPt = null;
        if (Math.hypot(b.x - mw.x, b.y - mw.y) < 40 + b.r) hitPt = [mw.x, mw.y];
        else {
          for (let i = 1; i <= 4; i += 1) {
            const pt = mw.trail[i * 11];
            if (pt && Math.hypot(b.x - pt[0], b.y - pt[1]) < 28 + b.r) {
              hitPt = pt;
              break;
            }
          }
        }
        if (hitPt) {
          b.hit.add(mw);
          b.gone = true;
          hurtMiniWorm(b.dmg, hitPt[0], hitPt[1]);
        }
      }
      const o = s.boss;
      if (!b.gone && o && !o.dead && !b.hit.has(o)) {
        let hitPt = null;
        let segIdx = 0;
        if (Math.hypot(b.x - o.x, b.y - o.y) < o.h * 0.4 + b.r) {
          hitPt = [b.x, b.y];
        } else if (o.kind === 'boss-worm') {
          for (let i = 1; i <= 6; i += 1) {
            const pt = o.trail[i * 13];
            const segR = (68 - i * 5) * 0.48;
            if (pt && Math.hypot(b.x - pt[0], b.y - pt[1]) < segR + b.r) {
              hitPt = [pt[0], pt[1]];
              segIdx = i;
              break;
            }
          }
        }
        if (hitPt) {
          b.hit.add(o);
          if (!b.alphornWave) b.gone = true;
          if (b.racletteCheese) {
            o.gluedTimer = Math.max(o.gluedTimer || 0, 1.8);
            sfx.cheeseStick();
          }
          if (b.cowbellShot) {
            sfx.cowbellKlonk(b.bounceCount || 0);
            s.bellRings.push({ x: hitPt[0], y: hitPt[1], r: 22, max: 90, life: 0.95 });
          }
          if (b.peanutShot && !(o.sneezeT > 0)) {
            o.sneezeT = 2.2;
            o.sneezeAge = 0;
            o.snowDropT = 0.32;
            sfx.nosePlug();
          }
          hurtBoss(b.dmg, hitPt[0], hitPt[1], segIdx);
        }
      }
      const g = s.gift;
      if (g && !b.gone && Math.hypot(b.x - g.x, b.y - g.y) < 26) {
        b.gone = true;
        award(60, g.x, g.y + 14, '#7cffb2');
        burst(g.x, g.y, 30, ['#7cffb2', '#ffe19c', '#ff6b7a'], 230);
        drop(g.x, g.y);
        s.gift = null;
        s.giftTimer = rand(9, 15);
        sfx.item();
      }
    }
    s.balls = s.balls.filter((b) => !b.gone && b.y > -45 && b.y < H + 40 && b.x > -55 && b.x < W + 55);

    if (s.power.wreath > 0) {
      for (let i = 0; i < 5; i += 1) {
        const a = s.time * 3.2 + (i / 5) * TAU;
        const x = s.x + Math.cos(a) * 58;
        const y = s.y + Math.sin(a) * 58;
        for (const c of s.coal) if (Math.hypot(c.x - x, c.y - y) < 20) c.gone = true;
        for (const e of s.enemies) if (!e.dead && !(e.lit > s.time) && Math.hypot(e.x - x, e.y - y) < e.h * 0.5 + 10) {
          e.lit = s.time + 0.3;
          hurtEnemy(e, 2);
        }
      }
    }

    const csBase = s.power.freeze > 0 ? 0.15 : 1;
    const coalSpawned = [];
    for (const c of s.coal) {
      if (c.gone) continue;
      if (c.cheesed > 0) c.cheesed = Math.max(0, c.cheesed - dt);
      else if (s.power.fondue > 0) c.cheesed = Math.min(4.5, s.power.fondue);
      const cs = csBase * (c.cheesed > 0 ? 0.04 : 1);
      c.age = (c.age || 0) + dt * cs;
      if (c.ay) c.vy += c.ay * dt * cs;
      if (c.kind === 'coal-spiral' && c.curveRate && c.age < 1.8) {
        const ang = c.curveRate * dt * cs;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nvx = c.vx * ca - c.vy * sa;
        const nvy = c.vx * sa + c.vy * ca;
        c.vx = nvx;
        c.vy = nvy;
      }
      if (c.kind === 'coal-ice') {
        c.baseX = (c.baseX ?? c.x) + (c.vx + s.wind * 0.35) * dt * cs;
        c.x = c.baseX + Math.sin(c.age * 4.2 + (c.phase || 0)) * (c.amp || 32);
        c.y += c.vy * dt * cs;
      } else {
        c.x += (c.vx + s.wind * 0.35) * dt * cs;
        c.y += c.vy * dt * cs;
      }
      c.a += dt * 4 * cs;

      if (c.kind === 'coal-bounce' && c.bounces > 0) {
        if (c.x <= 16 && c.vx < 0) {
          c.x = 16;
          c.vx = -c.vx;
          c.bounces -= 1;
          sfx.coalBounce();
          burst(c.x, c.y, reduced ? 4 : 10, ['#ffd27a', '#ff9a3c', '#ffffff'], 150);
          s.shockwaves.push({ x: c.x, y: c.y, r: 5, max: 28, life: 0.7, color: '#ffd27a' });
        } else if (c.x >= W - 16 && c.vx > 0) {
          c.x = W - 16;
          c.vx = -c.vx;
          c.bounces -= 1;
          sfx.coalBounce();
          burst(c.x, c.y, reduced ? 4 : 10, ['#ffd27a', '#ff9a3c', '#ffffff'], 150);
          s.shockwaves.push({ x: c.x, y: c.y, r: 5, max: 28, life: 0.7, color: '#ffd27a' });
        }
      }

      if (c.kind === 'coal-split' && c.splitAt > 0 && c.age >= c.splitAt && !(c.cheesed > 0)) {
        if (c.y > 40 && c.y < H - 145) {
          c.gone = true;
          sfx.coalSplit();
          burst(c.x, c.y, reduced ? 5 : 14, ['#ff9a3c', '#ffe19c', '#ffffff'], 160);
          s.shockwaves.push({ x: c.x, y: c.y, r: 6, max: 32, life: 0.75, color: '#ffae52' });
          const svy = Math.max(125, c.vy * 0.92);
          for (const dvx of [-66, 0, 66]) {
            coalSpawned.push({
              x: c.x,
              y: c.y,
              baseX: c.x,
              vx: c.vx * 0.45 + dvx,
              vy: svy,
              r: 7,
              a: rand(0, 6),
              age: 0,
              kind: 'coal',
              hot: true,
            });
          }
          continue;
        }
        c.splitAt = 0;
      }

      const hitDist = s.shield > 0 ? c.r + 36 : c.r + 14;
      const distance = Math.hypot(c.x - s.x, c.y - s.y);
      if (!c.gone && distance < hitDist) {
        c.gone = true;
        if (s.shield > 0) deflectCoal(c);
        else hurtPlayer();
      }
    }
    if (coalSpawned.length) s.coal.push(...coalSpawned);
    s.coal = s.coal.filter((c) => !c.gone && c.y < H + 26 && c.y > -90 && c.x > -36 && c.x < W + 36);

    for (const it of s.items) {
      if (it.gone) continue;
      it.t += dt;
      if (it.pickDelay > 0) it.pickDelay -= dt;
      if (it.kind === 'gift-chute') {
        it.x = clamp(it.x + Math.sin(it.t * 2.4) * 28 * dt, 26, W - 26);
        it.y += 74 * dt;
      } else if (it.arc) {
        it.x = clamp(it.x + (it.vx || 0) * dt, 22, W - 22);
        it.vx = (it.vx || 0) * Math.max(0, 1 - dt * 0.9);
        it.vy = Math.min(96, (it.vy ?? 0) + 255 * dt);
        it.y += it.vy * dt;
      } else {
        it.x = clamp(it.x + (it.vx || 0) * dt, 22, W - 22);
        it.vx = (it.vx || 0) * Math.max(0, 1 - dt * 1.8);
        it.y += (it.kind === 'gift' ? 190 : it.kind === 'coin' ? 118 : it.kind === 'peanut' ? 105 : 88) * dt;
      }
      const near = Math.hypot(it.x - s.x, it.y - s.y);
      if (!(it.pickDelay > 0) && near < 82) {
        it.x += (s.x - it.x) * dt * 6.5;
        it.y += (s.y - it.y) * dt * 6.5;
      }
      if (!(it.pickDelay > 0) && near < 38) {
        it.gone = true;
        take(it);
      }
    }
    s.items = s.items.filter((it) => !it.gone && it.y < H + 35);

    s.giftTimer -= dt;
    if (!s.gift && s.giftTimer <= 0 && s.mode === 'fight') {
      const d = pick([-1, 1]);
      s.gift = { x: d > 0 ? -30 : W + 30, y: rand(48, 96), v: d * 92 };
    }
    if (s.gift) {
      s.gift.x += s.gift.v * dt;
      if (s.gift.x < -40 || s.gift.x > W + 40) {
        s.gift = null;
        s.giftTimer = rand(6, 11);
      }
    }
    s.goldTimer -= dt;
    if (s.goldTimer <= 0 && s.mode === 'fight' && !s.boss) {
      spawnGoldHeist();
      s.goldTimer = isNewToday('gold') ? rand(14, 19) : rand(18, 28);
    }
    if (s.mode === 'shower') {
      s.showerLeft -= dt;
      s.showerDrop -= dt;
      if (s.showerDrop <= 0 && s.showerLeft > 2.0) {
        drop(rand(36, W - 36), -28, 'gift-chute');
        s.showerDrop = 0.42;
      }
    }

    for (const p of s.parts) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt * p.d;
    }
    s.parts = s.parts.filter((p) => p.life > 0);
    for (const p of s.pops) {
      p.y -= 34 * dt;
      p.life -= dt * 1.1;
    }
    s.pops = s.pops.filter((p) => p.life > 0);
    for (const tm of s.tumbles) {
      tm.x += tm.vx * dt;
      tm.y += tm.vy * dt;
      tm.vy += 360 * dt;
      tm.rot += tm.vr * dt;
      tm.life -= dt;
    }
    s.tumbles = s.tumbles.filter((tm) => tm.life > 0 && tm.y < H + 60);
    for (const sw of s.shockwaves) {
      sw.r += (sw.max - sw.r) * Math.min(1, dt * 8);
      sw.life -= dt * 2.4;
    }
    s.shockwaves = s.shockwaves.filter((sw) => sw.life > 0);
    for (const br of s.bellRings) {
      br.r += (br.max - br.r) * Math.min(1, dt * 8.5);
      br.life -= dt * 2.5;
    }
    s.bellRings = s.bellRings.filter((br) => br.life > 0);
    for (const pf of s.puffs) {
      pf.r += (pf.max - pf.r) * Math.min(1, dt * 13);
      pf.y -= 26 * dt;
      pf.life -= dt * 4.5;
    }
    s.puffs = s.puffs.filter((pf) => pf.life > 0);
    for (const sf of s.sneezeFlakes) {
      sf.t += dt;
      sf.x += (sf.vx + Math.sin(sf.t * 3.2 + sf.p) * 28 + s.wind * 0.45) * dt;
      sf.y += sf.vy * dt;
      sf.rot += sf.vr * dt;
    }
    s.sneezeFlakes = s.sneezeFlakes.filter((sf) => sf.y < H + 30 && sf.x > -30 && sf.x < W + 30);
    s.enemies = s.enemies.filter((e) => !e.dead).concat(s.born);

    if (s.lives <= 0) {
      s.over = true;
      sfx.gameOver();
      draw();
      stop(true);
      encore?.camera.capture(s, 0, true);
      onOver?.({ score: Math.round(s.score), wave: s.wave, won: false });
      return;
    }
    const left = s.enemies.some((e) => e.kind !== 'gob-gold' && e.mode !== 'squad');
    const done = s.mode === 'shower' ? s.showerLeft <= 0 : s.boss ? (s.boss.dead && !s.bossDying) : !left;
    if (duel && done) {
      // Stop the clock at the decisive hit, then let the king make his exit.
      if (s.time - s.clearTime >= 4.45) {
        s.over = true;
        draw();
        stop(true);
        onOver?.({ score: Math.round(s.score), wave: s.wave, won: true, ms: Math.round(s.clearTime * 1000) });
      }
      return;
    }
    if (done) {
      s.pause = (s.pause ?? 0.9) - dt;
      if (s.pause <= 0) {
        s.pause = 0.9;
        const bonus = 30 * s.wave;
        s.score = Math.min(SCORE_MAX, s.score + bonus);
        pop(W / 2, H / 2 + 46, `+${bonus}`, '#7cffb2', 18);
        if (has('finale')) for (let i = 0; i < 3; i += 1) spawnFirework(rand(60, W - 60), rand(80, 260));
        startWave(s.wave + 1);
        encore?.wave(s);
        onWave?.(s.wave);
      }
    }
  };

  // ---------- drawing ----------
  const text = (t, x, y, size, color, align = 'center', weight = 800, maxWidth = 0) => {
    ctx.font = `${weight} ${size}px system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.22;
    ctx.strokeStyle = 'rgba(6, 10, 26, 0.55)';
    if (maxWidth > 0) {
      ctx.strokeText(t, x, y, maxWidth);
      ctx.fillStyle = color;
      ctx.fillText(t, x, y, maxWidth);
    } else {
      ctx.strokeText(t, x, y);
      ctx.fillStyle = color;
      ctx.fillText(t, x, y);
    }
  };

  const drawAurora = (now) => {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const phase = reduced ? 0.5 : now * 0.45;
    for (let r = 0; r < 3; r += 1) {
      const yBase = 88 + r * 42;
      ctx.fillStyle = auroraGrads[r];
      ctx.beginPath();
      ctx.moveTo(-20, yBase + 60);
      for (let x = -20; x <= W + 20; x += 28) {
        const waveY = yBase + Math.sin(x * 0.014 + phase + r * 1.7) * 20 + Math.cos(x * 0.025 - phase * 0.7) * 9;
        ctx.lineTo(x, waveY);
      }
      ctx.lineTo(W + 20, yBase + 72);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  const drawWindStreaks = (now) => {
    if (!s?.wind || reduced) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(215, 238, 255, 0.28)';
    ctx.lineWidth = 2;
    const dir = Math.sign(s.wind);
    for (let i = 0; i < 8; i += 1) {
      const raw = ((now * 260 * dir + i * 97) % (W + 140) + (W + 140)) % (W + 140) - 70;
      const y = 76 + i * 68;
      ctx.beginPath();
      ctx.moveTo(raw, y);
      ctx.lineTo(raw + dir * 56, y + 10);
      ctx.stroke();
    }
    ctx.restore();
  };

  const drawBackdropDetails = (place, now, px) => {
    const dx = px * 3;
    const pulse = (speed, phase, lo = 0.22, hi = 0.52) => (reduced ? (lo + hi) * 0.5 : lo + (hi - lo) * (0.5 + 0.5 * Math.sin(now * speed + phase)));
    if (place === 'village') {
      // Cozy twinkling chalet windows & church tower clock glow
      for (const [wx, wy, r, ph] of [
        [56, 560, 18, 0.3], [110, 578, 16, 1.4], [186, 540, 22, 2.2],
        [262, 570, 18, 3.5], [352, 562, 18, 4.7],
      ]) {
        glow(wx + dx, wy, r, 'rgba(255,196,104,0.85)', pulse(1.5, ph, 0.14, 0.34));
      }
      // Gentle chimney smoke wisps drifting softly into the winter sky
      if (!reduced) {
        ctx.save();
        for (const [cx, cy, ph] of [[78, 492, 0], [322, 488, 2.6]]) {
          for (let k = 0; k < 4; k += 1) {
            const u = ((now * 0.28 + ph + k * 0.25) % 1);
            const sx = cx + dx + Math.sin(u * 5 + ph) * 8 + (s?.wind || 0) * u * 0.35;
            const sy = cy - u * 44;
            const sr = 3.5 + u * 8.5;
            ctx.globalAlpha = Math.sin(u * Math.PI) * 0.17;
            ctx.fillStyle = '#dce8f8';
            ctx.beginPath();
            ctx.arc(sx, sy, sr, 0, TAU);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    } else if (place === 'lake') {
      // Aurora reflection shimmer across the frozen Alpine lake surface
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < lakeBandSpecs.length; i += 1) {
        const [by, bh, , sp, ph] = lakeBandSpecs[i];
        const shift = reduced ? 0 : Math.sin(now * sp + ph) * 26;
        ctx.save();
        ctx.translate(shift, 0);
        ctx.fillStyle = lakeBandGrads[i];
        ctx.fillRect(-shift, by - bh / 2, W, bh);
        ctx.restore();
      }
      ctx.restore();
      // Warm pier lantern halo & reflection sparkle on ice + lakeside chalet glow
      glow(255 + dx, 574, 24, 'rgba(255,212,118,0.9)', pulse(1.7, 0.4, 0.25, 0.5));
      glow(255 + dx, 622, 20, 'rgba(255,205,110,0.75)', pulse(2.0, 1.2, 0.16, 0.34));
      glow(364 + dx, 576, 22, 'rgba(255,196,104,0.8)', pulse(1.4, 2.5, 0.14, 0.3));
    } else if (place === 'forest') {
      // Warm signpost lantern glow in the snowy pine clearing
      glow(166 + dx, 540, 28, 'rgba(255,205,105,0.9)', pulse(1.8, 0.2, 0.26, 0.52));
      // Subtle wind-sway snow-mist ribbons drifting across the pine canopy
      if (!reduced) {
        ctx.save();
        const dir = Math.sign(s?.wind || 1);
        const speed = s?.wind ? 52 : 18;
        ctx.strokeStyle = 'rgba(215, 236, 255, 0.16)';
        ctx.lineWidth = 2.4;
        for (let i = 0; i < 4; i += 1) {
          const raw = ((now * speed * dir + i * 118) % (W + 140) + (W + 140)) % (W + 140) - 70;
          const y = 474 + i * 26 + Math.sin(now * 1.4 + i) * 4;
          ctx.beginPath();
          ctx.moveTo(raw, y);
          ctx.quadraticCurveTo(raw + dir * 28, y - 5, raw + dir * 56, y + 3);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (place === 'finale') {
      // Radiant Christmas Eve tree star shimmer, twinkling fairy-light halos & warm chalets
      glow(199 + dx, 444, 34, 'rgba(255,232,140,0.95)', pulse(1.8, 0, 0.34, 0.65));
      for (const [fx, fy, col, ph] of [
        [186, 484, 'rgba(255,220,120,0.9)', 0.0], [214, 488, 'rgba(255,110,120,0.85)', 1.2],
        [175, 514, 'rgba(255,110,120,0.85)', 2.4], [202, 518, 'rgba(255,224,130,0.9)', 3.6],
        [226, 516, 'rgba(255,220,120,0.9)', 4.5], [164, 548, 'rgba(255,224,130,0.9)', 0.8],
        [198, 552, 'rgba(255,110,120,0.85)', 2.0], [234, 550, 'rgba(255,224,130,0.9)', 3.2],
      ]) {
        glow(fx + dx, fy, 14, col, pulse(2.2, ph, 0.14, 0.44));
      }
      for (const [wx, wy, ph] of [[52, 562, 0.5], [346, 562, 2.3]]) {
        glow(wx + dx, wy, 22, 'rgba(255,198,108,0.85)', pulse(1.4, ph, 0.16, 0.34));
      }
    }
  };

  const scenery = (now) => {
    const place = s ? s.place : placeForWave(1);
    ctx.fillStyle = getSkyGrad(place);
    ctx.fillRect(-20, -20, W + 40, H + 40);
    ctx.fillStyle = '#ffffff';
    for (const st of stars) {
      ctx.globalAlpha = reduced ? 0.55 : 0.35 + 0.35 * Math.sin(now * 1.4 + st.p);
      ctx.fillRect(st.x, st.y, st.r, st.r);
    }
    ctx.globalAlpha = 1;
    if (place === 'lake') drawAurora(now);
    const px = s ? (s.x - W / 2) * -0.07 : 0;
    glow(W * 0.8 + px * 0.4, 92, 85, place === 'lake' ? 'rgba(195,250,235,0.55)' : place === 'finale' ? 'rgba(255,228,155,0.72)' : 'rgba(255,240,205,0.55)', 0.7);
    ctx.fillStyle = place === 'lake' ? '#e8fff7' : '#fff3d6';
    ctx.beginPath();
    ctx.arc(W * 0.8 + px * 0.4, 92, 17, 0, TAU);
    ctx.fill();
    const backdrop = img[place] || img.village;
    if (backdrop?.complete && backdrop.naturalWidth) {
      const vh = 232;
      const vw = (vh * backdrop.naturalWidth) / backdrop.naturalHeight;
      ctx.drawImage(backdrop, (W - vw) / 2 + px * 3, H - vh + 14, vw, vh);
    }
    drawBackdropDetails(place, now, px);
  };
  const snow = (near) => {
    ctx.fillStyle = '#ffffff';
    for (const f of flakes) {
      if (f.z > 0.75 !== near) continue;
      ctx.globalAlpha = f.z * 0.75;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.z * 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  const ICONS = { punch: 'punch', wreath: 'wreath', freeze: 'snowflake', reindeer: 'bell', canes: 'candycane', lucky: 'star', fondue: 'fondue-pot', peanut: 'peanut-power', alphorn: 'alphorn-power', raclette: 'raclette-power', cowbell: 'cowbell-power' };
  const LONG = { punch: 8, wreath: 10, freeze: 5.5, reindeer: 14, canes: 11, lucky: 10, fondue: 6.5, peanut: 5, alphorn: 8, raclette: 8, cowbell: 8 };

  const draw = () => {
    const now = performance.now() / 1000;
    const sx = canvas.width / W;
    const sy = canvas.height / H;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (s?.shake > 0 && !reduced) ctx.translate(rand(-1, 1) * s.shake * 12, rand(-1, 1) * s.shake * 12);
    scenery(now);
    snow(false);
    if (!s) {
      const bob = reduced ? 0 : Math.sin(now * 2) * 6;
      put('gob', W * 0.25, 175 + bob, 56);
      const showIcon = DAY_ICON[day] || 'gob';
      if (day === 5) {
        glow(W * 0.72, 190, 42, 'rgba(130,220,255,0.65)', 0.75);
        put('bubble', W * 0.72, 190 - bob, 54);
        put('comet', W * 0.50, 265 + bob * 0.6, 40);
      } else if (day === 6) {
        // Authentic Swiss Samichlaus, Eseli & Schmutzli standing on the snowy village roofs!
        const ry = H - 146;
        glow(W * 0.16, ry + 2, 44, 'rgba(255,205,120,0.45)', 0.6);
        put('schmutzli', W * 0.13, ry + 4, 58);
        put('eseli', W * 0.28, ry + 10, 48);
        glow(W * 0.84, ry, 52, 'rgba(255,225,156,0.55)', 0.65);
        put('samichlaus', W * 0.84, ry, 70);
        put('peanut', W * 0.72, ry - 64 + bob * 0.6, 28, 0.25);
        put('mandarin', W * 0.24, ry - 58 - bob * 0.6, 30, -0.2);
      } else if (day === 7) {
        put('gob-fly', W * 0.74, 175 - bob, 52);
        put('gob-fly-dive', W * 0.52, 240 + bob, 52);
      } else if (day === 8) {
        glow(W * 0.70, 195, 54, 'rgba(124,255,178,0.55)', 0.7);
        put('wreath', W * 0.70, 195 - bob, 66);
      } else if (day === 9) {
        glow(W * 0.72, 185, 58, 'rgba(255,130,40,0.55)', 0.7);
        put('boss-stove', W * 0.72, 185 - bob, 90);
        put('fireball', W * 0.50, 255 + bob, 32);
      } else if (day === 10) {
        glow(W * 0.72, 190, 48, 'rgba(140,225,255,0.65)', 0.75);
        put('icecube', W * 0.72, 190 - bob, 60);
      } else if (day === 11) {
        glow(W * 0.72, 185, 50, 'rgba(255,220,110,0.65)', 0.75);
        put('gob-gold', W * 0.72, 185 - bob, 58);
        put('coin', W * 0.52, 248 + bob, 30);
      } else if (day === 12 || day === 20) {
        glow(W * 0.72, 185, 52, 'rgba(255,220,140,0.52)', 0.65);
        put('reindeer-fly', W * 0.72, 185 - bob, 72);
      } else if (day === 13) {
        put('gob-pot', W * 0.72, 195 - bob, 62);
        put('pot-lid', W * 0.54, 145 + bob, 36, -0.3);
      } else if (day === 15) {
        put('gift-chute', W * 0.72, 190 - bob, 74);
      } else if (day === 18) {
        glow(W * 0.70, 185, 56, 'rgba(255,225,130,0.65)', 0.75);
        put('wishstar', W * 0.70, 185 - bob, 62);
      } else if (day === 19) {
        put('worm-body', W * 0.60, 210 + bob, 44);
        put('boss-worm', W * 0.74, 180 - bob, 78);
      } else if (day === 21) {
        glow(W * 0.72, 190, 56, 'rgba(255,195,90,0.7)', 0.75);
        put('lantern', W * 0.72, 190 - bob, 62);
      } else if (day === 23) {
        glow(W * 0.72, 190, 56, 'rgba(170,225,255,0.6)', 0.7);
        put('megasnow', W * 0.72, 190 - bob, 68);
      } else if (day === 24) {
        // Christmas Eve: the Swiss Christkind gliding in white and gold above the lit village tree
        glow(W * 0.72, 182 - bob, 72, 'rgba(255,240,185,0.72)', 0.75);
        for (let i = 0; i < 6; i += 1) {
          const sx = W * 0.62 - i * 18;
          const sy = 190 + Math.sin(i * 1.1) * 14 - bob * 0.4;
          glow(sx, sy, 10 - i, 'rgba(255,245,200,0.85)', 0.75 - i * 0.1);
        }
        put('christkind', W * 0.72, 182 - bob, 80);
      } else if (showIcon) {
        put(showIcon, W * 0.72, 195 - bob, 60);
      }
      if (img['hero-anim']?.complete && img['hero-anim'].naturalWidth) {
        const titleCycle = [0, 1, 0, 2];
        const blinkPhase = !reduced && (now % 4.2) > 4.02;
        const tFrame = reduced ? 0 : blinkPhase ? 3 : titleCycle[Math.floor(now * 3.8) % titleCycle.length];
        putFrame('hero-anim', tFrame, 12, W / 2, H - 130 + (reduced ? 0 : Math.sin(now * 3.2) * 3), 132);
      } else {
        put('hero', W / 2, H - 130, 110);
      }
      return;
    }

    encore?.background();
    drawWindStreaks(now);

    for (const rg of s.rings) {
      const pulse = reduced ? 1 : 0.88 + 0.12 * Math.sin(rg.t * 4);
      glow(rg.x, rg.y, 56 * pulse, 'rgba(124,255,178,0.52)', 0.65);
      glow(rg.x, rg.y, 38 * pulse, 'rgba(255,225,156,0.75)', 0.7);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 165, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, 38 * pulse, 0, TAU);
      ctx.stroke();
      ctx.restore();
      put('wreath', rg.x, rg.y, 64, reduced ? 0 : Math.sin(rg.t * 1.8) * 0.12);
    }

    if (s.visitor && s.visitor.kind === 'christkind') {
      const v = s.visitor;
      // Soft shimmering trail of tiny golden stars behind the Christkind
      ctx.save();
      for (const st of v.trail) {
        if (st.life <= 0) continue;
        const a = clamp(st.life, 0, 1);
        glow(st.x, st.y, st.r * 3.4, 'rgba(255,242,190,0.85)', a * 0.65);
        ctx.fillStyle = `rgba(255, 250, 224, ${a})`;
        ctx.beginPath();
        ctx.moveTo(st.x, st.y - st.r);
        ctx.lineTo(st.x + st.r * 0.32, st.y - st.r * 0.32);
        ctx.lineTo(st.x + st.r, st.y);
        ctx.lineTo(st.x + st.r * 0.32, st.y + st.r * 0.32);
        ctx.lineTo(st.x, st.y + st.r);
        ctx.lineTo(st.x - st.r * 0.32, st.y + st.r * 0.32);
        ctx.lineTo(st.x - st.r, st.y);
        ctx.lineTo(st.x - st.r * 0.32, st.y - st.r * 0.32);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      glow(v.x, v.y, 68, 'rgba(255,240,185,0.72)', 0.72);
      put('christkind', v.x, v.y, 78, reduced ? 0 : Math.sin(v.t * 2.4) * 0.06, 0, v.dir < 0);
    } else if (s.visitor && s.visitor.kind === 'samichlaus') {
      const v = s.visitor;
      const flip = v.dir < 0;
      const stepBob = (ph) => (reduced ? 0 : -Math.abs(Math.sin(v.t * 4.4 + ph)) * 4.5);
      const stepTilt = (ph) => (reduced ? 0 : Math.sin(v.t * 4.4 + ph) * 0.045);
      const sx = v.x;
      const ex = v.x - v.dir * 54;
      const mx = v.x - v.dir * 108;
      const sy = v.y + stepBob(0);
      const ey = v.y + 8 + stepBob(1.1);
      const my = v.y + 3 + stepBob(2.2);
      // Subtle lead rope from Samichlaus to Eseli's halter
      ctx.save();
      ctx.strokeStyle = 'rgba(218, 188, 134, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx - v.dir * 14, sy + 2);
      ctx.quadraticCurveTo((sx + ex) * 0.5, sy + 14, ex + v.dir * 20, ey - 4);
      ctx.stroke();
      ctx.restore();
      // Warm lantern glow for Schmutzli & golden halo for Samichlaus
      glow(mx + v.dir * 20, my + 4, 42, 'rgba(255,195,95,0.62)', 0.65);
      put('schmutzli', mx, my, 64, stepTilt(2.2), 0, flip);
      put('eseli', ex, ey, 54, stepTilt(1.1) * 0.7, 0, flip);
      glow(sx, sy, 48, 'rgba(255,220,145,0.5)', 0.55);
      put('samichlaus', sx, sy, 74, stepTilt(0), 0, flip);
    }

    // Day 18: Golden Wishing Shooting Star!
    if (s.wishStar) {
      const ws = s.wishStar;
      glow(ws.x, ws.y, 54, 'rgba(255,225,120,0.78)', 0.75);
      put('wishstar', ws.x, ws.y, 56, 0, 0, ws.dir < 0);
    }

    if (s.miniBoss) {
      const m = s.miniBoss;
      glow(m.x, m.y, 68, 'rgba(255,120,30,0.55)', 0.65);
      put('boss-stove', m.x, m.y, m.h, reduced ? 0 : Math.sin(m.t * 3) * 0.06, m.flash);
      if (!m.leaving) {
        ctx.fillStyle = 'rgba(6,10,26,0.65)';
        ctx.fillRect(m.x - 32, m.y - 64, 64, 6);
        ctx.fillStyle = '#ff8a3a';
        ctx.fillRect(m.x - 31, m.y - 63, 62 * Math.max(0, m.hp / m.max), 4);
      }
    }

    // Day 19: Kohle-Lindwurm Wave 1 serpentine visit!
    if (s.miniWorm) {
      const mw = s.miniWorm;
      for (let i = 4; i >= 1; i -= 1) {
        const pt = mw.trail[i * 11];
        if (pt) put('worm-body', pt[0], pt[1], 54 - i * 5, 0, mw.flash);
      }
      glow(mw.x, mw.y, 50, 'rgba(90,255,140,0.45)', 0.6);
      put('boss-worm', mw.x, mw.y, mw.h, reduced ? 0 : Math.sin(mw.t * 3) * 0.08, mw.flash);
      if (!mw.leaving) {
        ctx.fillStyle = 'rgba(6,10,26,0.65)';
        ctx.fillRect(mw.x - 30, mw.y - 48, 60, 6);
        ctx.fillStyle = '#7cffb2';
        ctx.fillRect(mw.x - 29, mw.y - 47, 58 * Math.max(0, mw.hp / mw.max), 4);
      }
    }

    if (s.gift) {
      glow(s.gift.x, s.gift.y, 40, 'rgba(124,255,178,0.6)', 0.6);
      put('gift', s.gift.x, s.gift.y + (reduced ? 0 : Math.sin(now * 4) * 4), 44, reduced ? 0 : Math.sin(now * 3) * 0.15);
    }
    for (const it of s.items) {
      const aura = it.kind === 'bubble' ? 'rgba(130,220,255,0.72)'
        : it.kind === 'fondue' ? 'rgba(255,212,78,0.85)'
          : it.kind === 'alphorn-power' ? 'rgba(255,212,72,0.90)'
            : it.kind === 'raclette-power' ? 'rgba(255,164,54,0.90)'
              : it.kind === 'cowbell-power' ? 'rgba(255,222,96,0.90)'
                : it.kind === 'peanut-power' ? 'rgba(255,198,96,0.86)'
                  : it.kind === 'coin' ? 'rgba(255,220,90,0.72)'
                    : it.kind === 'gift-chute' ? 'rgba(255,150,170,0.52)'
                      : it.kind === 'peanut' ? 'rgba(255,205,120,0.65)'
                        : 'rgba(255,225,156,0.6)';
      const isSwissGag = it.kind === 'fondue' || it.kind === 'alphorn-power' || it.kind === 'raclette-power' || it.kind === 'cowbell-power';
      const sz = it.kind === 'gift-chute' ? 58 : isSwissGag ? 44 : it.kind === 'peanut-power' ? 42 : it.kind === 'coin' ? 28 : it.kind === 'peanut' ? 32 : 36;
      const rot = it.kind === 'cowbell-power'
        ? (reduced ? 0 : Math.sin(it.t * 6.5) * 0.36)
        : it.kind === 'gift-chute'
          ? (reduced ? 0 : Math.sin(it.t * 2.4) * 0.14)
          : (reduced ? 0 : Math.sin(it.t * 3) * 0.22);
      const haloPulse = reduced ? 0.6 : 0.52 + 0.22 * Math.sin(it.t * 5);
      glow(it.x, it.y, sz * (isSwissGag ? 0.92 : 0.78), aura, haloPulse);
      if (it.kind === 'alphorn-power' && !reduced) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 228, 122, 0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(it.x, it.y, 22 + Math.sin(it.t * 6) * 4, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      put(it.kind === 'fondue' ? 'fondue-pot' : it.kind, it.x, it.y, sz, rot);
    }
    const b = s.boss;
    if (b && !b.dead) {
      const tele = b.telegraph || 0;
      const teleProg = tele > 0 ? 1 - clamp(tele / 0.52, 0, 1) : 0;
      const recoilY = reduced ? 0 : -(b.hitRecoil || b.recoil || 0) * 6.5 - teleProg * 10;
      const enrageJitterX = b.enraged && !reduced ? Math.sin(now * 38) * 1.9 : 0;
      const teleJitterX = tele > 0 && !reduced ? Math.sin(now * 48) * 3.2 * teleProg : 0;
      const biteWig = b.biteWiggleT || 0;
      const biteAmp = clamp(biteWig / 1.1, 0, 1);
      const biteShakeX = biteWig > 0 && !reduced ? Math.sin(now * 46) * 7.5 * biteAmp : 0;
      const biteRot = biteWig > 0 && !reduced ? Math.sin(now * 34) * 0.24 * biteAmp : 0;
      const biteY = b.biteJoltY || 0;
      const bx = b.x + enrageJitterX + teleJitterX + biteShakeX;
      const by = b.y + recoilY + biteY;
      const breath = reduced ? 0 : Math.sin(b.t * 3.4);
      const teleSx = tele > 0 && !reduced ? 1 + teleProg * 0.08 : 1;
      const teleSy = tele > 0 && !reduced ? 1 - teleProg * 0.08 : 1;
      const biteSx = biteWig > 0 && !reduced ? 1 + Math.sin(now * 30) * 0.12 * biteAmp : 1;
      const biteSy = biteWig > 0 && !reduced ? 1 - Math.sin(now * 30) * 0.12 * biteAmp : 1;
      const bossSx = reduced ? 1 : (b.squashX ?? 1) * (1 + breath * 0.032) * teleSx * biteSx;
      const bossSy = reduced ? 1 : (b.squashY ?? 1) * (1 - breath * 0.032) * teleSy * biteSy;
      const bankRot = reduced ? 0 : clamp((b.vx || 0) / 720, -0.14, 0.14);
      const bossRot = reduced ? 0 : bankRot + Math.sin(b.t * 2) * 0.035 + biteRot;
      const auraCol = b.enraged ? 'rgba(255,86,44,0.82)' : (b.aura || 'rgba(255,175,90,0.58)');
      const auraPulse = reduced ? 0.6 : (b.enraged ? 0.68 + 0.22 * Math.sin(now * 10) : 0.48 + 0.14 * Math.sin(b.t * 3.2));
      glow(bx, by, b.h * (b.enraged ? 0.92 : b.phase >= 2 ? 0.80 : 0.68), auraCol, b.enraged ? Math.min(0.95, auraPulse) : b.phase >= 2 ? Math.min(0.88, auraPulse + 0.16) : auraPulse);

      // Blazing red-gold enrage rim pulse when < 40% HP
      if (b.enraged) {
        ctx.save();
        ctx.strokeStyle = reduced ? 'rgba(255,110,55,0.65)' : `rgba(255,120,55,${0.45 + 0.35 * Math.sin(now * 12)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(bx, by, b.h * (0.48 + (reduced ? 0 : Math.sin(now * 10) * 0.03)), 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      // Colored Attack Telegraph Wind-Up Warning Ring matching the incoming coal variant!
      if (tele > 0 && b.y > 60) {
        const u = clamp(tele / 0.52, 0, 1);
        const pat = b.nextPat;
        const warnCol = pat === 'ice'
          ? '#7ce8ff'
          : (pat === 'split' || pat === 'aimed' || pat === 'lob')
            ? '#ff9638'
            : pat === 'spiral'
              ? '#d88cff'
              : '#ffd95e';
        const cy = by + (b.kind === 'boss-worm' ? 18 : 34);
        glow(bx, cy, 38 + (1 - u) * 26, warnCol, (1 - u) * 0.55);
        ctx.save();
        ctx.globalAlpha = (1 - u) * (reduced ? 0.55 : 0.88);
        ctx.strokeStyle = warnCol;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(bx, cy, 14 + u * 38, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(bx, cy, 10 + (1 - u) * 44, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      // Phase-2 / Enrage brief shimmer ring
      if (b.phaseFlash > 0 || (b.enrageFlash || 0) > 0) {
        const pf = clamp(Math.max(b.phaseFlash || 0, b.enrageFlash || 0) / 1.25, 0, 1);
        glow(bx, by, b.h * (0.9 + (1 - pf) * 0.25), b.enraged ? 'rgba(255,140,85,0.9)' : 'rgba(255,240,185,0.85)', pf * 0.72);
      }

      const hitGlow = Math.max(b.flash || 0, b.hitFlash || 0);
      if (b.kind === 'boss-worm') {
        for (let i = 6; i >= 1; i -= 1) {
          const pt = b.trail[i * 13];
          if (!pt) continue;
          const sf = b.segFlash?.[i] || 0;
          if (sf > 0) {
            glow(pt[0], pt[1], 40, 'rgba(124,255,178,0.9)', Math.min(1, sf * 5.5));
          }
          put('worm-body', pt[0], pt[1], 68 - i * 5, 0, Math.max(hitGlow, sf));
        }
      }
      const bodySprite = img[b.kind] ? b.kind : 'boss-king';
      if (!encore?.boss(b, bx, by)) put(bodySprite, bx, by, b.h, bossRot, hitGlow, false, bossSx, bossSy);

      // Anchored Blender boss accessory with secondary spring lag & matching tilt
      if (b.chaseX == null && b.acc && img[b.acc]) {
        const anc = bossAccAnchor(b.kind, b.acc);
        const ox = anc.ox * b.h * bossSx;
        const oy = anc.oy * b.h * bossSy;
        const ca = Math.cos(bossRot);
        const sa = Math.sin(bossRot);
        const ax = bx + ox * ca - oy * sa + (b.accLagX || 0);
        const ay = by + ox * sa + oy * ca + (b.accLagY || 0);
        const accRot = bossRot + (b.accLagRot || 0) + (reduced ? 0 : Math.sin(b.t * 3.1 + 0.6) * 0.035);
        if (b.acc === 'boss-acc-lantern') {
          glow(ax + 6, ay + 4, 30, 'rgba(255,205,105,0.78)', reduced ? 0.6 : 0.55 + 0.18 * Math.sin(b.t * 5));
        } else if (b.acc === 'boss-acc-aurora' || b.acc === 'boss-acc-star') {
          glow(ax, ay, 34, auraCol, reduced ? 0.5 : 0.45 + 0.16 * Math.sin(b.t * 4));
        }
        put(b.acc, ax, ay, b.h * anc.hs, accRot, hitGlow * 0.7);
      }
      // Lucy's Fondue cheese splash clinging to a cheesed boss!
      if (b.cheesed > 0 && img['fondue-blob']) {
        glow(bx, by + 10, b.h * 0.65, 'rgba(255,212,78,0.68)', 0.55);
        ctx.save();
        ctx.globalAlpha = clamp(b.cheesed * 0.8, 0.35, 0.90);
        put('fondue-blob', bx, by + b.h * 0.08, b.h * 0.96, reduced ? -0.05 : Math.sin(now * 2.6) * 0.05);
        ctx.restore();
      }
      // Comic 4-frame Blender Cycles peanut-in-nose sneeze animation on a sneezy boss!
      if (b.sneezeT > 0 && img['peanut-nose-anim']) {
        const fr = noseAnimFrame(b.sneezeAge || 0);
        glow(bx, by + 6, b.h * 0.36, fr === 3 ? 'rgba(180,235,255,0.85)' : 'rgba(255,215,130,0.65)', 0.65);
        putFrame('peanut-nose-anim', fr, 4, bx, by + 6, b.h * 0.58, bossRot);
      }
      // Comic startled sparks / blush when Hamster or Pup nipped the boss's Füdli!
      if (biteWig > 0) {
        const rearX = bx + (b.biteSide || 1) * b.h * 0.32;
        const rearY = by + b.h * 0.22;
        glow(rearX, rearY, 34, 'rgba(255, 130, 152, 0.75)', clamp(biteAmp * 0.85, 0.2, 0.85));
        if (!reduced && biteWig > 0.75) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 232, 130, 0.92)';
          ctx.lineWidth = 2.4;
          for (let k = 0; k < 5; k += 1) {
            const a = (k / 5) * TAU + now * 4;
            ctx.beginPath();
            ctx.moveTo(rearX + Math.cos(a) * 10, rearY + Math.sin(a) * 10);
            ctx.lineTo(rearX + Math.cos(a) * 21, rearY + Math.sin(a) * 21);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }
    // Cheeky Stube Pet Cameo (Hamster & Pup biting the Coal King's Füdli!)
    if (s.petBite) {
      const pb = s.petBite;
      const isPup = pb.pet === 'pup';
      const sheet = isPup ? 'pet-pup' : 'pet-hamster';
      const cols = 4;
      const rows = 2;
      const petH = isPup ? 74 : 58;
      let frameIdx = 0;
      if (pb.stage === 'sneak' || pb.stage === 'flee') {
        const runSeq = isPup ? [0, 1, 2, 3] : [0, 1, 2, 7];
        frameIdx = runSeq[Math.floor(pb.t * 14) % runSeq.length];
      } else if (pb.stage === 'chomp') {
        const seq = isPup ? [4, 5, 4, 5] : [3, 4, 5, 4];
        frameIdx = seq[Math.floor(pb.t * 14) % seq.length];
      } else {
        frameIdx = isPup ? (pb.t < 0.28 ? 6 : 7) : 6;
      }
      const hopRot = reduced ? 0 : pb.stage === 'chomp' ? Math.sin(pb.t * 36) * 0.14 : Math.sin(pb.t * 14) * 0.06;
      glow(pb.x, pb.y, petH * 0.56, isPup ? 'rgba(255, 214, 136, 0.52)' : 'rgba(255, 198, 224, 0.55)', 0.62);
      putGridFrame(sheet, cols, rows, frameIdx, pb.x, pb.y, petH, hopRot, pb.flipX);
      if (pb.stage === 'chomp') {
        text('★', pb.x - pb.side * 18, pb.y - 10, 18, '#ffe87a');
      } else if (pb.stage === 'gloat') {
        text('♥', pb.x, pb.y - petH * 0.52, 16, '#ff8fb4');
      }
    }
    // Epic Multi-Pop Boss Defeat Finale: dizzy spinning/wobbling boss + orbiting cartoon stars!
    if (s.bossDying && !s.bossDying.boomed) {
      const bd = s.bossDying;
      const u = clamp(bd.t / 1.12, 0, 1);
      const dx = reduced ? 0 : Math.sin(bd.t * 36) * (4 + u * 6);
      const dy = reduced ? 0 : Math.cos(bd.t * 28) * (3 + u * 4);
      const dRot = reduced ? 0 : Math.sin(bd.t * 16) * 0.42 + bd.t * 2.8;
      const dSx = reduced ? 1 : 1 + Math.sin(bd.t * 22) * 0.14;
      const dSy = reduced ? 1 : 1 - Math.sin(bd.t * 22) * 0.14;
      const bodySprite = img[bd.kind] ? bd.kind : 'boss-king';
      glow(bd.x, bd.y, bd.h * (0.75 + u * 0.4), 'rgba(255,220,120,0.85)', 0.55 + u * 0.4);
      put(bodySprite, bd.x + dx, bd.y + dy, bd.h * (1 - u * 0.14), dRot, (Math.floor(bd.t * 18) % 2) * 0.18, false, dSx, dSy);
      // Comical orbiting dizzy stars above the spinning boss
      ctx.save();
      ctx.fillStyle = '#ffe87a';
      for (let i = 0; i < 4; i += 1) {
        const ang = bd.t * 7 + (i / 4) * TAU;
        const sxp = bd.x + Math.cos(ang) * 42;
        const syp = bd.y - bd.h * 0.48 + Math.sin(ang) * 12;
        ctx.beginPath();
        ctx.arc(sxp, syp, 4.2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const e of s.enemies) {
      if (e.dead || e.mode !== 'telegraph') continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(110, 232, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      const midX = (e.swoopX0 + e.swoopAimX) * 0.5 + e.swoopSide * 55;
      const lowY = Math.min(H - 115, s.y - 12);
      const endX = clamp(e.swoopAimX + e.swoopSide * 115, 36, W - 36);
      ctx.moveTo(e.swoopX0, e.swoopY0);
      for (let k = 1; k <= 12; k += 1) {
        const u = k / 12;
        const inv = 1 - u;
        const px = inv * inv * e.swoopX0 + 2 * inv * u * midX + u * u * endX;
        const py = e.swoopY0 + Math.sin(u * Math.PI) * (lowY - e.swoopY0);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    for (const e of s.enemies) {
      if (e.delay > 0) continue;
      if (e.kind === 'gob-bomb') {
        glow(e.x, e.y, 34, 'rgba(255,110,30,0.52)', reduced ? 0.45 : 0.38 + 0.16 * Math.sin(now * 5 + e.p));
      }
      const useDiveSprite = e.kind === 'gob-fly' && (e.mode === 'telegraph' || e.mode === 'swoop' || e.mode === 'squad') && img['gob-fly-dive'];
      const spriteName = e.potOff ? 'gob' : (useDiveSprite ? 'gob-fly-dive' : e.kind);
      const rot = e.mode === 'swoop'
        ? e.swoopSide * 0.25
        : e.mode === 'squad'
          ? e.dir * 0.18
          : (reduced ? 0 : Math.sin(now * 3 + e.p) * 0.1);
      const wiggleX = (e.cheesed > 0 || e.gluedTimer > 0 || e.sneezeT > 0) && !reduced ? Math.sin(now * (e.sneezeT > 0 ? 24 : 16) + e.p) * (e.sneezeT > 0 ? 2.2 : 1.6) : 0;
      const puffScale = e.sneezeT > 0 && !reduced ? 1 + 0.08 * Math.sin((e.sneezeAge || 0) * 9) : 1;
      if (!encore?.goblin(e)) put(spriteName, e.x + wiggleX, e.y, e.potOff ? 38 : e.h, rot, e.flash, false, puffScale, puffScale);
      if (e.sneezeT > 0 && img['peanut-nose-anim']) {
        const fr = noseAnimFrame(e.sneezeAge || 0);
        glow(e.x, e.y + 2, e.h * 0.72, fr === 3 ? 'rgba(185,238,255,0.85)' : 'rgba(255,216,135,0.68)', 0.62);
        putFrame('peanut-nose-anim', fr, 4, e.x + wiggleX, e.y + 2, e.h * 1.18, rot * 0.6);
      }
      if (e.cheesed > 0) {
        glow(e.x, e.y, e.h * 0.78, 'rgba(255,212,78,0.65)', 0.58);
        // Stretchy golden cheese drips pulling beneath stuck goblins
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 224, 108, 0.85)';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (const dx of [-9, 7]) {
          const stretch = reduced ? 12 : 12 + Math.sin(now * 3.8 + e.p + dx) * 4;
          ctx.beginPath();
          ctx.moveTo(e.x + dx, e.y + e.h * 0.36);
          ctx.quadraticCurveTo(e.x + dx * 0.7, e.y + e.h * 0.36 + stretch * 0.6, e.x + dx * 0.9, e.y + e.h * 0.36 + stretch);
          ctx.stroke();
        }
        ctx.restore();
        if (img['fondue-blob']) {
          ctx.save();
          ctx.globalAlpha = clamp(e.cheesed * 0.85, 0.4, 0.94);
          put('fondue-blob', e.x, e.y + 3, e.h * 1.24, reduced ? 0 : Math.sin(now * 3 + e.p) * 0.06);
          ctx.restore();
        }
      }
      if (e.gluedTimer > 0) {
        glow(e.x, e.y, e.h * 0.76, 'rgba(255,186,58,0.72)', 0.65);
        // Stretchy golden molten Raclette cheese strands clinging to glued goblins!
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 206, 72, 0.92)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        for (const dx of [-12, 0, 11]) {
          const stretch = reduced ? 16 : 16 + Math.sin(now * 4.5 + e.p + dx) * 5;
          ctx.beginPath();
          ctx.moveTo(e.x + dx * 0.6, e.y + e.h * 0.25);
          ctx.quadraticCurveTo(e.x + dx * 1.15, e.y + e.h * 0.25 + stretch * 0.55, e.x + dx * 0.85, e.y + e.h * 0.25 + stretch);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255, 246, 198, 0.75)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(e.x, e.y + 4, e.h * 0.42, 0.2, Math.PI - 0.2);
        ctx.stroke();
        ctx.restore();
        if (img['raclette-cheese']) {
          ctx.save();
          ctx.globalAlpha = clamp(e.gluedTimer * 0.65, 0.45, 0.92);
          put('raclette-cheese', e.x + wiggleX, e.y + 4, e.h * 0.72, reduced ? 0 : Math.sin(now * 4 + e.p) * 0.12);
          ctx.restore();
        }
      }
      if (s.power.freeze > 0) {
        glow(e.x, e.y, e.h * 0.72, 'rgba(140,210,255,0.65)', 0.55);
        if (img.icecube) {
          ctx.save();
          ctx.globalAlpha = 0.88;
          put('icecube', e.x, e.y + 2, e.h * 1.18);
          ctx.restore();
        }
      }
    }

    encore?.live(s);
    for (const tm of s.tumbles) {
      ctx.save();
      ctx.globalAlpha = clamp(tm.life * 1.4, 0, 1);
      put(tm.kind, tm.x, tm.y, tm.h * 0.9, tm.rot);
      ctx.restore();
    }

    for (const c of s.coal) {
      if (c.kind === 'coal-split' && img['coal-split']) {
        const rem = c.splitAt > 0 ? c.splitAt - (c.age || 0) : 9;
        const warn = rem > 0 && rem < 0.30;
        const pulse = warn && !reduced ? 1 + 0.16 * Math.sin(now * 28) : 1;
        glow(c.x, c.y, c.r * (warn ? 3.2 : 2.6), 'rgba(255,150,45,0.92)', warn ? 0.92 : 0.76);
        if (warn) {
          ctx.save();
          ctx.globalAlpha = clamp((0.30 - rem) / 0.30, 0.25, 0.9);
          ctx.strokeStyle = '#ffe19c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r * (1.25 + (0.30 - rem) * 2.2), 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
        put('coal-split', c.x, c.y, c.r * 2.55 * pulse, reduced ? 0 : c.a * 0.55);
      } else if (c.kind === 'coal-ice' && img['coal-ice']) {
        glow(c.x, c.y, c.r * 2.8, 'rgba(110,225,255,0.82)', 0.78);
        const swayTilt = reduced ? 0 : Math.cos((c.age || 0) * 4.2 + (c.phase || 0)) * 0.25;
        put('coal-ice', c.x, c.y, c.r * 2.5, swayTilt);
      } else if (c.kind === 'coal-bounce' && img['coal-bounce']) {
        glow(c.x, c.y, c.r * 2.8, 'rgba(255,195,70,0.88)', 0.82);
        put('coal-bounce', c.x, c.y, c.r * 2.45, reduced ? 0.35 : c.a * 1.35);
      } else if (c.kind === 'coal-spiral' && img['coal-spiral']) {
        glow(c.x, c.y, c.r * 2.9, 'rgba(255,115,155,0.86)', 0.82);
        put('coal-spiral', c.x, c.y, c.r * 2.6, reduced ? 0 : c.a * 1.85);
      } else {
        const useFire = (c.fire || c.kind === 'fireball') && img.fireball;
        glow(c.x, c.y, c.r * 2.8, useFire ? 'rgba(255,110,25,0.92)' : c.hot ? 'rgba(255,90,20,0.9)' : 'rgba(255,120,60,0.55)', 0.8);
        put(useFire ? 'fireball' : 'coal', c.x, c.y, useFire ? c.r * 2.8 : c.r * 2.2, useFire ? Math.atan2(c.vx, -c.vy) + Math.PI : (reduced ? 0 : c.a));
      }
      if (c.cheesed > 0) {
        glow(c.x, c.y, c.r * 3.1, 'rgba(255,216,84,0.82)', 0.72);
        if (img['fondue-blob']) {
          ctx.save();
          ctx.globalAlpha = clamp(c.cheesed * 0.85, 0.45, 0.94);
          put('fondue-blob', c.x, c.y + 2, Math.max(30, c.r * 3.3), reduced ? 0 : Math.sin(now * 4 + c.a) * 0.08);
          ctx.restore();
        }
      }
    }
    for (const k of s.balls) {
      if (k.kind === 'coal') {
        glow(k.x, k.y, 28, 'rgba(130,255,194,.86)', .94);
        put('coal', k.x, k.y, 23);
        continue;
      }
      if (k.kind === 'snowball') glow(k.x, k.y + 5, k.r * 2.4, 'rgba(170,210,255,0.6)', 0.55);
      else if (k.kind === 'peanut-shot') glow(k.x, k.y + 3, 22, 'rgba(255,204,112,0.72)', 0.65);
      else if (k.kind === 'megasnow') glow(k.x, k.y + 4, 46, 'rgba(170,225,255,0.72)', 0.72);
      else if (k.kind === 'comet') glow(k.x, k.y + 4, k.r * 2.8, 'rgba(120,225,255,0.78)', 0.72);
      else if (k.kind === 'candycane') glow(k.x, k.y, 24, 'rgba(255,160,180,0.55)', 0.5);
      else if (k.kind === 'fondue-bread') {
        glow(k.x, k.y + 4, 34, 'rgba(255,215,86,0.78)', 0.75);
        // Silky stretchy golden cheese-pull strand trailing behind the flying fondue bread!
        const tailLen = reduced ? 24 : clamp(28 + (k.age || 0) * 140, 24, 96);
        const tx = k.x - (k.vx || 0) * 0.08;
        const ty = k.y + tailLen;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 212, 74, 0.82)';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(k.x, k.y + 10);
        ctx.quadraticCurveTo(k.x + (reduced ? 0 : Math.sin(now * 14 + k.x * 0.05) * 9), k.y + tailLen * 0.55, tx, ty);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 246, 198, 0.78)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
      else if (k.kind === 'alphorn-wave') {
        const waveW = clamp(k.r * 2.3, 46, 172);
        glow(k.x, k.y, k.r * 1.45, 'rgba(255,214,76,0.82)', 0.72);
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 234, 138, 0.85)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(k.x, k.y + 16, k.r * 1.12, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.restore();
        put('alphorn-wave', k.x, k.y, 38, 0, 0, false, waveW / 54, 1 + (k.age || 0) * 0.25);
        continue;
      } else if (k.kind === 'alphorn-note') {
        glow(k.x, k.y, 26, 'rgba(255,222,96,0.82)', 0.75);
      } else if (k.kind === 'raclette-cheese') {
        glow(k.x, k.y + 2, 26, 'rgba(255,186,62,0.82)', 0.72);
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 206, 72, 0.85)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(k.x, k.y + 8);
        ctx.quadraticCurveTo(k.x + (reduced ? 0 : Math.sin(now * 15 + k.x) * 6), k.y + 24, k.x - (k.vx || 0) * 0.06, k.y + 38);
        ctx.stroke();
        ctx.restore();
      } else if (k.kind === 'raclette-potato') {
        glow(k.x, k.y, 22, 'rgba(255,222,126,0.72)', 0.65);
      } else if (k.kind === 'cowbell-shot') {
        glow(k.x, k.y, 28, 'rgba(255,220,88,0.86)', 0.78);
      }
      const hBall = k.kind === 'snowball' ? k.r * 2 : k.kind === 'peanut-shot' ? 26 : k.kind === 'megasnow' ? 54 : k.kind === 'fondue-bread' ? 44 : k.kind === 'comet' ? 38 : k.kind === 'pot-lid' ? 36 : k.kind === 'alphorn-note' ? 32 : k.kind === 'raclette-cheese' ? 34 : k.kind === 'raclette-potato' ? 30 : k.kind === 'cowbell-shot' ? 34 : 34;
      const rBall = k.kind === 'candycane'
        ? (reduced ? 0 : now * 11)
        : k.kind === 'peanut-shot'
          ? (reduced ? 0.25 : now * 9.5 + k.x * 0.05)
          : k.kind === 'megasnow'
            ? (reduced ? 0 : -now * 5.5)
            : k.kind === 'fondue-bread'
              ? (reduced ? 0 : Math.sin(now * 10 + k.x * 0.04) * 0.16)
              : (k.kind === 'pot-lid' || k.kind === 'alphorn-note' || k.kind === 'raclette-potato' || k.kind === 'cowbell-shot')
                ? (reduced ? 0 : now * (k.spin || 10))
                : k.kind === 'comet'
                  ? Math.atan2(k.vx, -k.vy)
                  : 0;
      put(k.kind, k.x, k.y, hBall, rBall);
    }
    // Luminous expanding cowbell-ring shockwaves!
    for (const br of s.bellRings) {
      ctx.save();
      ctx.globalAlpha = clamp(br.life, 0, 1);
      if (img['cowbell-ring']) put('cowbell-ring', br.x, br.y, br.r * 1.45, reduced ? 0 : br.life * 2.2);
      ctx.restore();
    }
    // Harmless 3D crystalline snowflakes sneezed down by peanut-plugged goblins!
    for (const sf of s.sneezeFlakes) {
      glow(sf.x, sf.y, sf.sz * 1.15, 'rgba(185,235,255,0.68)', 0.55);
      put('sneeze-flake', sf.x, sf.y, sf.sz, reduced ? 0 : sf.rot);
    }

    for (const sw of s.shockwaves) {
      ctx.save();
      ctx.globalAlpha = clamp(sw.life, 0, 1);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 4 * sw.life;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // the snowman & reindeer wingman(s) + Day 20 glowing golden starlight reins!
    ctx.save();
    if (!s.over && s.hurt > 0) ctx.globalAlpha = reduced ? 0.58 : 0.45 + 0.45 * Math.cos(s.hurt * Math.PI * 4);
    if (s.power.reindeer > 0) {
      const count = has('herd') ? 2 : 1;
      if (count === 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 225, 140, 0.58)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.reinPos[0].x, s.reinPos[0].y + 4);
        ctx.quadraticCurveTo(s.x, s.y + 18, s.reinPos[1].x, s.reinPos[1].y + 4);
        ctx.stroke();
        ctx.restore();
      }
      for (let i = 0; i < count; i += 1) {
        const rp = s.reinPos[i];
        const bobR = reduced ? 0 : Math.sin(now * 5 + i * 2) * 4;
        glow(rp.x, rp.y - 6 + bobR, 26, 'rgba(255,220,140,0.45)', 0.55);
        put(img['reindeer-fly'] ? 'reindeer-fly' : 'reindeer', rp.x, rp.y + bobR, 56);
      }
    }
    // Day 23: subtle frost-charge ring beneath the snowman building up to the Mega-Snowball!
    if (has('giant')) {
      const prog = (s.shots % giantInterval()) / giantInterval();
      ctx.save();
      ctx.strokeStyle = prog > 0.7 ? 'rgba(170, 235, 255, 0.85)' : 'rgba(170, 220, 255, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y + 4, 38, -Math.PI / 2, -Math.PI / 2 + prog * TAU);
      ctx.stroke();
      ctx.restore();
    }
    for (const pf of s.puffs) {
      ctx.save();
      ctx.globalAlpha = clamp(pf.life * 0.55, 0, 0.55);
      ctx.strokeStyle = '#e6f5ff';
      ctx.lineWidth = 2 * pf.life;
      ctx.beginPath();
      ctx.arc(pf.x, pf.y, pf.r, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    const turnLean = reduced ? 0 : Math.min(0.06, Math.abs(s.vx) / 3800);
    const drawSx = reduced ? 1 : s.sqx + turnLean;
    const drawSy = reduced ? 1 : s.sqy - turnLean * 0.7;
    const bobHero = reduced ? 0 : Math.sin(now * 4) * 2;
    const aceActive = isAceMode();
    if (aceActive) {
      glow(s.x, s.y + 26 + bobHero, 34, 'rgba(120,225,255,0.55)', reduced ? 0.45 : 0.45 + 0.18 * Math.sin(now * 14));
    }
    if (img['hero-anim']?.complete && img['hero-anim'].naturalWidth) {
      let heroFrame = 0;
      if (s.hurt > 0.85) {
        heroFrame = 11;
      } else if ((s.heroCheerT || 0) > 0) {
        heroFrame = 10;
      } else if (!reduced && s.vx < -130) {
        heroFrame = 4;
      } else if (!reduced && s.vx > 130) {
        heroFrame = 5;
      } else if (aceActive) {
        heroFrame = reduced ? 8 : (Math.floor(now * 6) % 2 === 0 ? 8 : 9);
      } else if (!reduced && (s.heroThrowT || 0) > 0) {
        heroFrame = s.heroThrowSide ? 7 : 6;
      } else if (!reduced && (s.heroBlinkT ?? 1) <= 0) {
        heroFrame = 3;
      } else if (!reduced) {
        heroFrame = [0, 1, 0, 2][Math.floor(now * 4.2) % 4];
      }
      const tilt = heroFrame === 4 || heroFrame === 5 ? clamp(s.vx / 2600, -0.14, 0.14) : clamp(s.vx / 1800, -0.22, 0.22);
      putFrame('hero-anim', heroFrame, 12, s.x, s.y + bobHero, 88, tilt, drawSx, drawSy);
    } else {
      put('hero', s.x, s.y + bobHero, 72, clamp(s.vx / 1400, -0.3, 0.3), 0, false, drawSx, drawSy);
    }
    // Day 21: glowing 3D Brass Winter Lantern floating warmly beside the snowman in the Longest Night!
    if (s.dark && img.lantern) {
      const lx = s.x + 34;
      const ly = s.y - 16 + (reduced ? 0 : Math.sin(now * 3.5) * 3);
      glow(lx, ly, 44, 'rgba(255,195,90,0.75)', 0.72);
      put('lantern', lx, ly, 36, reduced ? 0 : Math.sin(now * 2.5) * 0.1);
    }
    ctx.restore();

    if (s.shield > 0) {
      const rad = 45 + (reduced ? 0 : Math.sin(now * 3.5) * 1.5);
      glow(s.x, s.y, 60, 'rgba(120,205,255,0.52)', 0.48);
      ctx.save();
      ctx.strokeStyle = 'rgba(195, 238, 255, 0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(s.x, s.y, rad, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, rad - 4, -Math.PI * 0.78, -Math.PI * 0.48);
      ctx.stroke();
      for (let i = 0; i < s.shield; i += 1) {
        const a = (reduced ? 0 : now * 2.2) + (i / s.shield) * TAU - Math.PI / 2;
        const gx = s.x + Math.cos(a) * (rad + 2);
        const gy = s.y + Math.sin(a) * (rad + 2);
        glow(gx, gy, 11, 'rgba(160,235,255,0.95)', 0.85);
        ctx.fillStyle = '#fff5cc';
        ctx.beginPath();
        ctx.arc(gx, gy, 3.6, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    if (s.power.wreath > 0) for (let i = 0; i < 5; i += 1) {
      const a = s.time * 3.2 + (i / 5) * TAU;
      glow(s.x + Math.cos(a) * 58, s.y + Math.sin(a) * 58, 20, 'rgba(255,200,90,1)');
    }
    for (const p of s.parts) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (s.power.freeze > 0) {
      ctx.fillStyle = freezeGrad;
      ctx.fillRect(0, 0, W, H);
    }
    if (s.power.fondue > 0) {
      ctx.fillStyle = fondueGrad;
      ctx.fillRect(0, 0, W, H);
    }
    if (s.power.alphorn > 0) {
      ctx.fillStyle = alphornGrad;
      ctx.fillRect(0, 0, W, H);
    }
    if (s.power.raclette > 0) {
      ctx.fillStyle = racletteGrad;
      ctx.fillRect(0, 0, W, H);
    }
    if (s.power.cowbell > 0) {
      ctx.fillStyle = cowbellGrad;
      ctx.fillRect(0, 0, W, H);
    }

    if (s.dark) {
      const lx = s.x + 28;
      const ly = s.y - 22;
      const haloR = 160 + s.lanternBoost * 0.85;
      const coneH = 385 + s.lanternBoost * 1.15;
      const coneW = 132 + s.lanternBoost * 0.45;
      // Build dark veil at 0.5x resolution with warm lantern halo + upward searchlight cone cutout
      nightCtx.setTransform(NIGHT_SCALE, 0, 0, NIGHT_SCALE, 0, 0);
      nightCtx.globalCompositeOperation = 'source-over';
      nightCtx.clearRect(0, 0, W, H);
      nightCtx.fillStyle = 'rgba(3, 5, 16, 0.84)';
      nightCtx.fillRect(0, 0, W, H);
      nightCtx.globalCompositeOperation = 'destination-out';
      // 1) Warm radial glow around snowman & brass lantern
      const hg = nightCtx.createRadialGradient(s.x + 10, s.y - 24, 38 + s.lanternBoost * 0.25, s.x + 10, s.y - 24, haloR);
      hg.addColorStop(0, 'rgba(0,0,0,1)');
      hg.addColorStop(0.62, 'rgba(0,0,0,0.72)');
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      nightCtx.fillStyle = hg;
      nightCtx.beginPath();
      nightCtx.arc(s.x + 10, s.y - 24, haloR, 0, TAU);
      nightCtx.fill();
      // 2) Softly feathered upward searchlight cone ahead of the brass lantern (outer penumbra + bright core)
      for (const [wMul, aTop, aMid] of [[1.35, 0.45, 0.30], [1.0, 0.78, 0.52], [0.68, 0.94, 0.72]]) {
        const cg = nightCtx.createLinearGradient(lx, ly, lx, ly - coneH);
        cg.addColorStop(0, `rgba(0,0,0,${aTop})`);
        cg.addColorStop(0.55, `rgba(0,0,0,${aMid})`);
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        nightCtx.fillStyle = cg;
        nightCtx.beginPath();
        nightCtx.moveTo(lx - 18 * wMul, ly);
        nightCtx.lineTo(lx - coneW * wMul, ly - coneH);
        nightCtx.lineTo(lx + coneW * wMul, ly - coneH);
        nightCtx.lineTo(lx + 18 * wMul, ly);
        nightCtx.closePath();
        nightCtx.fill();
      }
      // 3) Soft lantern halo cutout around the Day 21 boss so its body & lantern stay clearly readable
      if (b && !b.dead) {
        const br = b.h * 0.92;
        nightCtx.drawImage(bossCutout, b.x - br, b.y - br, br * 2, br * 2);
      }
      encore?.nightLights(s, nightCtx, bossCutout);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'medium';
      ctx.drawImage(nightCv, 0, 0, W, H);
      ctx.restore();
      // Soft warm amber searchlight shimmer inside the feathered beam
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const [wMul, a0, a1] of [[1.25, 0.08, 0.03], [0.78, 0.14, 0.06]]) {
        const beamG = ctx.createLinearGradient(lx, ly, lx, ly - coneH * 0.88);
        beamG.addColorStop(0, `rgba(255, 212, 122, ${a0})`);
        beamG.addColorStop(0.55, `rgba(255, 198, 102, ${a1})`);
        beamG.addColorStop(1, 'rgba(255, 190, 95, 0)');
        ctx.fillStyle = beamG;
        ctx.beginPath();
        ctx.moveTo(lx - 14 * wMul, ly);
        ctx.lineTo(lx - coneW * 0.92 * wMul, ly - coneH * 0.88);
        ctx.lineTo(lx + coneW * 0.92 * wMul, ly - coneH * 0.88);
        ctx.lineTo(lx + 14 * wMul, ly);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      // Incoming coal, fireballs & new boss coal variants softly glint right through the dark veil so phones stay fair!
      if (b && !b.dead) {
        glow(b.x, b.y, b.h * 0.72, b.aura || 'rgba(255,180,75,0.72)', 0.45);
      }
      for (const c of s.coal) {
        let glintR = 16;
        let glintCol = 'rgba(255,148,60,0.62)';
        let glintA = 0.62;
        let coreCol = 'rgba(255,186,108,0.72)';
        let coreR = 2.3;
        if (c.cheesed > 0) {
          glintR = 24;
          glintCol = 'rgba(255,220,92,0.88)';
          glintA = 0.86;
          coreCol = 'rgba(255,248,195,0.92)';
          coreR = 3.6;
        } else if (c.fire || c.kind === 'fireball') {
          glintR = 22;
          glintCol = 'rgba(255,115,35,0.82)';
          glintA = 0.82;
          coreCol = 'rgba(255,215,135,0.85)';
          coreR = 3.5;
        } else if (c.kind === 'coal-ice') {
          glintR = 20;
          glintCol = 'rgba(115,228,255,0.80)';
          glintA = 0.78;
          coreCol = 'rgba(210,248,255,0.88)';
          coreR = 3.0;
        } else if (c.kind === 'coal-split') {
          glintR = 22;
          glintCol = 'rgba(255,168,52,0.85)';
          glintA = 0.82;
          coreCol = 'rgba(255,230,150,0.90)';
          coreR = 3.4;
        } else if (c.kind === 'coal-bounce') {
          glintR = 19;
          glintCol = 'rgba(255,204,78,0.82)';
          glintA = 0.78;
          coreCol = 'rgba(255,235,165,0.86)';
          coreR = 3.0;
        } else if (c.kind === 'coal-spiral') {
          glintR = 20;
          glintCol = 'rgba(255,120,162,0.82)';
          glintA = 0.78;
          coreCol = 'rgba(255,210,224,0.86)';
          coreR = 3.0;
        }
        glow(c.x, c.y, glintR, glintCol, glintA);
        ctx.fillStyle = coreCol;
        ctx.beginPath();
        ctx.arc(c.x, c.y, coreR, 0, TAU);
        ctx.fill();
      }
      // Glowing golden solstice fireflies shine brightly RIGHT THROUGH the night veil!
      for (const ff of s.fireflies) {
        const pulse = reduced ? 0.85 : 0.72 + 0.25 * Math.sin(now * 4 + ff.t);
        glow(ff.x, ff.y, 26 * pulse, 'rgba(255,220,115,0.9)', 0.85);
        ctx.fillStyle = '#fff7d4';
        ctx.beginPath();
        ctx.arc(ff.x, ff.y, 4.5, 0, TAU);
        ctx.fill();
      }
    }

    snow(true);
    for (const p of s.pops) {
      ctx.globalAlpha = Math.min(1, Math.max(0, p.life * 1.6));
      text(p.text, p.x, p.y, p.size, p.color);
    }
    ctx.globalAlpha = 1;

    // HUD
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    const points = duel ? ((s.clearTime ?? s.time).toFixed(2) + ' s') : String(Math.round(s.shown));
    text(points, 12, 22, 22, '#fff6e0', 'left');
    text(duel ? tr('duel') : tr('adv_game_wave', { n: s.wave }), W / 2, 20, 13, '#cfdaf0', 'center', 700);
    text('♥'.repeat(Math.max(0, s.lives)), W - 12, 21, 19, '#ff6b7a', 'right');
    if (mult() > 1) text(`×${mult()}`, 14, 46, 17, '#7cffb2', 'left');
    if (s.wind) text(s.wind > 0 ? '💨 → ×1.5' : '← 💨 ×1.5', W - 12, 46, 13, '#bfe6ff', 'right', 700);
    else if (s.dark) text('🏮 ×1.5', W - 12, 46, 13, '#ffe89c', 'right', 700);
    if (s.power.lucky > 0) text('★ ×2', W / 2, 42, 15, '#ffe19c', 'center', 800);
    if (b && !b.dead) {
      ctx.fillStyle = 'rgba(6,10,26,0.6)';
      ctx.fillRect(60, 36, W - 120, 8);
      ctx.fillStyle = b.enraged ? '#ff462e' : '#ff7a4a';
      ctx.fillRect(61, 37, (W - 122) * Math.max(0, b.hp / b.max), 6);
    }
    let ix = 24;
    for (const [k, v] of Object.entries(s.power)) {
      if (v <= 0) continue;
      put(ICONS[k], ix, H - 24, 24);
      ctx.strokeStyle = '#ffe19c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ix, H - 24, 17, -Math.PI / 2, -Math.PI / 2 + (v / LONG[k]) * TAU);
      ctx.stroke();
      ix += 42;
    }

    if (s.banner > 0) {
      const k = Math.min(1, s.banner * 1.5);
      ctx.globalAlpha = k;
      text(duel ? tr('duel') : tr('adv_game_wave', { n: s.wave }), W / 2, H * 0.43, 34, '#ffe19c');
      if (s.bannerSub) text(s.bannerSub, W / 2, H * 0.43 + 34, 17, '#ffffff', 'center', 800, W - 36);
      ctx.globalAlpha = 1;
    }
  };
  const encore = day >= 19 && day <= 24 ? mountEncore({
    canvas, ctx, day, christmasSpecial, reduced, loadOne, img, put, putGridFrame, glow, award, hurtEnemy,
    burst, pop, note, sfx, drop, spawnFirework, hurtBoss,
    sneeze(x, y) { playSneezeSfx(); spawnSneezeSnow(x, y, 9); },
  }) : null;
  drawReady = true;

  // Screen Wake Lock during active play (safely ignored when unsupported)
  let wakeLock = null;
  let wakeLockWanted = false;
  const acquireWakeLock = async () => {
    wakeLockWanted = true;
    if (!navigator.wakeLock?.request || document.hidden || destroyed) return;
    if (wakeLock && !wakeLock.released) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!wakeLockWanted || destroyed || paused || !raf || document.hidden) {
        lock.release?.().catch?.(() => {});
        return;
      }
      wakeLock = lock;
      lock.addEventListener?.('release', () => {
        if (wakeLock === lock) wakeLock = null;
      });
    } catch {
      // unsupported or denied
    }
  };
  const releaseWakeLock = () => {
    wakeLockWanted = false;
    const lock = wakeLock;
    wakeLock = null;
    if (lock) {
      try {
        lock.release?.().catch?.(() => {});
      } catch {
        // ignore
      }
    }
  };

  let remainder = 0;
  const frame = (ms) => {
    if (destroyed || paused) return;
    const t = ms / 1000;
    const rawDtMs = last ? (t - last) * 1000 : 16.67;
    const dt = Math.min(0.04, last ? t - last : 0);
    if (last && s && !s.over && rawDtMs > 0 && rawDtMs < 250) {
      avgDtMs = avgDtMs * 0.88 + rawDtMs * 0.12;
      if (perfCooldown > 0) {
        perfCooldown -= dt;
      } else if (avgDtMs > 34) {
        fastElapsed = 0;
        slowElapsed += rawDtMs / 1000;
        if (slowElapsed >= 1.5) {
          slowElapsed = 0;
          perfCooldown = 2.0;
          particleCap = 110;
          if (qualityCap > MIN_SCALE) {
            qualityCap = Math.max(MIN_SCALE, Math.min(qualityCap, renderScale) - 0.4);
            syncBackingSize(false);
          }
        }
      } else {
        slowElapsed = Math.max(0, slowElapsed - (rawDtMs / 1000) * 0.5);
        if (avgDtMs < 20 && qualityCap < INITIAL_CAP) {
          fastElapsed += rawDtMs / 1000;
          if (fastElapsed >= 3.0) {
            fastElapsed = 0;
            qualityCap = Math.min(INITIAL_CAP, qualityCap + 0.25);
            syncBackingSize(false);
          }
        }
      }
    } else if (rawDtMs >= 250) {
      slowElapsed = 0;
    }
    last = t;
    if (duel) {
      // The same fire rate and movement on a phone and a 144 Hz monitor.
      remainder += dt;
      while (!s.over && remainder >= 1 / 60) {
        step(1 / 60);
        remainder -= 1 / 60;
      }
    } else step(dt);
    if (s && !s.over) {
      draw();
      encore?.camera.capture(s, dt);
    }
    if (raf && !paused && !destroyed) raf = window.requestAnimationFrame(frame);
  };
  const clearKeys = () => {
    for (const k of Object.keys(keys)) keys[k] = false;
    touch = null;
  };
  const start = () => {
    if (destroyed) return;
    paused = false;
    slowElapsed = 0;
    clearKeys();
    syncBackingSize(false);
    wakeSound();
    sfx.startGame();
    reset();
    remainder = 0;
    last = 0;
    if (!raf) raf = window.requestAnimationFrame(frame);
    acquireWakeLock();
  };
  const pause = () => {
    if (destroyed || paused || !s || s.over || !raf) return false;
    paused = true;
    window.cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    clearKeys();
    releaseWakeLock();
    sfx.pauseClick(true);
    draw();
    onPause?.(true);
    return true;
  };
  const resume = () => {
    if (destroyed || !paused || !s || s.over) return false;
    paused = false;
    slowElapsed = 0;
    clearKeys();
    last = 0;
    wakeSound();
    sfx.pauseClick(false);
    if (!raf) raf = window.requestAnimationFrame(frame);
    acquireWakeLock();
    onPause?.(false);
    return true;
  };
  const togglePause = () => (paused ? resume() : pause());
  const stop = (finished = false) => {
    if (!finished) encore?.camera.reset();
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    paused = false;
    last = 0;
    clearKeys();
    releaseWakeLock();
  };

  const MIN_X = 26;
  const MAX_X = W - 26;
  const MIN_Y = H * 0.42;
  const MAX_Y = H - 46;
  const TOUCH_GAIN = 1.25;
  let touch = null;
  const toGame = (e) => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return [W / 2, H / 2];
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const aim = (x, y) => {
    s.tx = clamp(x, MIN_X, MAX_X);
    s.ty = clamp(y, MIN_Y, MAX_Y);
  };
  const onAudioGesture = () => {
    if (!destroyed && raf && !paused) wakeSound();
  };
  const onPointerDown = (e) => {
    if (paused) return;
    if (e.pointerType !== 'mouse') e.preventDefault();
    onAudioGesture();
    if (e.pointerType !== 'mouse' && touch && touch.id !== e.pointerId) return;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // synthetic or unsupported pointer capture
    }
    const [x, y] = toGame(e);
    if (!s) return;
    if (e.pointerType === 'mouse') {
      aim(x, y);
    } else {
      touch = { id: e.pointerId, x, y, tx: s.tx, ty: s.ty };
    }
  };
  const onPointerMove = (e) => {
    if (!s || paused) return;
    const [x, y] = toGame(e);
    if (e.pointerType === 'mouse') {
      aim(x, y);
      return;
    }
    if (!touch || e.pointerId !== touch.id) return;
    const rawX = touch.tx + (x - touch.x) * TOUCH_GAIN;
    const rawY = touch.ty + (y - touch.y) * TOUCH_GAIN;
    const clampedX = clamp(rawX, MIN_X, MAX_X);
    const clampedY = clamp(rawY, MIN_Y, MAX_Y);
    s.tx = clampedX;
    s.ty = clampedY;
    // Pull touch anchor along when clamped at any edge so reversing direction moves immediately
    if (rawX !== clampedX) {
      touch.x = x;
      touch.tx = clampedX;
    }
    if (rawY !== clampedY) {
      touch.y = y;
      touch.ty = clampedY;
    }
  };
  const onPointerEnd = (e) => {
    if (touch && e.pointerId === touch.id) touch = null;
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('touchstart', onAudioGesture, { passive: true });

  const onViewportSync = () => syncBackingSize(true);
  let ro = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(onViewportSync);
    ro.observe(canvas);
  }
  window.addEventListener('resize', onViewportSync);
  window.addEventListener('orientationchange', onViewportSync);
  window.visualViewport?.addEventListener('resize', onViewportSync);

  const KEY = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down' };

  const onKeyDown = (e) => {
    if (destroyed || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
    if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && s && !s.over && (raf || paused)) {
      if (e.repeat) return;
      e.preventDefault();
      togglePause();
      return;
    }
    if (!KEY[e.key] || !raf || paused) return;
    keys[KEY[e.key]] = true;
    e.preventDefault();
  };
  const onKeyUp = (e) => {
    if (!KEY[e.key]) return;
    keys[KEY[e.key]] = false;
  };
  const onVis = () => {
    if (destroyed) return;
    last = 0;
    if (document.hidden) {
      releaseWakeLock();
      if (raf && s && !s.over && !paused) pause();
    } else if (raf && !paused) {
      acquireWakeLock();
      wakeSound();
    }
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  document.addEventListener('visibilitychange', onVis);

  const imgHandlers = [];
  draw();
  for (const n of ['hero', 'hero-anim', 'gob', 'village', 'lake', 'forest', 'finale', DAY_ICON[day], 'christkind', 'eseli', 'schmutzli', 'mandarin', 'gob-fly', 'comet', 'peanut', 'fireball', 'coin', 'pot-lid', 'wishstar', 'lantern', 'megasnow', 'worm-body']) {
    if (n && img[n]) {
      const onLoad = () => {
        if (!destroyed && !raf && !s) draw();
      };
      img[n].addEventListener('load', onLoad);
      imgHandlers.push([img[n], onLoad]);
    }
  }

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    stop();
    encore?.destroy();
    ro?.disconnect();
    ro = null;
    window.removeEventListener('resize', onViewportSync);
    window.removeEventListener('orientationchange', onViewportSync);
    window.visualViewport?.removeEventListener('resize', onViewportSync);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerEnd);
    canvas.removeEventListener('pointercancel', onPointerEnd);
    canvas.removeEventListener('touchstart', onAudioGesture);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    document.removeEventListener('visibilitychange', onVis);
    for (const [im, fn] of imgHandlers) im.removeEventListener('load', fn);
    imgHandlers.length = 0;
    if (canvas._kohleDestroy === destroy) delete canvas._kohleDestroy;
  };
  canvas._kohleDestroy = destroy;

  return {
    start,
    stop,
    pause,
    resume,
    togglePause,
    resize: () => syncBackingSize(true),
    destroy,
    day,
    running: () => Boolean(raf) && !paused,
    isPaused: () => paused,
    stats: () => ({
      score: Math.round(s?.score ?? 0),
      lives: s?.lives ?? 0,
      bossX: s?.boss?.x ?? null,
      renderScale,
      qualityCap,
      particleCap,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      nightWidth: nightCv.width,
      nightHeight: nightCv.height,
      alpha: ctx.getContextAttributes?.()?.alpha,
      tx: s ? s.tx : null,
      ty: s ? s.ty : null,
      touchId: touch ? touch.id : null,
      encore: encore?.current()?.name || null,
      bonusHits: encore?.current()?.hits || 0,
      dark: Boolean(s?.dark),
      wave: s ? s.wave : 0,
      boss: s?.boss ? { kind: s.boss.kind, acc: s.boss.acc, hp: s.boss.hp, max: s.boss.max, phase: s.boss.phase, enraged: Boolean(s.boss.enraged), kit: s.boss.kit } : null,
      bossDying: Boolean(s?.bossDying),
      petBite: s?.petBite ? { pet: s.petBite.pet, stage: s.petBite.stage } : null,
      bossBiteWiggle: s?.boss?.biteWiggleT || 0,
      petBiteCount: s?.petBiteCount || 0,
      dailyGag,
      coalKinds: s ? [...new Set(s.coal.map((c) => c.kind || (c.fire ? 'fireball' : 'coal')))] : [],
      loadedBossSprites: Object.keys(BOSS_ASSETS).filter((k) => Boolean(img[k])),
      fondueActive: Boolean(s && s.power.fondue > 0),
      alphornActive: Boolean(s && s.power.alphorn > 0),
      racletteActive: Boolean(s && s.power.raclette > 0),
      cowbellActive: Boolean(s && s.power.cowbell > 0),
      cheesedCoal: s ? s.coal.filter((c) => c.cheesed > 0).length : 0,
      cheesedEnemies: s ? s.enemies.filter((e) => !e.dead && e.cheesed > 0).length : 0,
      fonduePopChain: s ? (s.fonduePopChain || 0) : 0,
      peanutActive: Boolean(s && s.power.peanut > 0),
      sneezingEnemies: s ? s.enemies.filter((e) => !e.dead && e.sneezeT > 0).length : 0,
      sneezeFlakes: s ? s.sneezeFlakes.length : 0,
    }),
  };
};

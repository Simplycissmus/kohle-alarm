// Run the actual game loop with an explicit clock and a no-op rasteriser.
// This exercises input, physics and lifecycle. Use a browser to judge the art.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mount } from '../kohle/engine.js';
import { DAILY_BOSS, img, loadPictures } from '../kohle/calendar.js';
import { message } from '../kohle/messages.js';

const noop = () => {};
const gradient = () => ({ addColorStop: noop });
const context = new Proxy({ createLinearGradient: gradient, createRadialGradient: gradient }, {
  get: (target, k) => target[k] ?? noop,
});
const element = () => Object.assign(new EventTarget(), {
  getContext: () => context, classList: { add: noop, remove: noop, contains: noop },
  setAttribute: noop, append: noop, remove: noop,
  getBoundingClientRect: () => ({ width: 400, height: 640, left: 0, top: 0 }),
});
globalThis.Image = class extends EventTarget {
  naturalWidth = 100;
  naturalHeight = 100;
  complete = true;
};
globalThis.document = Object.assign(new EventTarget(), {
  createElement: element, documentElement: { lang: 'de' },
});
let frame;
let tick = 0;
globalThis.window = Object.assign(new EventTarget(), {
  matchMedia: () => ({ matches: false }),
  requestAnimationFrame: cb => { frame = cb; return ++tick; },
  cancelAnimationFrame: () => { frame = null; },
});
globalThis.cancelAnimationFrame = window.cancelAnimationFrame;

function aim(canvas, x, y) {
  canvas.dispatchEvent(Object.assign(new Event('pointermove'), {
    pointerType: 'mouse', clientX: x, clientY: y,
  }));
}

test('all Advent bosses have distinct costumes, labels and local artwork', () => {
  const outfits = new Set();
  for (let day = 3; day <= 24; day++) {
    loadPictures(day);
    const boss = DAILY_BOSS[day];
    outfits.add([boss.body, boss.acc].join('/'));
    assert.ok(img[boss.body] && img[boss.acc]);
    for (const lang of ['en', 'de']) {
      document.documentElement.lang = lang;
      assert.ok(message(boss.titleKey).length > 2);
    }
  }
  assert.equal(outfits.size, 22);
  for (const asset of Object.values(img)) assert.ok(existsSync(asset.src), asset.src.href);
});

test('a hidden tab pauses, ignores pointer motion, then resumes without catching up', () => {
  const canvas = element();
  const game = mount(canvas);
  game.start();
  frame(16);
  aim(canvas, -300, 1000);
  assert.equal(game.stats().tx, 26);
  assert.equal(game.stats().ty, 594);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(game.isPaused());
  assert.ok(!frame);
  aim(canvas, 300, 300);
  assert.equal(game.stats().tx, 26);
  document.hidden = false;
  assert.ok(game.resume());
  frame(30000);
  assert.equal(game.stats().wave, 1);
  assert.equal(game.stats().lives, 3);
  game.destroy();
  assert.ok(!frame);
});

function playDuel(track, interval) {
  const canvas = element();
  let result;
  const shots = new Set();
  const game = mount(canvas, { duel: true, onOver: data => { result = data; } });
  game.start();
  for (let ms = 1; frame && ms < 60000; ms += interval) {
    const stats = game.stats();
    if (track) aim(canvas, stats.bossX, 400);
    if (stats.encore) shots.add(stats.encore);
    frame(ms);
  }
  assert.ok(result);
  assert.ok(!frame);
  game.destroy();
  return { result, shots };
}

test('an unattended snowman cannot win the duel at spawn', () => {
  const { result } = playDuel(false, 32);
  assert.equal(result.won, false);
  assert.equal(result.ms, undefined);
});

test('the crown theft plays and a focused player can beat the king at both frame rates', () => {
  for (const dt of [16, 32]) {
    const { result, shots } = playDuel(true, dt);
    assert.equal(result.won, true);
    assert.ok(result.ms > 0 && result.ms < 30000);
    assert.ok(shots.has('thief') && shots.has('reveal'));
  }
});

test('ordinary play starts at wave one and continues past the king', () => {
  const canvas = element();
  const game = mount(canvas);
  game.start();
  let king;
  for (let ms = 1; frame && ms < 120000; ms += 32) {
    const stats = game.stats();
    if (stats.wave === 5) king = stats.boss?.kind;
    if (stats.wave === 6) break;
    aim(canvas, stats.bossX ?? (200 + 155 * Math.sin(ms / 490)), 440);
    frame(ms);
  }
  assert.equal(king, 'boss-gold');
  assert.equal(game.stats().wave, 6);
  assert.ok(game.stats().score > 0);
  game.destroy();
});

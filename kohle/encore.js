import { W, H, clamp } from './math.js';
import { message } from './messages.js';
import { booth } from './replay.js';
const tr = key => message('encore_' + key);

// Each date has one main gag and, later in the run, one quieter animal visit.
// All timings below animate consequences of play. Nothing schedules a scene,
// owns the controls, delays a wave or advances a separate simulation.
const sheets = {
  19: ['wind', 'pong', 'piano'],
  20: ['learner', 'licence', 'fetch', 'thief', 'fuming'],
  21: ['snooze', 'pyjamas', 'sausage'],
  22: ['double', 'monster', 'hatschi'],
  23: ['skittle', 'sausage'],
  24: ['fetch', 'thief', 'fuming', 'hatschi', 'airborne', 'reveal', 'runner'],
};
const gold = '#ffe19c';
const frost = '#abedff';
const scale = t => clamp(t, 0, 1);
const mix = (a, b, t) => a + (b - a) * scale(t);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const visible = e => !e.dead && e.delay <= 0 && e.y > 32 && e.x > 0 && e.x < W;

export function mountEncore({ canvas, ctx, day, christmasSpecial = false, reduced, loadOne, img, put, putGridFrame, glow, pop, award,
  hurtEnemy, hurtBoss, burst, note, drop, spawnFirework, sneeze, sfx }) {
  const overlay = canvas.parentElement?.querySelector('.overlay');
  const camera = booth(canvas, overlay, reduced);
  const hasDay = d => christmasSpecial || day === d;
  const assets = christmasSpecial ? new Set(Object.values(sheets).flat()) : sheets[day];
  for (const key of assets) loadOne(key, 'bonus/' + key + '.webp');
  const ready = key => img[key]?.naturalWidth > 0;
  const pose = (key, frame, x, y, h, flip = false, rot = 0) =>
    putGridFrame(key, 4, 4, frame, x, y, h, reduced ? 0 : rot, flip);
  const say = (key, x, y) => pop(clamp(x, 98, W - 98), y, tr(key), gold, 14);
  const sparks = (x, y, color = gold) => burst(x, y, reduced ? 3 : 12, [color, '#ffffff'], 145);

  let act = null, quietUntil = 0;
  const seen = new Set();
  const available = key => !act && !seen.has(key) && ready(key);
  function begin(name, duration, data = {}) {
    seen.add(name);
    act = { name, t: 0, duration, hits: 0, ...data };
    return act;
  }
  function finish(s) {
    if (act?.name === 'thief') {
      const b = act.king;
      b.chaseX = null;
      b.shot = Math.max(b.shot, .75);
    }
    act = null;
    quietUntil = s.time + 8;
  }
  const supperSeat = (wave, i) => hasDay(21) && (christmasSpecial ? wave === 3 : wave === 1) && (i === 1 || i === 5);
  function wave(s) {
    if (s.time === 0 || s.wave === 1) {
      camera.reset();
      seen.clear();
      quietUntil = 0;
      act = null;
    }
    // Keep the wave counter in the HUD while the runner crosses into wave six.
    if (act?.name === 'reveal') s.banner = 0;
    // Reserve the gold boss for the Pup / Hamster double act.
    if (christmasSpecial && s.boss && act) finish(s);
    if (hasDay(21) && s.dark) {
      // These are ordinary, shootable goblins, including in the dark.
      s.enemies.forEach((e, i) => { if (supperSeat(s.wave, i)) e.supper = true; });
    }
  }

  function pong(s, w) {
    if (!hasDay(19) || !available('pong') || !ready('wind')) return;
    const tail = w === s.miniWorm ? 44 : 78;
    const [x, y] = w.trail[Math.min(tail, w.trail.length - 1)] || [w.x, w.y];
    begin('pong', 3.5, { x, y, r: 28 });
    say('pong', x, y - 38);
  }
  // Redirect a real lump into the normal hit pipeline, without spending a shield.
  function returnCoal(s, from, avoid, speed) {
    let target = s.boss && !s.boss.dead ? s.boss : null;
    for (const e of s.enemies) {
      if (visible(e) && e !== avoid && (!target || distance(from, e) < distance(from, target))) target = e;
    }
    const angle = target ? Math.atan2(target.y - from.y, target.x - from.x) : -Math.PI / 2;
    s.balls.push({ x: from.x, y: from.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      kind: 'coal', r: 10, dmg: avoid ? 2 : 4, pierce: avoid ? 0 : 2, hit: new Set(avoid ? [avoid] : []) });
    sparks(from.x, from.y);
  }
  function misfire(s, e) {
    if (act?.name !== 'pong' || distance(act, e) > act.r) return false;
    returnCoal(s, e, e, 330);
    return true;
  }
  function pickup(s, it) {
    if (!hasDay(20) || (christmasSpecial && s.boss) || it.kind !== 'bell' || !available('learner') || !ready('licence')) return;
    begin('learner', 6, { flip: s.x > W / 2, hit: new Set(), x: -60, y: 100 });
  }
  function flight(s, a, dt) {
    const u = scale(a.t / 2.65);
    a.x = mix(-45, W + 45, a.flip ? 1 - u : u);
    a.y = 150 + 68 * Math.sin(10 * u) + 90 * u;
    if (u < 1) {
      for (const e of s.enemies) {
        if (!visible(e) || a.hit.has(e) || distance(e, a) > 30 + e.h * .4) continue;
        a.hit.add(e);
        a.hits++;
        hurtEnemy(e, 3);
        sfx.bonk();
      }
      for (const c of s.coal) if (distance(c, a) < 33) c.gone = true;
    }
    if (!a.plate && u >= .6) {
      a.plate = { x: a.x, y: a.y };
      say('learner', a.x, a.y + 42);
    }
    const p = a.plate;
    if (!p || p.gone) return;
    p.y += dt * 126;
    p.x += dt * 40 * Math.sin(5 * a.t);
    if (distance(p, s) < 43) {
      p.gone = true;
      award(85, p.x, p.y - 40, gold, tr('licence'));
      sfx.coin();
      sparks(p.x, p.y);
      a.duration = 2.65;
    } else if (p.y > H + 20) finish(s);
  }
  function lantern(s) {
    const height = 385 + s.lanternBoost * 1.15;
    const width = 132 + s.lanternBoost * .45;
    for (const e of s.enemies) {
      if (!e.supper || e.lanternLit || !visible(e) || e.mode !== 'hover') continue;
      const dy = s.y - 22 - e.y;
      if (dy < 0 || dy > height || Math.abs(s.x + 28 - e.x) > width * dy / height) continue;
      e.lanternLit = true;
      if (!seen.has('pyjamas')) {
        seen.add('pyjamas');
        say('pyjamas', e.x, e.y - 40);
      }
    }
  }
  // Cut a little light out of the existing veil, below incoming coal and the HUD.
  function nightLights(s, veil, mask) {
    const light = (x, y, r) => veil.drawImage(mask, x - r, y - r, 2 * r, 2 * r);
    if (act?.name === 'sausage') light(act.x, act.y, 116);
    for (const e of s.enemies) {
      if (e.supper && visible(e)) light(e.x, e.y, e.lanternLit ? 61 : 20);
    }
  }
  function enemyHit(s, e, b) {
    if (b.mega) rack(s, b);
    if (e.supper && e.lanternLit && b.y >= e.y) {
      e.supper = false;
      sfx.cheeseStick();
      sparks(e.x, e.y);
      for (const other of s.enemies) {
        if (visible(other) && distance(other, e) < 145) {
          other.gluedTimer = Math.max(other.gluedTimer || 0, 2.8);
          if (other !== e) sparks(other.x, other.y);
        }
      }
    }
    if (!hasDay(19) || (christmasSpecial && (s.boss || s.wave < 3))) return;
    if (s.wave >= 2 && s.combo >= 5 && s.time >= quietUntil && available('piano')) {
      begin('piano', 7, { x: s.x < 200 ? 336 : 64, last: -1 });
    }
    if (act?.name === 'piano' && act.t - act.last > .085) {
      // Where the snowball strikes determines the pitch of this one impact.
      note(260 + 1.35 * e.x, 0, .16, .085);
      act.hits++;
      act.last = act.t;
      if (act.hits === 11) award(55, act.x, 552, gold, tr('piano'), 12);
    }
  }
  function iceDouble(s) {
    if (!hasDay(22) || (christmasSpecial && s.boss) || !available('double')) return;
    begin('double', 7);
    say('double', W - s.x, s.y - 88);
  }
  function volley(s, fan, add) {
    if (act?.name === 'double') {
      for (const [dx, vx] of fan) add(0, -vx, { x: W - s.x - dx, y: s.y - 40 });
    }
  }
  function rack(s, mega) {
    if (!hasDay(23) || !available('skittle') || s.boss || s.mode !== 'fight') return;
    // The first avalanche sets the pins. Only a subsequent real giant ball can bowl.
    const x = s.x < 200 ? 265 : 135;
    const y = clamp(s.y - 125, 215, 372);
    const pins = [];
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i <= row; i++) pins.push({ x: x + (i - row / 2) * 47, y: y - row * 36, row });
    }
    begin('skittle', 6, { x, y, pins, first: mega });
    say('skittle', x, y + 38);
  }
  function ball(s, b) {
    const a = act;
    if (!a) return;
    if (a.name === 'skittle' && b.mega && b !== a.first && !a.bowled) {
      const pin = a.pins.find(p => distance(p, b) < b.r + 14);
      if (!pin) return;
      a.bowled = true;
      const center = pin.row === 0 && Math.abs(b.x - a.x) < 21;
      for (const p of a.pins) {
        if (center || Math.abs(p.x - b.x) < 35 + p.row * 8) {
          p.fall = a.t + distance(p, pin) / 330;
          a.hits++;
        }
      }
      a.duration = a.t + 1.1;
      sfx.bonk();
      award(9 * a.hits + (a.hits === 10 ? 50 : 0), a.x, a.y, gold, a.hits === 10 ? tr('strike') : a.hits + '/10');
    }
    if (a.name === 'reveal' && a.t > 1.24 && distance(a, b) < 21 + b.r) {
      for (let i = 0; i < 6; i++) drop(46 + i * 61, -25 - 38 * (i % 3), 'gift-chute');
      spawnFirework(a.x, a.y);
      award(100, a.x, a.y, gold, tr('party'));
      finish(s);
    }
  }

  // Pup sets off from the nearest edge. Only the actual snatch cancels fire.
  function bossHit(s, b) {
    if ((day !== 20 && day !== 24) || b.kind !== 'boss-gold' || b.hp <= 0 ||
        b.hp > b.max * .8 || b.petPrankKind || s.petBite || !available('thief') ||
        !ready('fetch') || !ready('fuming')) return;
    const x = b.x < W / 2 ? -42 : W + 42;
    begin('thief', 3.85, { king: b, edge: x, x, y: 443,
      duo: day === 24 && ready('hatschi') && ready('airborne') });
  }
  function chase(s, a) {
    const b = a.king;
    if (b.dead || b !== s.boss) return finish(s);
    const t = a.t;
    if (t < 1) {
      a.x = mix(a.edge, b.x, t);
      const leap = scale((t - .42) / .58);
      a.y = mix(443, b.y - 50, leap) - Math.sin(Math.PI * leap) * 88;
      return;
    }
    if (!a.stolen) {
      a.stolen = true;
      a.start = b.x;
      a.nutY = b.y - 50;
      a.end = b.x < W / 2 ? 335 : 65;
      b.burstLeft = b.telegraph = 0;
      b.nextPat = null;
      sparks(b.x, b.y - 40);
      say('thief', b.x, b.y + 85);
    }
    const run = scale((t - 1) / 1.55);
    a.x = mix(a.start, a.end, run);
    a.y = mix(b.y - 50, 378, Math.min(1, run * 2) ** 2) - Math.abs(Math.sin(run * 12)) * 13;
    b.chaseX = clamp(a.x, 78, 322);
    if (!a.duo) {
      a.x += (a.end > 200 ? 1 : -1) * Math.max(t - 2.55, 0) * 110;
      return;
    }
    a.hx = a.end > 200 ? 348 : 52;
    if (t < 2.55) return;
    if (!a.launched) {
      a.launched = true;
      sneeze(a.hx, 378);
      a.aim = b.x;
    }
    const u = scale((t - 2.55) / 1.3);
    a.y = 378 - 245 * Math.sin(Math.PI * u);
    a.x = u < .34 ? mix(a.end, a.aim, u / .34) : mix(a.aim, a.end > 200 ? -42 : W + 42, (u - .34) / .66);
    b.chaseX = a.aim;
    for (const c of s.coal) if (distance(a, c) < 52) c.gone = true;
    if (!a.hits && distance(a, b) < b.h * .47 + 24) {
      a.hits++;
      sparks(a.x, a.y);
      sfx.bonk();
      hurtBoss(4, a.x, a.y);
    }
  }
  function unmask(s, bd) {
    if (day !== 24 || seen.has('reveal') || !ready('reveal') || !ready('runner')) return;
    if (act) finish(s);
    begin('reveal', 3.9, { origin: bd, x: bd.x, y: bd.y, roof: clamp(s.y - 90, 190, 455), dir: bd.x < 200 ? 1 : -1 });
  }
  function runAway(a) {
    const { t, dir, origin } = a;
    const fall = scale((t - .45) / .64);
    const edge = dir > 0 ? 41 : W - 41;
    a.x = mix(origin.x, edge, fall) + dir * Math.max(0, t - 1.09) * 145;
    a.y = mix(origin.y, a.roof, fall * fall) - Math.abs(Math.sin(9 * t)) * 17;
    if (t > 1.09 && !a.warned) {
      a.warned = true;
      say('reveal', a.x, a.y - 52);
    }
  }

  function visit(s) {
    if (s.wave < 2 || s.mode !== 'fight' || s.boss || s.time < quietUntil || s.petBite) return;
    if ((hasDay(21) || day === 23) && available('sausage') && s.combo >= 3 &&
        (!christmasSpecial || s.wave >= 3)) {
      // The Cervelat catches incoming coal well above the snowman.
      const c = s.coal.find(c => !c.gone && c.vy > 0 && c.y > 85 && c.y < s.y - 132 && c.x > 50 && c.x < 350);
      if (c) {
        begin('sausage', 3.2, { x: clamp(c.x + c.vx * .6, 70, 330), y: Math.min(s.y - 76, c.y + 110) });
        return;
      }
    }
    if (hasDay(22) && available('monster') && ready('hatschi') && seen.has('double')) {
      // Give the player and helper reindeer first refusal. Rescue only missed food.
      const food = s.items.find(i => !i.gone && i.y > 588 && distance(i, s) > 100 &&
        ['punch', 'peanut', 'peanut-power'].includes(i.kind));
      if (!food) return;
      food.gone = true;
      const nut = food.kind.startsWith('peanut');
      begin('monster', 2.55, { x: food.x, y: food.y, nut });
      sfx.crunch();
    }
  }
  function update(s, dt) {
    if (hasDay(21) && s.dark) lantern(s);
    if (!act) visit(s);
    const a = act;
    if (!a) return;
    a.t += dt;
    if (a.t >= a.duration) return finish(s);
    if (a.name === 'pong') {
      a.r = mix(28, 132, a.t / .75);
      a.y -= 9 * dt;
      for (const e of s.enemies) {
        if (!visible(e) || distance(a, e) > a.r) continue;
        if (!e.dizzy) {
          e.dizzy = true;
          e.knockT = .23;
          e.knockVx = e.x > a.x ? 88 : -88;
          if (!a.hits++) misfire(s, e);
        }
      }
    } else if (a.name === 'learner') flight(s, a, dt);
    else if (a.name === 'thief') chase(s, a);
    else if (a.name === 'reveal') runAway(a);
    else if (a.name === 'sausage') {
      for (const c of s.coal) {
        if (c.gone || Math.abs(c.x - a.x) > 65 || Math.abs(c.y - a.y) > 16) continue;
        c.gone = true;
        returnCoal(s, c, null, 540);
        sfx.deflect();
        if (!a.hits++) {
          award(35, a.x, a.y - 40, gold, tr('sausage'));
        }
      }
    } else if (a.name === 'monster') {
      a.y = mix(607, 490, a.t / .85);
      if (a.t >= 1.42 && !a.hits) {
        a.hits++;
        if (a.nut) {
          sneeze(a.x, a.y);
          for (const c of s.coal) if (Math.abs(c.x - a.x) < 140) c.gone = true;
        } else {
          s.power.punch = Math.max(s.power.punch || 0, 5);
          say('monster', a.x, a.y - 80);
        }
        sparks(a.x, a.y, frost);
      }
    }
  }

  function goblin(e) {
    if (act?.name === 'pong' && visible(e) && distance(e, act) < act.r) {
      pose('pong', reduced ? 8 : 6 + 4 * Math.sin(act.t * 8), e.x, e.y, e.h * 1.45, false, .24 * Math.sin(act.t * 10));
      return true;
    }
    if (!e.supper || !ready('pyjamas') || !ready('snooze')) return false;
    if (!e.lanternLit) {
      ctx.save();
      ctx.globalAlpha = .32;
      pose('snooze', reduced ? 4 : (e.t * 8) % 16, e.x, e.y, e.h * 1.44);
      ctx.restore();
      for (const d of [-1, 1]) glow(e.x + d * 6, e.y, 6, 'rgba(255,231,145,.95)', 1);
    } else pose('pyjamas', reduced ? 5 : (e.t * 10) % 16, e.x, e.y, e.h * 1.6);
    return true;
  }
  function background() {
    if (act?.name !== 'pong') return;
    ctx.save();
    ctx.globalAlpha = .54 * scale(act.duration - act.t);
    pose('wind', reduced ? 5 : (act.t * 8) % 16, act.x, act.y, act.r * 2.65);
    ctx.restore();
  }
  function boss(b, x, y) {
    if (b.chaseX == null) return false;
    pose('fuming', reduced ? 0 : (act.t * 14) % 16, x, y, b.h * 1.12);
    return true;
  }
  // Render below bullets, the player and the HUD, including when sprites overlap.
  function live(s) {
    const a = act;
    if (!a || a.name === 'pong') return;
    const { name, x, y, t, duration } = a;
    const loop = reduced ? 0 : (t * 14) % 16;
    ctx.save();
    ctx.globalAlpha = scale((duration - t) * 4);
    if (name === 'learner') {
      if (t < 2.65) pose(name, t / 2.65 * 16, x, y, 102);
      if (a.plate && !a.plate.gone) pose('licence', loop, a.plate.x, a.plate.y, 48);
    } else if (name === 'double') {
      ctx.globalAlpha *= mix(.28, .95, Math.abs(W - 2 * s.x) / 65);
      pose(name, loop, W - s.x, s.y - 8, 79, true);
    } else if (name === 'skittle') {
      for (const p of a.pins) {
        const f = p.fall ? scale((t - p.fall) / .55) : 0;
        if (f < 1) pose(name, 15 * f, p.x + (p.x - x) * f, p.y - f * 32, 52);
      }
    } else if (name === 'piano') {
      pose(name, reduced ? 0 : (a.hits * 3 + 6 * scale((t - a.last) * 4)) % 16, x, 594, 125);
    } else if (name === 'sausage') {
      pose(name, reduced ? 7 : (t * 16) % 16, x, y, 163);
    } else if (name === 'monster') {
      pose(a.nut ? 'hatschi' : name, 15 * scale(t / 2.15), x, y, mix(55, 154, t * .8));
    } else if (name === 'thief') {
      // The crown spills a nut. Hamster catches it just as Pup runs past.
      if (a.duo && a.stolen) {
        if (t < 1.62) {
          const u = scale((t - 1) / .62);
          put('peanut', mix(a.start, a.hx, u), mix(a.nutY, 383, u * u), 29, reduced ? 0 : 6 * u);
        }
        if (t > 1.32) {
          const edge = a.hx < 200 ? -35 : W + 35;
          const hx = mix(edge, a.hx, (t - 1.32) / .3);
          pose('hatschi', 15 * scale((t - 1.62) / 1.45), hx, 378, mix(48, 142, (t - 1.62) / .9));
        }
      }
      const key = a.launched ? 'airborne' : a.stolen ? 'thief' : 'fetch';
      const right = a.launched ? a.end < 200 : a.stolen ? a.end > 200 : a.edge < 0;
      pose(key, a.launched ? (reduced ? 0 : 15 * (t - 2.55) / 1.3) : loop, x, y, a.launched ? 117 : 98, right);
    } else if (name === 'reveal') {
      if (t < .72) pose(name, t * 21, x, y, 154, a.dir < 0);
      else {
        glow(x, y, 46, 'rgba(255,230,145,.56)', .86);
        pose('runner', loop, x, y, 68, a.dir < 0);
      }
    }
    ctx.restore();
  }
  return {
    wave, supperSeat, nightLights, rack, update, background, goblin, boss, live,
    pong, misfire, enemyHit, pickup, iceDouble, volley, ball, bossHit, unmask,
    camera, current: () => act, destroy: () => camera.destroy(),
  };
}

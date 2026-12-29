import { clamp } from './math.js';

// ---------- sound: crisp self-synthesised Web Audio effects, silent when muted ----------
const MUTE_KEY = 'kohle.sound.off';
let muted = false;
try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  // private mode
}
let ac = null;
let bus = null;
let noiseBuf = null;
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];

export const note = (f, t = 0, len = 0.16, vol = 0.12, type = 'triangle', to = 0) => {
  if (muted || !ac || ac.state !== 'running') return;
  const at = ac.currentTime + t;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(bus);
  o.start(at);
  o.stop(at + len + 0.02);
};

const noisePop = (t = 0, len = 0.07, freq = 1800, vol = 0.09, q = 2.0) => {
  if (muted || !ac || ac.state !== 'running') return;
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.45), ac.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i += 1) ch[i] = Math.random() * 2 - 1;
  }
  const at = ac.currentTime + t;
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  const flt = ac.createBiquadFilter();
  flt.type = 'bandpass';
  flt.frequency.setValueAtTime(freq, at);
  flt.Q.setValueAtTime(q, at);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.02, len * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  src.connect(flt).connect(g).connect(bus);
  src.start(at);
  src.stop(at + len + 0.02);
};

let lastBossHitMs = 0;

export const sfx = {
  kill: (combo) => note(SCALE[combo % SCALE.length], 0, 0.2, 0.09),
  hit: () => note(300, 0, 0.055, 0.05, 'square', 180),
  scaleHit: () => {
    note(660, 0, 0.065, 0.06, 'triangle', 920);
    note(1175, 0.015, 0.075, 0.038, 'sine');
  },
  throw: (turbo = false, side = 0) => {
    const pitchShift = side ? 1.055 : 0.96;
    noisePop(0, 0.036, (turbo ? 2600 : 2100) * pitchShift, turbo ? 0.018 : 0.025, 2.5);
    note((turbo ? 720 : 610) * pitchShift, 0, 0.04, turbo ? 0.018 : 0.026, 'sine', (turbo ? 960 : 810) * pitchShift);
  },
  heroCarve: () => {
    // Soft crisp Davoser sled-runner snow carve swoosh on fast banks
    noisePop(0, 0.095, 2400, 0.022, 2.8);
    noisePop(0.03, 0.08, 1650, 0.016, 2.2);
  },
  heroGoggles: () => {
    // Tactile brass goggles snap-down click + frosty turbo whoosh!
    note(1480, 0, 0.032, 0.045, 'triangle', 980);
    note(1975, 0.024, 0.055, 0.038, 'sine', 2349);
    noisePop(0.03, 0.16, 2850, 0.035, 1.9);
    note(587.3, 0.045, 0.18, 0.045, 'sine', 880);
  },
  heroCheer: () => {
    // Joyful winter-bell snowman triumph "Hui!" sparkle
    [880, 1174.7, 1568, 2093].forEach((f, i) => {
      note(f, i * 0.042, 0.22, 0.048, 'sine');
      note(f * 1.5, i * 0.042 + 0.01, 0.12, 0.02, 'triangle');
    });
  },
  heroOuch: () => {
    // Playful cartoon aviator-hat pop bloop layered with hurt
    note(420, 0.02, 0.09, 0.055, 'sine', 760);
    note(690, 0.08, 0.11, 0.042, 'triangle', 290);
    noisePop(0.01, 0.07, 1300, 0.038, 2.0);
  },
  item: () => [0, 2, 4, 7].forEach((k, i) => note(SCALE[k], i * 0.06, 0.22, 0.1)),
  hurt: () => note(260, 0, 0.4, 0.16, 'sawtooth', 70),
  boss: () => {
    // Dramatic-yet-playful Boss Entrance Fanfare: deep timpani stomp + brass motif + warning sleigh bells
    noisePop(0, 0.14, 240, 0.12, 1.0);
    note(98, 0, 0.32, 0.15, 'sawtooth', 68);
    [[146.8, 0.06, 0.24], [138.6, 0.26, 0.24], [130.8, 0.46, 0.26], [98.0, 0.68, 0.46]].forEach(([f, t, len]) => {
      note(f, t, len, 0.13, 'sawtooth');
      note(f * 2, t, len * 0.85, 0.055, 'triangle');
    });
    [2349, 2637, 3136, 2637].forEach((f, i) => {
      note(f, 0.22 + i * 0.07, 0.15, 0.035, 'sine');
    });
  },
  bossCharge: () => {
    // Rising energy charge-up telegraph whoosh
    note(240, 0, 0.36, 0.075, 'triangle', 760);
    note(480, 0.06, 0.32, 0.048, 'sine', 1260);
    noisePop(0.05, 0.28, 1450, 0.048, 2.2);
  },
  bossHit: (hpFrac = 1) => {
    const nowMs = performance.now();
    if (nowMs - lastBossHitMs < 75) return;
    lastBossHitMs = nowMs;
    const rise = 1 + (1 - clamp(hpFrac, 0, 1)) * 0.55;
    noisePop(0, 0.045, 1100 * rise, 0.06, 2.0);
    note(190 * rise, 0, 0.075, 0.085, 'triangle', 95 * rise);
    note(620 * rise, 0.01, 0.055, 0.042, 'square', 440 * rise);
  },
  bossEnrage: () => {
    // Hilarious steaming coal-stove kettle whistle + low brass snarl
    note(130, 0, 0.46, 0.14, 'sawtooth', 92);
    note(196, 0.14, 0.34, 0.09, 'sawtooth', 146);
    noisePop(0.04, 0.42, 3200, 0.085, 1.5);
    note(1180, 0.06, 0.48, 0.08, 'sine', 1920);
    note(1770, 0.10, 0.42, 0.042, 'triangle', 2680);
  },
  bossPop: (idx = 0) => {
    const base = 350 * (1 + idx * 0.18);
    noisePop(0, 0.085, 1250 + idx * 250, 0.095, 1.4);
    note(base, 0, 0.14, 0.10, 'triangle', base * 1.48);
    note(base * 2, 0.025, 0.12, 0.05, 'sine');
  },
  bossWin: () => {
    // Triumphant Christmas brass victory fanfare + sleigh-bell sparkle
    [[523.3, 0, 0.18], [659.3, 0.12, 0.18], [784.0, 0.24, 0.22], [1046.5, 0.38, 0.52]].forEach(([f, t, len]) => {
      note(f, t, len, 0.11, 'triangle');
      note(f * 0.5, t, len, 0.075, 'sawtooth');
    });
    note(659.3, 0.38, 0.48, 0.065, 'triangle');
    note(784.0, 0.38, 0.48, 0.065, 'triangle');
    [2093, 2637, 3136, 3520].forEach((f, i) => note(f, 0.38 + i * 0.055, 0.24, 0.042, 'sine'));
  },
  wave: () => [0, 4, 7, 9].forEach((k, i) => note(SCALE[k], i * 0.09, 0.3, 0.09)),
  boom: () => note(150, 0, 0.45, 0.18, 'square', 40),
  // Stage 1 (5–8 Dec)
  deflect: () => {
    note(660, 0, 0.13, 0.11, 'sine', 1320);
    note(1568, 0.04, 0.18, 0.08, 'triangle', 2093);
  },
  globePop: () => {
    noisePop(0, 0.12, 950, 0.11);
    [523, 659, 784, 1047, 1319].forEach((f, i) => note(f, i * 0.035, 0.22, 0.08, 'sine'));
  },
  bells: () => {
    [2349, 2637, 3136, 2637, 3520].forEach((f, i) => {
      note(f, i * 0.065, 0.16, 0.055, 'sine');
      note(f * 1.5, i * 0.065, 0.09, 0.025, 'triangle');
    });
  },
  crunch: () => {
    noisePop(0, 0.055, 2100, 0.1);
    noisePop(0.04, 0.045, 1600, 0.07);
    note(659, 0.03, 0.12, 0.08, 'triangle', 880);
  },
  mandarin: () => [587, 740, 880, 1175].forEach((f, i) => note(f, i * 0.045, 0.18, 0.09, 'triangle')),
  swoop: () => note(980, 0, 0.24, 0.065, 'triangle', 430),
  bonk: () => {
    note(240, 0, 0.11, 0.11, 'triangle', 580);
    note(1319, 0.05, 0.16, 0.08, 'sine');
  },
  squadClear: () => [523, 659, 784, 1047, 1319].forEach((f, i) => note(f, i * 0.06, 0.24, 0.1, 'triangle')),
  ring: () => [523, 659, 784, 988, 1175, 1568].forEach((f, i) => note(f, i * 0.045, 0.26, 0.085, 'sine')),
  // Stage 2 (9–16 Dec)
  stoveWhistle: () => {
    note(130, 0, 0.26, 0.11, 'sawtooth', 95);
    note(587, 0.08, 0.26, 0.09, 'triangle', 880);
    note(1175, 0.12, 0.22, 0.055, 'sine', 1319);
  },
  freeze: () => [1568, 1319, 1047, 2093, 2637].forEach((f, i) => note(f, i * 0.05, 0.24, 0.075, 'sine')),
  shatter: () => {
    noisePop(0, 0.08, 3200, 0.09, 1.4);
    note(2093, 0, 0.14, 0.065, 'sine', 1568);
    note(2637, 0.03, 0.16, 0.055, 'triangle', 2093);
  },
  coin: () => {
    note(1319, 0, 0.09, 0.085, 'sine');
    note(1976, 0.055, 0.18, 0.085, 'sine');
  },
  reindeer: () => {
    [784, 988, 1175, 1568].forEach((f, i) => note(f, i * 0.055, 0.2, 0.08, 'sine'));
    note(2637, 0.04, 0.14, 0.045, 'triangle');
  },
  clang: () => {
    note(420, 0, 0.12, 0.1, 'triangle', 390);
    note(685, 0, 0.11, 0.07, 'square', 610);
    noisePop(0, 0.05, 2400, 0.06, 3.0);
  },
  potPop: () => {
    note(260, 0, 0.14, 0.12, 'sine', 840);
    note(1175, 0.07, 0.18, 0.075, 'triangle', 1568);
  },
  caneCatch: () => {
    note(880, 0, 0.1, 0.09, 'triangle', 1319);
    note(1760, 0.06, 0.16, 0.075, 'sine');
  },
  chutePop: () => [1047, 1319, 1568].forEach((f, i) => note(f, i * 0.04, 0.16, 0.08, 'sine')),
  gust: () => noisePop(0, 0.38, 720, 0.065, 1.2),
  // Stage 3 (17–24 Dec)
  boomChain: (n = 1) => {
    note(150 * (1 + n * 0.22), 0, 0.32, 0.14, 'triangle', 55);
    noisePop(0, 0.14, 900 + n * 350, 0.1, 1.4);
    note(523 * (1 + n * 0.18), 0.04, 0.18, 0.07, 'sine');
  },
  wishStar: () => [1047, 1319, 1568, 2093, 2637].forEach((f, i) => note(f, i * 0.045, 0.28, 0.075, 'sine')),
  wormRoar: () => {
    note(98, 0, 0.36, 0.13, 'sawtooth', 130);
    note(130, 0.2, 0.3, 0.11, 'triangle', 82);
  },
  herdBells: () => [784, 988, 1175, 1568, 1976].forEach((f, i) => note(f, i * 0.05, 0.24, 0.075, 'sine')),
  firefly: () => {
    note(1568, 0, 0.14, 0.075, 'sine', 2093);
    note(2349, 0.06, 0.18, 0.06, 'sine');
  },
  iceSplit: () => {
    note(1760, 0, 0.09, 0.075, 'sine', 1319);
    note(2349, 0.045, 0.11, 0.065, 'sine', 1976);
  },
  avalanche: () => {
    noisePop(0, 0.26, 360, 0.11, 0.9);
    note(196, 0, 0.24, 0.1, 'triangle', 110);
  },
  finaleChime: () => [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => note(f, i * 0.065, 0.34, 0.085, 'sine')),
  firework: () => {
    noisePop(0, 0.11, 1400, 0.075, 1.3);
    note(1319, 0.03, 0.18, 0.055, 'sine', 1976);
  },
  // Daily boss & richer coal projectile SFX
  coalSplit: () => {
    noisePop(0, 0.055, 2200, 0.07, 1.8);
    note(520, 0, 0.08, 0.055, 'triangle', 920);
    note(784, 0.025, 0.09, 0.045, 'sine', 440);
  },
  coalBounce: () => {
    note(740, 0, 0.09, 0.07, 'triangle', 1120);
    noisePop(0, 0.04, 2800, 0.048, 2.6);
  },
  coalIce: () => {
    note(1319, 0, 0.11, 0.05, 'sine', 1760);
    note(2093, 0.03, 0.12, 0.035, 'sine');
  },
  coalSpiral: () => {
    note(440, 0, 0.14, 0.052, 'sine', 660);
    note(880, 0.03, 0.14, 0.034, 'triangle', 660);
  },
  bossPhase: () => {
    [330, 440, 523, 659].forEach((f, i) => note(f, i * 0.065, 0.24, 0.085, 'triangle'));
    note(165, 0, 0.34, 0.10, 'sawtooth', 220);
  },
  // Cheeky Stube pet boss-bite prank SFX (Hamster squeak / Pup yip + cartoon boss boing!)
  petSneak: (pet) => {
    if (pet === 'pup') {
      note(460, 0, 0.07, 0.055, 'triangle', 640);
      note(540, 0.09, 0.06, 0.045, 'sine', 720);
    } else {
      note(1180, 0, 0.055, 0.05, 'sine', 1640);
      note(1320, 0.075, 0.05, 0.045, 'sine', 1820);
    }
  },
  petBite: (pet) => {
    // Comic chomp snap
    noisePop(0, 0.05, 1900, 0.075, 2.2);
    note(240, 0.01, 0.07, 0.08, 'triangle', 140);
    // Goofy spring boing as the Coal King yelps!
    note(210, 0.05, 0.22, 0.09, 'sine', 690);
    note(690, 0.26, 0.16, 0.06, 'triangle', 320);
    // Playful pet triumph squeak / yip
    if (pet === 'pup') {
      note(620, 0.16, 0.09, 0.075, 'triangle', 980);
      note(740, 0.28, 0.11, 0.075, 'triangle', 1120);
    } else {
      note(1340, 0.14, 0.08, 0.065, 'sine', 2080);
      note(1560, 0.24, 0.09, 0.065, 'sine', 2340);
    }
  },
  // Lucy's Swiss Fondue Superpower SFX (bubbling caquelon, elastic dip launch, gooey stick & cheese-coal pop!)
  fondueStart: () => {
    // Warm bubbling caquelon bloops + creamy squelch + joyful Swiss alpine chime
    [[280, 620, 0.0], [350, 760, 0.075], [440, 940, 0.15], [520, 1120, 0.22]].forEach(([f0, f1, t]) => {
      note(f0, t, 0.095, 0.075, 'sine', f1);
    });
    noisePop(0.05, 0.12, 920, 0.07, 1.8);
    [523, 659, 784, 1047].forEach((f, i) => note(f, 0.14 + i * 0.055, 0.24, 0.08, 'triangle'));
  },
  fondueToss: () => {
    note(330, 0, 0.095, 0.06, 'sine', 690);
    noisePop(0.01, 0.045, 1300, 0.032, 2.4);
  },
  cheeseStick: () => {
    noisePop(0, 0.07, 820, 0.055, 1.5);
    note(390, 0, 0.10, 0.05, 'triangle', 220);
  },
  cheesePop: (combo = 0) => {
    const f = SCALE[combo % SCALE.length];
    noisePop(0, 0.055, 1650, 0.065, 2.2);
    note(f, 0, 0.13, 0.085, 'sine', f * 1.26);
    note(1568, 0.035, 0.11, 0.038, 'triangle');
  },
  // Peanut Power & comic nose-plug snow-sneeze SFX
  peanutPower: () => {
    noisePop(0, 0.05, 2400, 0.08, 2.2);
    noisePop(0.05, 0.045, 1900, 0.065, 2.0);
    [523, 659, 784, 1047, 1319].forEach((f, i) => note(f, 0.04 + i * 0.048, 0.16, 0.08, 'triangle'));
  },
  peanutThrow: () => {
    noisePop(0, 0.03, 1950, 0.022, 2.6);
    note(420, 0, 0.045, 0.028, 'triangle', 690);
  },
  nosePlug: () => {
    note(290, 0, 0.085, 0.08, 'sine', 780);
    note(760, 0.055, 0.075, 0.055, 'triangle', 510);
  },
  sneeze: () => {
    // Comic "Ha... TSCHI!" snow-sneeze with frosty chime tail
    note(460, 0, 0.07, 0.045, 'sine', 720);
    noisePop(0.075, 0.13, 2850, 0.095, 1.3);
    note(980, 0.075, 0.12, 0.06, 'triangle', 340);
    note(1760, 0.13, 0.14, 0.04, 'sine');
    note(2349, 0.17, 0.14, 0.032, 'sine');
  },
  // Swiss Alphorn-Schallwelle SFX: resonant F3->C4->F4->A4 brass overtones + alpine valley echo
  alphornStart: () => {
    const seq = [[174.6, 0.0, 0.22], [261.6, 0.14, 0.22], [349.2, 0.28, 0.26], [440.0, 0.44, 0.44]];
    for (const [f, t, len] of seq) {
      note(f, t, len, 0.10, 'sawtooth');
      note(f * 2, t, len * 0.9, 0.055, 'triangle');
      // Alpine echo repeats
      note(f, t + 0.34, len * 0.85, 0.042, 'triangle');
      note(f, t + 0.62, len * 0.75, 0.022, 'sine');
    }
  },
  alphornBlast: () => {
    note(174.6, 0, 0.19, 0.08, 'sawtooth', 196.0);
    note(349.2, 0, 0.18, 0.06, 'triangle', 392.0);
    note(349.2, 0.15, 0.16, 0.028, 'sine');
  },
  // Swiss Raclette-Schaber SFX: sizzling cheesy scrape + happy pop & crispy Gschwellti bonk
  racletteStart: () => {
    noisePop(0, 0.18, 2900, 0.085, 1.3);
    noisePop(0.10, 0.16, 2200, 0.065, 1.6);
    [440, 587, 784, 1047].forEach((f, i) => note(f, 0.08 + i * 0.055, 0.20, 0.08, 'triangle'));
  },
  racletteBonk: (crispy = true) => {
    if (crispy) {
      noisePop(0, 0.065, 2500, 0.075, 1.8);
      note(340, 0, 0.09, 0.09, 'triangle', 680);
      note(1319, 0.035, 0.15, 0.075, 'sine', 1760);
    } else {
      note(300, 0, 0.07, 0.065, 'triangle', 480);
    }
  },
  // Swiss Kuhglocken-Sturm SFX: inharmonic 540+810Hz brass cowbell + cheeky alpine yodel triad
  cowbellStart: () => {
    [0, 0.14].forEach((t) => {
      note(540, t, 0.14, 0.095, 'square');
      note(810, t, 0.12, 0.085, 'triangle');
      noisePop(t, 0.035, 2600, 0.055, 3.0);
    });
    // Cheeky falsetto yodel: G5 -> E6 -> C6 -> G6
    note(784, 0.24, 0.10, 0.085, 'sine', 830);
    note(1319, 0.34, 0.11, 0.08, 'triangle', 1350);
    note(1047, 0.45, 0.10, 0.08, 'sine');
    note(1568, 0.55, 0.24, 0.085, 'triangle', 1620);
  },
  cowbellKlonk: (bounceIdx = 0) => {
    const mul = 1 + (bounceIdx % 5) * 0.085;
    note(540 * mul, 0, 0.11, 0.075, 'square');
    note(810 * mul, 0, 0.10, 0.068, 'triangle');
    noisePop(0, 0.03, 2500 * mul, 0.042, 3.2);
  },
  // Calm, cozy musical micro-SFX for game flow, pickups & milestones (always gentle & unobtrusive)
  startGame: () => {
    [[523.3, 0, 0.22], [659.3, 0.08, 0.22], [784.0, 0.16, 0.34]].forEach(([f, t, len]) => {
      note(f, t, len, 0.055, 'sine');
      note(f * 2, t + 0.01, len * 0.7, 0.018, 'triangle');
    });
  },
  gameOver: () => {
    // Soft descending music-box lullaby cadence (cozy, never a harsh buzzer)
    [[784.0, 0, 0.24], [659.3, 0.15, 0.24], [587.3, 0.30, 0.26], [523.3, 0.46, 0.56]].forEach(([f, t, len]) => {
      note(f, t, len, 0.065, 'triangle');
      note(f * 0.5, t, len * 0.9, 0.032, 'sine');
    });
  },
  heartUp: () => {
    // Warm Lebkuchenherz heartbeat major-sixth bloom
    [[523.3, 0, 0.14], [659.3, 0.07, 0.16], [880.0, 0.15, 0.22], [1046.5, 0.23, 0.32]].forEach(([f, t, len]) => {
      note(f, t, len, 0.062, 'sine');
    });
  },
  levelUp: () => {
    // Delicate ascending Zimtstern crystal glissando
    [784.0, 987.8, 1174.7, 1568.0].forEach((f, i) => {
      note(f, i * 0.055, 0.24, 0.058, 'sine');
      note(f * 1.5, i * 0.055 + 0.015, 0.14, 0.02, 'triangle');
    });
  },
  shieldUp: () => {
    // Frosted snow-globe glass shimmer
    note(1318.5, 0, 0.22, 0.052, 'sine', 1568.0);
    note(987.8, 0.06, 0.24, 0.045, 'triangle');
    note(1975.5, 0.11, 0.28, 0.035, 'sine');
  },
  wreathSpin: () => {
    // Soft evergreen rustle + gentle warm fifth
    noisePop(0, 0.10, 1450, 0.038, 1.4);
    note(587.3, 0.02, 0.18, 0.055, 'triangle');
    note(880.0, 0.08, 0.24, 0.05, 'sine');
  },
  punchWarm: () => {
    // Cozy spiced-punch mug clink + warm glow dyad
    note(1174.7, 0, 0.12, 0.045, 'sine');
    note(1760.0, 0.04, 0.18, 0.038, 'sine');
    note(440.0, 0.05, 0.24, 0.05, 'triangle', 523.3);
  },
  candyPickup: () => {
    // Crisp twin peppermint twinkle
    [1046.5, 1318.5, 1568.0].forEach((f, i) => note(f, i * 0.05, 0.16, 0.052, 'triangle'));
  },
  candyThrow: () => {
    noisePop(0, 0.045, 2900, 0.022, 2.8);
    note(980, 0, 0.06, 0.02, 'sine', 1360);
  },
  racletteFlip: () => {
    noisePop(0, 0.065, 2400, 0.028, 1.8);
    note(420, 0, 0.07, 0.026, 'triangle', 640);
  },
  comboTier: (tier = 2) => {
    // Whisper-soft 2-note fifth sparkle on ×2 / ×3 multiplier milestone
    const base = tier >= 3 ? 1046.5 : 880.0;
    note(base, 0, 0.18, 0.045, 'sine');
    note(base * 1.5, 0.07, 0.28, 0.048, 'sine');
  },
  powerFade: (() => {
    let lastFadeMs = 0;
    return () => {
      const nowMs = performance.now();
      if (nowMs - lastFadeMs < 650) return;
      lastFadeMs = nowMs;
      note(784.0, 0, 0.16, 0.032, 'sine', 587.3);
      note(587.3, 0.09, 0.22, 0.024, 'triangle', 493.9);
    };
  })(),
  goldGoblinSpawn: () => {
    // Gentle distant twinkling gold-bell glint
    [1318.5, 1975.5, 2637.0].forEach((f, i) => note(f, i * 0.065, 0.20, 0.038, 'sine'));
  },
  pauseClick: (isPause = true) => {
    note(isPause ? 659.3 : 523.3, 0, 0.075, 0.032, 'sine', isPause ? 493.9 : 784.0);
  },
};


export function wakeSound() {
  if (muted) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    if (!ac) {
      ac = new Audio();
      bus = ac.createGain();
      bus.connect(ac.destination);
    }
    bus.gain.value = 0.65;
    if (ac.state !== 'running') ac.resume()?.catch(() => {});
  } catch { /* Sound is optional on restricted devices. */ }
}

export const isMuted = () => muted;
export function toggleSound() {
  muted = !muted;
  if (muted && bus) bus.gain.value = 0;
  if (!muted) {
    wakeSound();
    sfx.item();
  }
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* session only */ }
  return muted;
}

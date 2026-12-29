import { clamp } from './math.js';

// Each Advent variant keeps every feature added on an earlier day.
export const FEATURES = {
  stars: 3,
  punch: 4,
  bubble: 5,      // Day 5: Spiegel-Schneekugel (3-charge bouncy snow globe deflects coal into ice comets)
  samichlaus: 6,  // Day 6: Samichlaus, Eseli & Schmutzli walking across the roofs tossing peanuts & mandarins
  flyers: 7,      // Day 7: Flug-Kobolde & Sturzflug-Staffel (telegraphed swoops, aerial bonus & V-squadrons)
  lake: 8,        // Day 8: Bergsee & Nordlicht-Ringe (frozen Alpine lake, aurora sky & fly-through light rings)
  stove: 9,       // Day 9: Kanonenofen (Wave 1 warm-up mini-duel + blazing fireball boss on Wave 5)
  freeze: 10,     // Day 10: Eiskristall-Zeitlupe (ice cubes encase goblins + shattering triggers chain-shatter!)
  gold: 11,       // Day 11: Goldkobold-Schatzjagd (cheeky coin-spilling chase heist mission!)
  reindeer: 12,   // Day 12: Fliegendes Rentier (reindeer wingman shoots AND fetches nearby items & coins!)
  pots: 13,       // Day 13: Topf-Kobolde (metallic pot clang; 3rd hit pops the pot flying upward to bonk goblins!)
  canes: 14,      // Day 14: Zuckerstangen-Bumerang (curving boomerang canes you can catch on return!)
  shower: 15,     // Day 15: Geschenkeregen (floating parachute presents + joyful Wave 4 bonus shower!)
  storm: 16,      // Day 16: Alpen-Schneesturm (new snowy Pine Forest + curving wind gusts & x1.5 storm bonus!)
  bombs: 17,      // Day 17: Glut-Kobolde (explosive blast rings & domino chain reactions!)
  lucky: 18,      // Day 18: Sternschnuppen-Wunsch (shoot the golden shooting star for x2 double points!)
  worm: 19,       // Day 19: Kohle-Lindwurm (Wave 1 serpentine scale-chip visit + full multi-segment Wave 5 boss!)
  herd: 20,       // Day 20: Rentier-Gespann (twin reindeer with glowing starlight reins & dual fetching!)
  night: 21,      // Day 21: Die längste Nacht (3D glowing brass lantern + golden solstice fireflies & x1.5 bonus!)
  ice: 22,        // Day 22: Eiskobolde (cracks into 2 bouncy mini-goblins; clear both for Eis-Doppel bonus!)
  giant: 23,      // Day 23: Riesen-Schneeball-Lawine (rolling 3D mega-snowball crushes coal & plows columns!)
  finale: 24,     // Day 24: Heiligabend-Finale (3D festive village square & giant tree, full kit, Christkind & fireworks!)
};
FEATURES.mandarins = FEATURES.samichlaus;
FEATURES.wreath = FEATURES.lake;

// Featured preview sprite per day for the brief "Heute neu!" toast & title showcase
export const DAY_ICON = {
  3: 'zstar',
  4: 'punch',
  5: 'bubble',
  6: 'samichlaus',
  7: 'gob-fly-dive',
  8: 'wreath',
  9: 'boss-stove',
  10: 'icecube',
  11: 'gob-gold',
  12: 'reindeer-fly',
  13: 'gob-pot',
  14: 'candycane',
  15: 'gift-chute',
  16: 'snowflake',
  17: 'gob-bomb',
  18: 'wishstar',
  19: 'boss-worm',
  20: 'reindeer-fly',
  21: 'lantern',
  22: 'gob-ice',
  23: 'megasnow',
  24: 'christkind',
};

// Daily rotating Swiss gag superpowers (Days 3-24; never repeats on consecutive days; Day 24 = surprise mix!)
export const ALL_GAGS = ['fondue', 'peanut', 'alphorn', 'raclette', 'cowbell'];
const DAILY_GAG_SCHEDULE = {
  3: 'fondue',
  4: 'peanut',
  5: 'alphorn',
  6: 'peanut',
  7: 'fondue',
  8: 'alphorn',
  9: 'raclette',
  10: 'cowbell',
  11: 'peanut',
  12: 'fondue',
  13: 'alphorn',
  14: 'raclette',
  15: 'cowbell',
  16: 'peanut',
  17: 'fondue',
  18: 'alphorn',
  19: 'raclette',
  20: 'cowbell',
  21: 'peanut',
  22: 'fondue',
  23: 'alphorn',
  24: 'mix',
};
export const activeDailyGag = (d) => DAILY_GAG_SCHEDULE[clamp(d, 3, 24)] || 'alphorn';
export const GAG_ITEM = {
  fondue: 'fondue',
  peanut: 'peanut-power',
  alphorn: 'alphorn-power',
  raclette: 'raclette-power',
  cowbell: 'cowbell-power',
};
const GAG_ASSETS = {
  alphorn: ['alphorn-power', 'alphorn-wave', 'alphorn-note'],
  raclette: ['raclette-power', 'raclette-cheese', 'raclette-potato'],
  cowbell: ['cowbell-power', 'cowbell-shot', 'cowbell-ring'],
};

// ---------- lazy day-gated pictures (loaded only when game opens & only up to `day`) ----------
const ASSETS = [
  // Core (Day 3+)
  { n: 'hero', url: 'hero.webp', d: 3 },
  { n: 'hero-anim', url: 'hero-anim.webp', d: 3 },
  { n: 'gob', url: 'gob.webp', d: 3 },
  { n: 'boss-king', url: 'boss-king.webp', d: 3 },
  { n: 'coal', url: 'coal.webp', d: 3 },
  { n: 'coal-split', url: 'coal-split.webp', d: 3 },
  { n: 'coal-ice', url: 'coal-ice.webp', d: 3 },
  { n: 'coal-bounce', url: 'coal-bounce.webp', d: 3 },
  { n: 'coal-spiral', url: 'coal-spiral.webp', d: 3 },
  { n: 'fondue-pot', url: 'fondue-pot.webp', d: 3 },
  { n: 'fondue-bread', url: 'fondue-bread.webp', d: 3 },
  { n: 'fondue-blob', url: 'fondue-blob.webp', d: 3 },
  { n: 'peanut-power', url: 'peanut-power.webp', d: 3 },
  { n: 'peanut-shot', url: 'peanut-shot.webp', d: 3 },
  { n: 'peanut-nose-anim', url: 'peanut-nose-anim.webp', d: 3 },
  { n: 'sneeze-flake', url: 'sneeze-flake.webp', d: 3 },
  { n: 'alphorn-power', url: 'alphorn-power.webp', d: 3 },
  { n: 'alphorn-wave', url: 'alphorn-wave.webp', d: 3 },
  { n: 'alphorn-note', url: 'alphorn-note.webp', d: 3 },
  { n: 'raclette-power', url: 'raclette-power.webp', d: 3 },
  { n: 'raclette-cheese', url: 'raclette-cheese.webp', d: 3 },
  { n: 'raclette-potato', url: 'raclette-potato.webp', d: 3 },
  { n: 'cowbell-power', url: 'cowbell-power.webp', d: 3 },
  { n: 'cowbell-shot', url: 'cowbell-shot.webp', d: 3 },
  { n: 'cowbell-ring', url: 'cowbell-ring.webp', d: 3 },
  { n: 'snowball', url: 'snowball.webp', d: 3 },
  { n: 'zstar', url: 'zstar.webp', d: 3 },
  { n: 'village', url: 'village.webp', d: 3 },
  { n: 'gift', url: 'gift-shop.webp', d: 3 },
  { n: 'gingerheart', url: 'gingerheart-shop.webp', d: 3 },
  // Day 4+
  { n: 'punch', url: 'punch.webp', d: 4 },
  // Stage 1 (Days 5–8)
  { n: 'bubble', url: 'bubble.webp', d: 5 },
  { n: 'comet', url: 'comet.webp', d: 5 },
  { n: 'samichlaus', url: 'samichlaus.webp', d: 6 },
  { n: 'eseli', url: 'eseli.webp', d: 6 },
  { n: 'schmutzli', url: 'schmutzli.webp', d: 6 },
  { n: 'peanut', url: 'peanut.webp', d: 6 },
  { n: 'mandarin', url: 'mandarin-shop.webp', d: 6 },
  { n: 'gob-fly', url: 'gob-fly.webp', d: 7 },
  { n: 'gob-fly-dive', url: 'gob-fly-dive.webp', d: 7 },
  { n: 'wreath', url: 'wreath.webp', d: 8 },
  { n: 'lake', url: 'lake.webp', d: 8 },
  // Stage 2 (Days 9–16)
  { n: 'boss-stove', url: 'boss-stove.webp', d: 9 },
  { n: 'fireball', url: 'fireball.webp', d: 9 },
  { n: 'snowflake', url: 'snowflake-shop.webp', d: 10 },
  { n: 'icecube', url: 'icecube.webp', d: 10 },
  { n: 'gob-gold', url: 'gob-gold.webp', d: 11 },
  { n: 'coin', url: 'coin.webp', d: 11 },
  { n: 'bell', url: 'bell-shop.webp', d: 12 },
  { n: 'reindeer-fly', url: 'reindeer-fly.webp', d: 12 },
  { n: 'gob-pot', url: 'gob-pot.webp', d: 13 },
  { n: 'pot-lid', url: 'pot-lid.webp', d: 13 },
  { n: 'candycane', url: 'candycane-shop.webp', d: 14 },
  { n: 'gift-chute', url: 'gift-chute.webp', d: 15 },
  { n: 'forest', url: 'forest.webp', d: 16 },
  // Stage 3 (Days 17–24)
  { n: 'gob-bomb', url: 'gob-bomb.webp', d: 17 },
  { n: 'star', url: 'star-shop.webp', d: 18 },
  { n: 'wishstar', url: 'wishstar.webp', d: 18 },
  { n: 'boss-worm', url: 'boss-worm.webp', d: 19 },
  { n: 'worm-body', url: 'worm-body.webp', d: 19 },
  { n: 'lantern', url: 'lantern.webp', d: 21 },
  { n: 'gob-ice', url: 'gob-ice.webp', d: 22 },
  { n: 'megasnow', url: 'megasnow.webp', d: 23 },
  { n: 'finale', url: 'finale.webp', d: 24 },
  { n: 'christkind', url: 'christkind.webp', d: 24 },
];

// Strictly lazy-loaded per-day boss body variants & accessories (only today's pair is fetched)
export const BOSS_ASSETS = {
  'boss-frost': { url: 'boss-frost.webp' },
  'boss-gold': { url: 'boss-gold.webp' },
  'boss-ember': { url: 'boss-ember.webp' },
  'boss-acc-burlap': { url: 'boss-acc-burlap.webp' },
  'boss-acc-goggles': { url: 'boss-acc-goggles.webp' },
  'boss-acc-aurora': { url: 'boss-acc-aurora.webp' },
  'boss-acc-tophat': { url: 'boss-acc-tophat.webp' },
  'boss-acc-antlers': { url: 'boss-acc-antlers.webp' },
  'boss-acc-ribbon': { url: 'boss-acc-ribbon.webp' },
  'boss-acc-lantern': { url: 'boss-acc-lantern.webp' },
  'boss-acc-star': { url: 'boss-acc-star.webp' },
};

// Daily Wave-5 boss roster (Days 3-24): unique (body, acc) pair, aura color, pattern kit & trilingual title key
export const DAILY_BOSS = {
  3: { body: 'boss-king', acc: 'boss-acc-tophat', aura: 'rgba(255,180,90,0.58)', kit: ['fan', 'bounce', 'split'], titleKey: 'adv_game_boss_d03' },
  4: { body: 'boss-gold', acc: 'boss-acc-ribbon', aura: 'rgba(255,155,75,0.62)', kit: ['split', 'lob', 'fan'], titleKey: 'adv_game_boss_d04' },
  5: { body: 'boss-frost', acc: 'boss-acc-aurora', aura: 'rgba(130,220,255,0.65)', kit: ['ice', 'spiral', 'bounce'], titleKey: 'adv_game_boss_d05' },
  6: { body: 'boss-king', acc: 'boss-acc-burlap', aura: 'rgba(255,196,110,0.60)', kit: ['split', 'bounce', 'lob'], titleKey: 'adv_game_boss_d06' },
  7: { body: 'boss-frost', acc: 'boss-acc-goggles', aura: 'rgba(110,225,255,0.62)', kit: ['bounce', 'spiral', 'ice'], titleKey: 'adv_game_boss_d07' },
  8: { body: 'boss-frost', acc: 'boss-acc-star', aura: 'rgba(110,245,205,0.65)', kit: ['ice', 'spiral', 'split'], titleKey: 'adv_game_boss_d08' },
  9: { body: 'boss-stove', acc: 'boss-acc-goggles', aura: 'rgba(255,120,40,0.68)', kit: ['aimed', 'lob', 'bounce'], titleKey: 'adv_game_boss_d09' },
  10: { body: 'boss-frost', acc: 'boss-acc-tophat', aura: 'rgba(145,225,255,0.68)', kit: ['ice', 'split', 'spiral'], titleKey: 'adv_game_boss_d10' },
  11: { body: 'boss-gold', acc: 'boss-acc-tophat', aura: 'rgba(255,215,95,0.68)', kit: ['bounce', 'spiral', 'split'], titleKey: 'adv_game_boss_d11' },
  12: { body: 'boss-king', acc: 'boss-acc-antlers', aura: 'rgba(255,195,115,0.62)', kit: ['fan', 'bounce', 'spiral'], titleKey: 'adv_game_boss_d12' },
  13: { body: 'boss-ember', acc: 'boss-acc-burlap', aura: 'rgba(255,95,35,0.70)', kit: ['lob', 'bounce', 'aimed'], titleKey: 'adv_game_boss_d13' },
  14: { body: 'boss-stove', acc: 'boss-acc-ribbon', aura: 'rgba(255,135,145,0.64)', kit: ['spiral', 'bounce', 'lob'], titleKey: 'adv_game_boss_d14' },
  15: { body: 'boss-king', acc: 'boss-acc-ribbon', aura: 'rgba(255,135,135,0.64)', kit: ['split', 'lob', 'fan'], titleKey: 'adv_game_boss_d15' },
  16: { body: 'boss-frost', acc: 'boss-acc-antlers', aura: 'rgba(155,225,255,0.66)', kit: ['ice', 'bounce', 'spiral'], titleKey: 'adv_game_boss_d16' },
  17: { body: 'boss-ember', acc: 'boss-acc-goggles', aura: 'rgba(255,85,25,0.72)', kit: ['split', 'aimed', 'lob'], titleKey: 'adv_game_boss_d17' },
  18: { body: 'boss-gold', acc: 'boss-acc-aurora', aura: 'rgba(255,225,120,0.70)', kit: ['spiral', 'split', 'aimed'], titleKey: 'adv_game_boss_d18' },
  19: { body: 'boss-worm', acc: 'boss-acc-aurora', aura: 'rgba(110,255,155,0.62)', kit: ['spiral', 'split', 'bounce'], titleKey: 'adv_game_boss_d19' },
  20: { body: 'boss-gold', acc: 'boss-acc-antlers', aura: 'rgba(255,210,110,0.68)', kit: ['bounce', 'spiral', 'fan'], titleKey: 'adv_game_boss_d20' },
  21: { body: 'boss-ember', acc: 'boss-acc-lantern', aura: 'rgba(255,180,75,0.72)', kit: ['lob', 'spiral', 'aimed'], titleKey: 'adv_game_boss_d21' },
  22: { body: 'boss-frost', acc: 'boss-acc-burlap', aura: 'rgba(140,230,255,0.68)', kit: ['ice', 'split', 'bounce'], titleKey: 'adv_game_boss_d22' },
  23: { body: 'boss-worm', acc: 'boss-acc-tophat', aura: 'rgba(120,245,175,0.64)', kit: ['spiral', 'bounce', 'lob'], titleKey: 'adv_game_boss_d23' },
  24: { body: 'boss-gold', acc: 'boss-acc-star', aura: 'rgba(255,230,130,0.75)', kit: ['spiral', 'split', 'bounce', 'aimed'], titleKey: 'adv_game_boss_d24' },
};

// Relative accessory anchor per boss body family (ox/oy as fraction of boss h, hScale as fraction of boss h)
const ACC_BASE_H = {
  'boss-acc-burlap': 0.40,
  'boss-acc-goggles': 0.21,
  'boss-acc-aurora': 0.42,
  'boss-acc-tophat': 0.38,
  'boss-acc-antlers': 0.34,
  'boss-acc-ribbon': 0.35,
  'boss-acc-lantern': 0.37,
  'boss-acc-star': 0.40,
};
export const bossAccAnchor = (body, acc) => {
  const baseH = ACC_BASE_H[acc] || 0.36;
  const isStove = body === 'boss-stove' || body === 'boss-ember';
  const isWorm = body === 'boss-worm';
  if (acc === 'boss-acc-goggles') {
    if (isStove) return { ox: 0, oy: -0.06, hs: baseH * 0.78 };
    if (isWorm) return { ox: 0, oy: -0.14, hs: baseH * 1.04 };
    return { ox: 0, oy: -0.20, hs: baseH * 1.02 };
  }
  if (acc === 'boss-acc-lantern') {
    if (isStove) return { ox: 0.28, oy: -0.22, hs: baseH * 0.88 };
    if (isWorm) return { ox: 0.38, oy: -0.22, hs: baseH * 1.02 };
    return { ox: 0.34, oy: -0.26, hs: baseH * 0.96 };
  }
  if (isStove) return { ox: -0.10, oy: -0.28, hs: baseH * 0.78 };
  if (isWorm) return { ox: 0, oy: -0.44, hs: baseH * 1.04 };
  return { ox: 0, oy: -0.48, hs: baseH };
};

// Strictly lazy-loaded lightweight 4x2 Blender pet strips for rare boss Füdli-bite pranks (Hamster & Pup)
const PET_ASSETS = {
  'pet-hamster': { url: 'pet-hamster.webp', cols: 4, rows: 2 },
  'pet-pup': { url: 'pet-pup.webp', cols: 4, rows: 2 },
};
export const PET_BITE_BONUS = 75;

export const img = {};
export const loadOne = (n, url) => {
  if (!n || !url || img[n]) return;
  const im = new Image();
  im.src = new URL('./art/' + url, import.meta.url);
  im.addEventListener('error', () => { if (img[n] === im) delete img[n]; }, { once: true });
  img[n] = im;
};
export const loadPetSprite = (pet) => {
  const key = pet === 'pup' ? 'pet-pup' : 'pet-hamster';
  const spec = PET_ASSETS[key];
  if (spec) loadOne(key, spec.url);
};
export const loadPictures = (upToDay, extraGag = null) => {
  const forced = new Set(extraGag && GAG_ASSETS[extraGag] ? GAG_ASSETS[extraGag] : []);
  for (const a of ASSETS) {
    if (a.d <= upToDay || forced.has(a.n)) loadOne(a.n, a.url);
  }
  const db = DAILY_BOSS[clamp(upToDay, 3, 24)] || DAILY_BOSS[24];
  if (db) {
    if (BOSS_ASSETS[db.body]) loadOne(db.body, BOSS_ASSETS[db.body].url);
    if (BOSS_ASSETS[db.acc]) loadOne(db.acc, BOSS_ASSETS[db.acc].url);
  }
};

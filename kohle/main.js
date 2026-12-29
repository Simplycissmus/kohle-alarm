import { mount } from './engine.js';
import { img } from './calendar.js';
import { isMuted, toggleSound, wakeSound } from './effects.js';
import { best, challenge, record } from './records.js';
import { watchPad } from './gamepad.js';
import { message } from './messages.js';

const $ = id => document.getElementById(id);
const lang = new URLSearchParams(location.search).get('lang') || navigator.language;
const de = lang.startsWith('de');
document.documentElement.lang = de ? 'de' : 'en';
const t = (en, german) => de ? german : en;
const seconds = ms => (ms / 1000).toFixed(2) + ' s';
const target = challenge(location.hash);
const points = score => score + t(' points', ' Punkte');
const copy = {
  story: t('Christmas room', 'Weihnachtsstube'),
  pause: 'Pause',
  hook: t('The Coal King has an army. You have a snowman.',
    'Der Kohlekönig hat eine Armee. Du hast einen Schneemann.'),
  start: t('Play', 'Spielen'),
  duel: message('duel'),
  guide: t('Drag or use the mouse or arrow keys. He throws on his own.',
    'Lenke per Finger, Maus oder Pfeiltasten. Er wirft von selbst.'),
  pad: t('Stick or D-pad to move · A to play · X to duel · Menu to pause',
    'Stick oder Steuerkreuz · A spielen · X Duell · Menü pausieren'),
  home: t('Main menu', 'Hauptmenü'),
  source: 'GitHub',
  credit: '© Patric Aeberhard',
};
for (const el of document.querySelectorAll('[data-t]')) el.textContent = copy[el.dataset.t];
if (de) {
  $('story').href = 'https://aeberhard.ai/wichteln.html#kohle';
  const link = $('language');
  link.textContent = 'EN';
  link.lang = link.hreflang = 'en';
  link.href = '?lang=en';
}
if (target) {
  $('language').href += location.hash;
  document.querySelector('.hook').textContent = t(
    'Can you beat the Coal King in under ' + seconds(target) + '?',
    'Schaffst du das Königsduell in weniger als ' + seconds(target) + '?');
  document.querySelector('.starts').classList.add('challenge');
}
function label(el, title) {
  el.title = title;
  el.setAttribute('aria-label', title);
}
label($('start'), t('Play from wave one', 'Spielen ab Welle eins'));
label($('duel'), t('Royal duel against the clock', 'Königsduell gegen die Uhr'));
label($('sound'), t('Sound', 'Ton'));
label($('full'), t('Fullscreen', 'Vollbild'));
$('sound').setAttribute('aria-pressed', String(!isMuted()));
$('sound').onclick = () => $('sound').setAttribute('aria-pressed', String(!toggleSound()));
if (document.fullscreenEnabled) {
  $('full').hidden = false;
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* The playfield also fits the viewport without fullscreen. */ }
  };
  document.addEventListener('fullscreenchange', () => {
    $('full').setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
  });
}

const canvas = $('game');
const overlay = document.querySelector('.overlay');
const focus = el => el.focus({ preventScroll: true });
let game, duel = false, loading = false;
function showRecords() {
  const a = best(false), b = best(true);
  $('best').textContent = [
    a ? t('Best ', 'Rekord ') + points(a) : '',
    b ? copy.duel + ' ' + seconds(b) : '',
  ].filter(Boolean).join(' · ');
}
showRecords();
function curtain(up) {
  $('pause').hidden = up;
  overlay.hidden = !up;
  focus(up ? $('again') : canvas);
}
function announce(wave) {
  $('status').textContent = duel ? copy.duel : message('adv_game_wave', { n: wave });
}
function result({ score, wave, won, ms }) {
  const pb = record(duel, duel ? ms : score);
  const value = duel ? seconds(best(true)) : points(best(false));
  $('sub').textContent = pb ? t('New personal best!', 'Neuer Rekord!') : duel ? copy.duel : message('adv_game_wave', { n: wave });
  $('verdict').textContent = duel ? (won ? t('Crown won!', 'Krone erobert!') : t('The king reigns.', 'Der König bleibt.')) : points(score);
  let detail;
  if (duel) {
    const hp = game.stats().boss;
    const left = Math.ceil(hp.hp * 100 / hp.max) + '%';
    detail = won ? seconds(ms) : t('King’s health left ', 'Restenergie des Königs ') + left;
    if (won && target) {
      const verdict = ms === target ? t('A tie!', 'Gleichstand!') : ms < target
        ? t('Challenge won!', 'Zeit unterboten!') : t('Target ', 'Ziel ') + seconds(target);
      detail += ' · ' + verdict;
    }
    if (!pb && best(true) && !target) detail += t(' · Best ', ' · Bestzeit ') + value;
  } else {
    detail = pb ? message('adv_game_wave', { n: wave }) : t('Best here ', 'Dein Rekord hier ') + value;
  }
  $('share').hidden = !won;
  if (won) {
    $('invite').value = location.origin + location.pathname + '#beat=' + ms;
    $('share').textContent = t('Copy challenge link', 'Duell-Link kopieren');
  }
  $('detail').textContent = detail;
  $('again').textContent = t('Play again', 'Nochmals spielen');
  $('status').textContent = [$('sub').textContent, $('verdict').textContent, detail].join('. ');
  curtain(true);
}
function paused(on) {
  if (on) {
    $('share').hidden = true;
    $('sub').textContent = duel ? copy.duel : message('adv_game_wave', { n: game.stats().wave });
    $('verdict').textContent = 'Pause';
    $('detail').textContent = duel
      ? t('Beat the king as fast as you can.', 'Besiege den König so schnell wie möglich.')
      : t('Catch the power-ups. Dodge the coal.', 'Fang die Extras. Weich der Kohle aus.');
    $('again').textContent = t('Resume', 'Weiterspielen');
  }
  curtain(on);
}
function run() {
  $('invite').hidden = $('share').hidden = true;
  curtain(false);
  game.start();
  announce(1);
}
async function launch(isDuel) {
  if (game || loading) return;
  duel = isDuel;
  loading = true;
  $('notice').textContent = t('Loading the village…', 'Das Dorf lädt …');
  $('start').disabled = $('duel').disabled = true;
  wakeSound();
  try {
    game = mount(canvas, { duel, pad, onPause: paused, onOver: result, onWave: announce });
    // No invisible enemies or missing hit targets on a slow first visit.
    await Promise.all(Object.values(img).map(asset => asset.decode()));
    $('notice').textContent = '';
    $('lobby').hidden = true;
    $('arena').hidden = false;
    document.body.classList.add('playing');
    window.scrollTo(0, 0);
    run();
    if (document.hidden || !document.hasFocus()) game.pause();
  } catch (error) {
    home();
    $('notice').textContent = t('Could not load the game. Please try again.', 'Das Dorf fehlt noch. Bitte versuche es nochmals.');
    console.error(error);
  } finally {
    loading = false;
    $('start').disabled = $('duel').disabled = false;
  }
}
function home() {
  game?.destroy();
  game = null;
  $('invite').hidden = $('share').hidden = true;
  $('arena').hidden = $('pause').hidden = true;
  document.body.classList.remove('playing');
  $('lobby').hidden = false;
  showRecords();
  focus($(duel ? 'duel' : 'start'));
}
$('start').onclick = () => launch(false);
$('duel').onclick = () => launch(true);
$('pause').onclick = () => game?.pause();
$('again').onclick = () => game.isPaused() ? game.resume() : run();
$('home').onclick = home;
$('share').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('invite').value);
    $('share').textContent = t('Link copied', 'Link kopiert');
  } catch {
    // Plain HTTP and some privacy settings disable clipboard access.
    $('invite').hidden = false;
    $('invite').select();
  }
};
window.addEventListener('blur', () => game?.pause());
window.addEventListener('pagehide', () => game?.pause());
const pad = watchPad({
  help: $('padhelp'),
  disconnect: () => game?.pause(),
  act(button) {
    if (loading) return;
    if (!game) {
      if (button !== 1) launch(button === 2);
    } else if (overlay.inert) {
      document.querySelector('.kohle-skip')?.click();
    } else if (game.running()) {
      if (button === 9 || button === 1) game.pause();
    } else if (button === 1) home();
    else if (button !== 2) $('again').click();
  },
});

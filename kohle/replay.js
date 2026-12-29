// Last 26 game frames only. The image never leaves the browser.
import { W, H, clamp } from './math.js';
import { message } from './messages.js';
const tr = key => message('encore_' + key);

export function booth(canvas, overlay, reduced) {
  const frames = [];
  let cursor = 0, elapsed = 0, raf = 0;
  const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const screen = makeCanvas(800, 1280);
  screen.setAttribute('aria-label', tr('replay'));
  screen.className = 'kohle-screen';
  screen.hidden = true;
  const actions = document.createElement('div');
  actions.className = 'kohle-actions';
  actions.hidden = true;
  const button = (key, fn) => {
    const b = document.createElement('button');
    b.className = 'ghost';
    b.type = 'button';
    b.textContent = tr(key);
    b.onclick = fn;
    return b;
  };
  const skip = button('skip', dismiss);
  skip.classList.add('kohle-skip');
  skip.hidden = true;
  const replay = button('replay', play);
  skip.addEventListener('keydown', (e) => { if (e.key === 'Escape') dismiss(); });
  const save = button('save', () => {
    const a = document.createElement('a');
    a.href = screen.toDataURL('image/png');
    a.download = 'Kohle-Alarm-2026.png';
    a.click();
  });
  actions.append(replay, save);
  overlay?.append(actions);
  overlay?.parentElement?.append(screen, skip);
  const draw = (frame, zoom, verdict) => {
    const c = screen.getContext('2d');
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.fillStyle = '#08162d';
    c.fillRect(0, 0, W, H);
    const edge = W * (1 - zoom), top = H * (1 - zoom);
    c.drawImage(frame.img, clamp(200 - zoom * frame.x, edge, 0),
      clamp(355 - zoom * frame.y, top, 0), W * zoom, H * zoom);
    const print = (str, x, y, size, colour, align = 'center') => {
      c.textAlign = align;
      c.font = '800 ' + size + 'px system-ui, sans-serif';
      c.fillStyle = colour;
      c.fillText(str, x, y, 344);
    };
    const panel = (y, h) => {
      c.fillStyle = '#071428f5';
      c.strokeStyle = '#e6bb70';
      c.lineWidth = 1.5;
      c.beginPath();
      c.roundRect(17, y, 366, h, 15);
      c.fill();
      c.stroke();
    };
    panel(18, 56);
    print('KOHLE-ALARM!   /   ' + tr('replay').toUpperCase(), 200, 53, 17, '#ffe298');
    if (!verdict) return;
    // Put the jury opposite the impact and leave the snowman in the shot.
    const y = frame.y > 363 ? 91 : 405;
    panel(y, 163);
    print(tr('jury'), 200, y + 32, 19, '#ffdb89');
    const marks = [['tech', (8 + Math.min(2, frame.wave * .35)).toFixed(1)],
      ['style', (2.1 + (frame.score % 5) * .3).toFixed(1)], ['spirit', '10.0'], ['survival', '0.0']];
    marks.forEach(([key, value], i) => {
      print(tr(key), 39, y + 63 + i * 25, 15, '#ffffff', 'left');
      print(value, 359, y + 63 + i * 25, 16, '#93efda', 'right');
    });
  };
  const newest = () => frames[(cursor + frames.length - 1) % frames.length];
  function dismiss() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (!screen.hidden && frames.length) draw(newest(), 1.22, true);
    screen.hidden = skip.hidden = true;
    if (overlay?.classList.contains('is-screening')) {
      overlay.classList.remove('is-screening');
      overlay.inert = false;
      replay.focus({ preventScroll: true });
    }
  }
  function play() {
    if (!frames.length || raf) return;
    overlay.classList.add('is-screening');
    screen.hidden = skip.hidden = false;
    overlay.inert = true;
    skip.focus({ preventScroll: true });
    const start = performance.now();
    const tick = (now) => {
      const t = (now - start) / 1000;
      const part = clamp(t / 2.65, 0, 1);
      const i = Math.floor(part * (frames.length - 1));
      const frame = frames[(cursor + i) % frames.length];
      if (t >= 4.65 || document.hidden) return dismiss();
      draw(frame, reduced ? 1 : 1 + .22 * part, part === 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function capture(s, dt, final = false) {
    if (!overlay) return;
    elapsed += dt;
    if (!final && (reduced || elapsed < 1 / 15)) return;
    elapsed %= 1 / 15;
    const frame = frames[cursor] ||= { img: makeCanvas(300, 480) };
    if (final) frame.img = makeCanvas(800, 1280);
    Object.assign(frame, { x: s.x, y: s.y, score: Math.round(s.score), wave: s.wave });
    frame.img.getContext('2d').drawImage(canvas, 0, 0, frame.img.width, frame.img.height);
    cursor = (cursor + 1) % 26;
    if (final) {
      draw(frame, 1.22, true);
      actions.hidden = false;
      replay.hidden = reduced || frames.length < 3;
      overlay.classList.add('has-kohle-photo');
    }
  }
  function reset() {
    dismiss();
    actions.hidden = true;
    overlay?.classList.remove('has-kohle-photo');
    frames.length = cursor = elapsed = 0;
  }
  return { capture, reset, destroy() { reset(); screen.remove(); skip.remove(); actions.remove(); } };
}

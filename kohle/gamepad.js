// Standard layout. Movement is integrated in the same step as the keyboard.
export function watchPad({ act, disconnect, help }) {
  const axes = { x: 0, y: 0 };
  let index = null;
  let held = [];
  function lost() {
    if (index !== null) disconnect();
    axes.x = axes.y = 0;
    held = null;
    index = null;
    help.hidden = true;
  }
  function poll() {
    requestAnimationFrame(poll);
    if (!document.hasFocus() || document.hidden) return;
    let pads;
    try { pads = navigator.getGamepads(); } catch { return; }
    const pad = index === null ? Array.from(pads).find(p => p?.mapping === 'standard') : pads[index];
    if (!pad?.connected) {
      if (index !== null) lost();
      return;
    }
    index = pad.index;
    help.hidden = false;
    const buttons = pad.buttons.map(b => b.pressed);
    if (held === null) held = buttons;
    const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    const length = Math.hypot(x, y);
    const gain = length <= .17 ? 0 : Math.min(1, (length - .17) / .83) / length;
    axes.x = Number(!!buttons[15]) - Number(!!buttons[14]) || x * gain;
    axes.y = Number(!!buttons[13]) - Number(!!buttons[12]) || y * gain;
    for (const button of [1, 9, 0, 2]) {
      if (buttons[button] && !held[button]) {
        act(button);
        break;
      }
    }
    held = buttons;
  }
  if (navigator.getGamepads) {
    window.addEventListener('blur', lost);
    window.addEventListener('gamepaddisconnected', e => { if (index === e.gamepad.index) lost(); });
    requestAnimationFrame(poll);
  }
  return axes;
}

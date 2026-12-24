// Joystick virtual (pantalla táctil o ratón), teclado y mando físico.
// Todos producen lo mismo: { steer: -1..1, throttle: -1..1, turbo: bool }.
export function createControls(els) {
  const { zone, base, knob, turboBtn } = els;
  let pid = null, cx = 0, cy = 0, x = 0, y = 0, turbo = false;
  const keys = new Set();
  const radius = () => base.offsetWidth / 2;

  const draw = () => { knob.style.transform = `translate(calc(-50% + ${x * radius() * 0.72}px), calc(-50% + ${y * radius() * 0.72}px))`; };
  const move = (e) => {
    const dx = (e.clientX - cx) / radius(), dy = (e.clientY - cy) / radius(), l = Math.max(1, Math.hypot(dx, dy));
    x = dx / l; y = dy / l; draw();
  };
  zone.addEventListener('pointerdown', (e) => {
    if (pid !== null) return;
    e.preventDefault(); pid = e.pointerId; zone.setPointerCapture(pid);
    const r = base.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    base.classList.add('on'); move(e);
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === pid) move(e); });
  const release = (e) => { if (e.pointerId !== pid) return; pid = null; x = y = 0; base.classList.remove('on'); draw(); };
  zone.addEventListener('pointerup', release); zone.addEventListener('pointercancel', release);

  const press = (v) => (e) => { e.preventDefault(); turbo = v; turboBtn.classList.toggle('on', v); };
  turboBtn.addEventListener('pointerdown', press(true));
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) turboBtn.addEventListener(ev, press(false));

  addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  const has = (...c) => c.some((k) => keys.has(k));

  return {
    reset() { pid = null; x = y = 0; turbo = false; keys.clear(); base.classList.remove('on'); turboBtn.classList.remove('on'); draw(); },
    read() {
      let steer = Math.sign(x) * Math.max(0, Math.abs(x) - 0.08) ** 1.3;
      // Basta con empujar la palanca hacia arriba para ir a fondo; hacia abajo frena.
      let throttle = pid === null ? 0 : y > 0.55 ? -(y - 0.2) : y < 0.35 ? 1 : 0.4;
      if (has('ArrowLeft', 'KeyA')) steer = -1; if (has('ArrowRight', 'KeyD')) steer = 1;
      if (has('ArrowUp', 'KeyW')) throttle = 1; if (has('ArrowDown', 'KeyS')) throttle = -1;
      let boost = turbo || has('Space', 'ShiftLeft');
      const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
      if (pad) {
        if (Math.abs(pad.axes[0]) > 0.12) steer = pad.axes[0];
        if (pad.buttons[7]?.value > 0.05) throttle = pad.buttons[7].value;
        if (pad.buttons[6]?.value > 0.05) throttle = -pad.buttons[6].value;
        boost ||= !!pad.buttons[0]?.pressed;
      }
      return { steer, throttle, turbo: boost };
    },
  };
}

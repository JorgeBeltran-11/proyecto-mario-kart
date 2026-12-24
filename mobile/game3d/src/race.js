// Simulación de la carrera. No importa three.js: es matemática pura para poder
// probarla con Node (test/race.test.mjs) sin pantalla ni GPU.
import { buildTrack, pointAt } from './tracks.js';

export const MAX_SPEED = 34, TURBO_SPEED = 42, LAPS = 3, STEP = 1 / 60;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Race {
  constructor(trackId, playerId, rivalIds, { onLap = () => {}, onFinish = () => {}, timeScale = 1 } = {}) {
    this.track = buildTrack(trackId);
    Object.assign(this, { onLap, onFinish, timeScale });
    this.countdown = 3; this.time = 0; this.lapStart = 0; this.laps = []; this.finished = false;
    this.input = { steer: 0, throttle: 0, turbo: false };
    const start = (slot) => ({ dist: -8 - slot * 6, off: slot % 2 ? 2.6 : -2.6 });
    const g = start(5), p = pointAt(this.track, g.dist, g.off);
    this.player = { id: playerId, ...g, x: p.x, z: p.z, y: p.y, heading: Math.atan2(p.tx, p.tz), vx: 0, vz: 0, speed: 0, steer: 0, turbo: 0.35, boosting: false, slip: 0, rough: false };
    this.rivals = rivalIds.map((id, i) => ({
      id, ...start(i), lane: start(i).off, steer: 0, speed: 0, boosting: false,
      top: 32.6 - i * 0.55, phase: i * 1.7,
    }));
    this.rivals.forEach((r) => this.placeRival(r));
    // Cristales que recargan el turbo: grupos de 3 repartidos por la pista.
    this.crystals = [];
    for (let d = 110, i = 0; d < this.track.L - 60; d += 120, i++) {
      const off = [-0.5, 0.45, 0][i % 3] * this.track.width;
      for (let k = 0; k < 3; k++) this.crystals.push({ ...pointAt(this.track, d + k * 6, off), wait: 0 });
    }
  }

  get lapMs() { return Math.round((this.time - this.lapStart) * 1000 * this.timeScale); }
  get lapNumber() { return Math.min(LAPS, this.laps.length + 1); }
  get running() { return this.countdown <= 0 && !this.finished; }
  get position() { return 1 + this.rivals.filter((r) => r.dist > this.player.dist).length; }

  update(dt) {
    if (this.countdown > 0) { this.countdown -= dt; return; }
    this.time += dt;
    this.updatePlayer(dt);
    this.rivals.forEach((r) => this.updateRival(r, dt));
    this.collide();
    this.crystals.forEach((c) => {
      c.wait -= dt;
      if (c.wait <= 0 && Math.hypot(c.x - this.player.x, c.z - this.player.z) < 2.1) {
        c.wait = 12; this.player.turbo = Math.min(1, this.player.turbo + 0.12);
      }
    });
    // La vuelta se mide con la distancia recorrida SOBRE la pista: no vale atajar
    // ni cruzar la meta marcha atrás.
    if (!this.finished && this.player.dist >= this.track.L * (this.laps.length + 1)) this.registerLap('finish');
  }

  /** Cierra la vuelta en curso (meta o botón "Registrar vuelta") y empieza otra. */
  registerLap(source) {
    if (!this.running) return null;
    const lap = { lapMs: this.lapMs, source };
    if (source === 'finish') {
      this.laps.push(lap.lapMs);
      lap.lap = this.laps.length;
    }
    this.lapStart = this.time;
    this.onLap(lap);
    if (this.laps.length >= LAPS) { this.finished = true; this.finalPosition = this.position; this.onFinish(); }
    return lap;
  }

  updatePlayer(dt) {
    const p = this.player, t = this.track;
    const inp = this.finished ? { steer: 0, throttle: -0.4, turbo: false } : this.input;
    p.steer += (clamp(inp.steer, -1, 1) - p.steer) * Math.min(1, dt * 9);

    let fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    let fwd = p.vx * fx + p.vz * fz;
    p.boosting = inp.turbo && p.turbo > 0 && inp.throttle >= 0;
    if (p.boosting) p.turbo = Math.max(0, p.turbo - dt * 0.4);
    const top = (p.boosting ? TURBO_SPEED : MAX_SPEED) * (p.rough ? 0.6 : 1);
    const gas = p.boosting ? 1 : clamp(inp.throttle, -1, 1);
    if (gas > 0 && fwd < top * gas) fwd = Math.min(top * gas, fwd + (p.boosting ? 24 : 13) * dt);
    else if (gas < 0) fwd = Math.max(-6, fwd + gas * 26 * dt);
    else fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), (fwd > top ? 14 : 5) * dt);

    // Girar a la derecha reduce el ángulo (Y hacia arriba, +Z adelante).
    p.heading -= p.steer * 1.55 * clamp(fwd / 9, -1, 1) * (1 - 0.3 * clamp(fwd / TURBO_SPEED, 0, 1)) * dt;

    // Hielo: la velocidad lateral no desaparece de golpe, se disipa según el agarre.
    let side = p.vx * fz - p.vz * fx;
    side *= Math.exp(-t.def.grip * dt);
    p.vx = fx * fwd + fz * side; p.vz = fz * fwd - fx * side;
    p.slip = side; p.speed = Math.hypot(p.vx, p.vz) * Math.sign(fwd || 1);
    p.x += p.vx * dt; p.z += p.vz * dt;
    this.project(p);

    p.rough = Math.abs(p.off) > t.width - 0.8;
    const limit = t.width + 1.6;
    if (Math.abs(p.off) > limit) { // muro de nieve: devuelve a la pista y frena
      const c = pointAt(t, p.dist), sgn = Math.sign(p.off), nx = c.tz * sgn, nz = -c.tx * sgn;
      const over = Math.abs(p.off) - limit; p.x -= nx * over; p.z -= nz * over; p.off = limit * sgn;
      const out = p.vx * nx + p.vz * nz;
      if (out > 0) { p.vx -= nx * out * 1.25; p.vz -= nz * out * 1.25; const drag = Math.exp(-1.2 * dt); p.vx *= drag; p.vz *= drag; }
    }
  }

  /** Actualiza `dist` y `off` buscando solo cerca de la última posición conocida. */
  project(p) {
    const { s, N, ds, L } = this.track, base = Math.round(p.dist / ds);
    let best = Infinity, bi = 0;
    for (let k = -6; k <= 6; k++) {
      const a = s[(((base + k) % N) + N) % N], d = (a.x - p.x) ** 2 + (a.z - p.z) ** 2;
      if (d < best) { best = d; bi = base + k; }
    }
    const a = s[((bi % N) + N) % N], dx = p.x - a.x, dz = p.z - a.z;
    p.dist = bi * ds + clamp(dx * a.tx + dz * a.tz, -ds, ds);
    p.off = dx * a.tz - dz * a.tx;
    const c = pointAt(this.track, p.dist);
    p.y = c.y; p.slope = c.slope;
    p.wrongWay = Math.sin(p.heading) * c.tx + Math.cos(p.heading) * c.tz < -0.3;
  }

  updateRival(r, dt) {
    const ahead = pointAt(this.track, r.dist + 14), gap = this.player.dist - r.dist;
    // Goma suave: los rivales aflojan o aprietan un poco para que haya carrera.
    const target = Math.min(r.top * (1 + clamp(gap / 900, -0.07, 0.07)), Math.sqrt(17 / Math.max(0.004, Math.abs(ahead.k))));
    r.speed += clamp(target - r.speed, -18 * dt, 10 * dt);
    r.dist += r.speed * dt;
    const line = -Math.sign(ahead.k) * Math.min(1, Math.abs(ahead.k) * 40) * 2; // traza por el interior
    const want = clamp(r.lane * 0.8 - line + Math.sin(this.time * 0.3 + r.phase) * 1.6, 1.5 - this.track.width, this.track.width - 1.5);
    r.off += clamp(want - r.off, -2.5 * dt, 2.5 * dt);
    r.steer = clamp(-ahead.k * 22, -1, 1);
    this.placeRival(r);
  }

  placeRival(r) {
    const c = pointAt(this.track, r.dist, r.off);
    Object.assign(r, { x: c.x, y: c.y, z: c.z, slope: c.slope, heading: Math.atan2(c.tx, c.tz) });
  }

  collide() {
    const p = this.player;
    for (const r of this.rivals) {
      const dx = p.x - r.x, dz = p.z - r.z, d = Math.hypot(dx, dz);
      if (d < 1.9 && d > 0.01) {
        const push = 1.9 - d; p.x += (dx / d) * push; p.z += (dz / d) * push;
        p.vx += (dx / d) * 1.5; p.vz += (dz / d) * 1.5;
        r.off = clamp(r.off - Math.sign(p.off - r.off) * push, 1.5 - this.track.width, this.track.width - 1.5);
      }
    }
  }
}

/** Conductor automático: usa los mismos mandos que el joystick (para pruebas). */
export function autopilot(race) {
  const p = race.player, t = pointAt(race.track, p.dist + 8 + Math.abs(p.speed) * 0.45);
  let e = Math.atan2(t.x - p.x, t.z - p.z) - p.heading;
  e = Math.atan2(Math.sin(e), Math.cos(e));
  let k = 0;
  for (let d = 5; d < 50; d += 5) k = Math.max(k, Math.abs(pointAt(race.track, p.dist + d).k));
  const safe = Math.sqrt(19 / Math.max(0.004, k));
  return { steer: clamp(-e * 2.6, -1, 1), throttle: p.speed > safe + 2 ? -0.6 : 1, turbo: k < 0.012 && p.turbo > 0.2 };
}

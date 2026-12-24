// Motor 3D del juego (three.js). Vive dentro de un WebView de Flutter.
//
// Contrato con Flutter (lib/ui/game_view.dart):
//   Flutter → juego : window.Game.preview / start / registerLap / stop / setPaused
//   juego → Flutter : GameBridge.postMessage(JSON) con { type: ready | lap | finished }
// El juego NO guarda ni envía vueltas: solo informa el tiempo. Guardar en SQLite y
// sincronizar es responsabilidad de Flutter (lib/data).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Race, STEP, LAPS, TURBO_SPEED, autopilot } from './race.js';
import { buildTrack } from './tracks.js';
import { buildWorld } from './world.js';
import { createControls } from './controls.js';
import nova from '../../assets/models/sled_nova.glb';
import brix from '../../assets/models/sled_brix.glb';
import tico from '../../assets/models/sled_tico.glb';
import mara from '../../assets/models/sled_mara.glb';
import pola from '../../assets/models/sled_pola.glb';
import kilo from '../../assets/models/sled_kilo.glb';

const GLB = { nova, brix, tico, mara, pola, kilo };
const COLORS = { nova: '#ff7a1a', brix: '#d81b1b', tico: '#1a9af2', mara: '#33bf4d', pola: '#8e5be8', kilo: '#ffc21a' };
const $ = (id) => document.getElementById(id);
const send = (msg) => (window.GameBridge ? window.GameBridge.postMessage(JSON.stringify(msg)) : console.log('[bridge]', JSON.stringify(msg)));
const fmt = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.3, 700);
const controls = createControls({ zone: $('stick-zone'), base: $('stick'), knob: $('knob'), turboBtn: $('turbo') });

let world = null, race = null, sleds = {}, mode = 'idle', paused = false, time = 0, acc = 0, auto = false, fov = 62;
const spray = makeSpray();

function resize() {
  const w = innerWidth, h = innerHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

async function loadSleds() {
  const loader = new GLTFLoader();
  await Promise.all(Object.entries(GLB).map(async ([id, bytes]) => {
    const { scene: model } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.add(model); g.pilot = model.getObjectByName('pilot'); g.visible = false;
    sleds[id] = g; scene.add(g);
  }));
}

function setRace(driver, track, options) {
  if (!world || race?.track.id !== track) {
    if (world) { scene.remove(world.root); world.dispose(); }
    world = buildWorld(buildTrack(track)); scene.add(world.root); scene.fog = world.fog;
  }
  race = new Race(track, driver, Object.keys(GLB).filter((d) => d !== driver), options);
  controls.reset(); acc = 0; drawMap();
}

const Game = {
  /** Escaparate: el trineo elegido gira en la salida del circuito elegido. */
  preview(driver, track) {
    setRace(driver, track); mode = 'preview';
    document.body.className = 'preview';
  },
  start(driver, track, timeScale = 1) {
    setRace(driver, track, {
      timeScale,
      onLap: (lap) => { toast(lap.source === 'finish' ? `Vuelta ${lap.lap}: ${fmt(lap.lapMs)}` : `Registrada: ${fmt(lap.lapMs)}`); send({ type: 'lap', ...lap }); },
      onFinish: () => { showResult(); send({ type: 'finished', position: race.finalPosition }); },
    });
    mode = 'race'; document.body.className = 'race'; $('scale').textContent = timeScale > 1 ? `cronómetro ×${timeScale}` : '';
    placeCamera(1);
  },
  registerLap() { return mode === 'race' ? race.registerLap('manual') : null; },
  stop() { Game.preview(race.player.id, race.track.id); },
  setPaused(v) { paused = v; controls.reset(); },
  // Solo para pruebas automáticas.
  debug: { auto: (v) => { auto = v; }, advance(sec) { for (let t = 0; t < sec; t += STEP) tick(STEP); placeCamera(1); }, get race() { return race; }, get info() { return renderer.info.render; }, read: () => controls.read() },
};
window.Game = Game;

function tick(dt) { race.input = auto ? autopilot(race) : controls.read(); race.update(dt); }

function pose(id, r, dt) {
  const g = sleds[id]; g.visible = true;
  g.position.set(r.x, r.y + 0.02, r.z);
  const steer = r.steer ?? 0, slip = r.slip ?? 0;
  g.rotation.set(-Math.atan(r.slope ?? 0), r.heading, steer * 0.1);
  if (g.pilot) { g.pilot.rotation.z = steer * 0.28; g.pilot.rotation.x = r.boosting ? 0.18 : 0; }
  if (r.rough) g.position.y += Math.abs(Math.sin(time * 34)) * 0.07;
  if (dt && (Math.abs(slip) > 3 || r.rough || r.boosting) && Math.abs(r.speed) > 6) for (const s of [-1, 1]) spray.emit(r, s, r.boosting);
}

const look = new THREE.Vector3(), focus = new THREE.Vector3();
function placeCamera(k) {
  const p = race.player; focus.set(p.x, p.y, p.z);
  if (mode === 'preview') {
    const a = p.heading + 0.7 + time * 0.35, d = camera.aspect < 1 ? 6.2 : 4.9;
    camera.position.set(p.x + Math.sin(a) * d, p.y + 2.1, p.z + Math.cos(a) * d); camera.lookAt(p.x, p.y + 0.85, p.z); setFov(50); return;
  }
  const tall = camera.aspect < 1, back = tall ? 7.4 : 6.2, up = tall ? 3.7 : 3;
  // La cámara mira entre el morro y la dirección real de avance: así se nota el derrape.
  const h = p.heading - Math.atan2(p.slip, Math.max(8, p.speed)) * 0.35, fx = Math.sin(h), fz = Math.cos(h);
  camera.position.lerp(new THREE.Vector3(p.x - fx * back, p.y + up - (p.slope ?? 0) * back, p.z - fz * back), k);
  look.lerp(new THREE.Vector3(p.x + fx * 7, p.y + 1.1 + (p.slope ?? 0) * 7, p.z + fz * 7), Math.min(1, k * 1.3)); camera.lookAt(look);
  setFov((tall ? 70 : 60) + (Math.max(0, p.speed) / TURBO_SPEED) * 12);
}
function setFov(v) { fov += (v - fov) * 0.1; if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); } }

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (paused || !race || mode === 'idle') return;
  time += dt;
  if (mode === 'race') { acc += dt; while (acc >= STEP) { tick(STEP); acc -= STEP; } }
  pose(race.player.id, race.player, mode === 'race' ? dt : 0);
  race.rivals.forEach((r) => pose(r.id, r, mode === 'race' ? dt : 0));
  if (mode === 'preview') race.rivals.forEach((r) => { sleds[r.id].visible = false; });
  placeCamera(1 - Math.exp(-9 * dt));
  spray.update(dt); world.update(time, dt, camera, focus, race);
  if (mode === 'race') hud();
  renderer.render(scene, camera);
}

// ------------------------------------------------------------------ nieve levantada
function dot() { // disco difuminado para que las partículas no se vean cuadradas
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 2, 16, 16, 16);
  r.addColorStop(0, '#fff'); r.addColorStop(0.5, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
function makeSpray() {
  const N = 260, pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), vel = Array.from({ length: N }, () => [0, 0, 0, 0]); let i = 0;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ map: dot(), size: 0.5, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false })); m.frustumCulled = false; scene.add(m);
  return {
    emit(r, side, hot) {
      const fx = Math.sin(r.heading), fz = Math.cos(r.heading); i = (i + 1) % N;
      pos.set([r.x - fx * 1.3 + fz * side * 0.6, r.y + 0.15, r.z - fz * 1.3 - fx * side * 0.6], i * 3);
      col.set(hot ? [1, 0.55 + Math.random() * 0.3, 0.1] : [0.95, 0.98, 1], i * 3);
      vel[i] = [fz * side * 2 - fx * 2 + Math.random() - 0.5, 1.6 + Math.random() * 1.8, -fx * side * 2 - fz * 2 + Math.random() - 0.5, 0.6];
    },
    update(dt) {
      for (let k = 0; k < N; k++) { const v = vel[k]; if (v[3] <= 0) continue; v[3] -= dt; if (v[3] <= 0) { pos[k * 3 + 1] = -999; continue; } v[1] -= 6 * dt; for (let a = 0; a < 3; a++) pos[k * 3 + a] += v[a] * dt; }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ HUD
let mapFit, toastT, lastText = {};
const set = (id, v) => { if (lastText[id] !== v) { lastText[id] = v; $(id).textContent = v; } };
function hud() {
  const p = race.player, best = race.laps.length ? Math.min(...race.laps) : null;
  set('time', fmt(race.running ? race.lapMs : 0));
  set('lap', `${race.lapNumber}/${LAPS}`); set('pos', `${race.finished ? race.finalPosition : race.position}º`);
  set('speed', String(Math.round(Math.max(0, p.speed) * 3.6))); set('best', best ? `mejor ${fmt(best)}` : '');
  $('charge').style.transform = `scaleX(${p.turbo.toFixed(3)})`;
  $('turbo').classList.toggle('ready', p.turbo > 0.12);
  const c = Math.ceil(race.countdown);
  set('big', c > 0 ? String(c) : race.time < 0.8 ? '¡YA!' : p.wrongWay && race.running && Math.abs(p.speed) > 3 ? 'SENTIDO CONTRARIO' : '');
  $('big').classList.toggle('small', c <= 0 && race.time > 0.8);
  dots();
}
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2600); }
function showResult() {
  $('result-title').textContent = `Llegaste ${race.finalPosition}º`;
  $('result-laps').replaceChildren(...race.laps.map((ms, i) => { const li = document.createElement('li'); li.textContent = `Vuelta ${i + 1}  ${fmt(ms)}`; if (ms === Math.min(...race.laps)) li.className = 'best'; return li; }));
  document.body.classList.add('done');
}
const mapBg = document.createElement('canvas');
function drawMap() {
  const cv = $('map'), S = (cv.width = cv.height = mapBg.width = mapBg.height = 220), s = race.track.s;
  const xs = s.map((p) => p.x), zs = s.map((p) => p.z), ax = Math.min(...xs), az = Math.min(...zs), W = Math.max(...xs) - ax, H = Math.max(...zs) - az, k = (S - 36) / Math.max(W, H);
  // X se invierte: visto desde arriba con +Z hacia arriba, +X queda a la izquierda.
  mapFit = (p) => [S / 2 - (p.x - ax - W / 2) * k, S / 2 - (p.z - az - H / 2) * k];
  const c = mapBg.getContext('2d'); c.clearRect(0, 0, S, S); c.lineJoin = 'round'; c.beginPath();
  s.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...mapFit(p))); c.closePath();
  c.lineWidth = 15; c.strokeStyle = 'rgba(8,16,32,.65)'; c.stroke(); c.lineWidth = 8; c.strokeStyle = '#fff'; c.stroke();
  const [x, y] = mapFit(s[0]); c.fillStyle = '#d81b2b'; c.fillRect(x - 7, y - 7, 14, 14);
}
function dots() {
  const c = $('map').getContext('2d'); c.clearRect(0, 0, 220, 220); c.drawImage(mapBg, 0, 0);
  for (const r of [...race.rivals, race.player]) { const me = r === race.player; c.beginPath(); c.arc(...mapFit(r), me ? 11 : 7, 0, 7); c.fillStyle = COLORS[r.id]; c.fill(); c.lineWidth = me ? 4 : 2; c.strokeStyle = me ? '#fff' : '#0a1428'; c.stroke(); }
}

loadSleds().then(() => {
  // Navegador sin Flutter: ?driver=nova&track=paramo_helado&start=1 permite probar el juego solo.
  const q = new URLSearchParams(location.search);
  if (!window.GameBridge) q.get('start') ? Game.start(q.get('driver') ?? 'nova', q.get('track') ?? 'paramo_helado', +(q.get('scale') ?? 1)) : Game.preview(q.get('driver') ?? 'nova', q.get('track') ?? 'paramo_helado');
  requestAnimationFrame(frame);
  send({ type: 'ready' });
});

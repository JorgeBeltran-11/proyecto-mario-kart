// Los 5 circuitos: forma (puntos de control x, z, altura), longitud y ambiente.
// Los ids coinciden con lib/domain/catalog.dart y con el track_id del backend.
//
// La forma se escala hasta medir `length` metros. Con la velocidad máxima posible
// (42 m/s con turbo permanente) 1700 m son 40,5 s: una vuelta honesta nunca baja del
// mínimo de 40 000 ms que exige el backend.
export const TRACKS = {
  paramo_helado: {
    name: 'Páramo Helado', length: 1720, width: 9, grip: 2.6,
    points: [[0,0,0],[60,-6,0],[112,8,3],[132,48,6],[104,80,5],[62,72,2],[30,96,0],[-20,102,3],[-62,78,6],[-52,42,4],[-74,12,1],[-42,-6,0]],
    sky: ['#5fa8e8', '#dff0fb'], fog: 0xd5e8f5, near: 90, far: 480,
    snow: 0xf4f9ff, road: 0xbfdcf0, edge: 0xd8452e, sun: 0xfff1d8, sunPower: 2.6, ambient: 1.5,
    props: 'pines', flakes: 0xffffff,
  },
  volcan_cuyabeno: {
    name: 'Volcán Cuyabeno', length: 1860, width: 8.5, grip: 2.8,
    points: [[0,0,0],[48,6,3],[92,-14,8],[132,8,12],[126,58,14],[88,62,10],[70,98,6],[24,112,4],[-14,84,7],[-54,96,9],[-86,62,5],[-70,20,2],[-40,2,0]],
    sky: ['#2b1a35', '#e0673a'], fog: 0x8a4a42, near: 70, far: 430,
    snow: 0xb9b2c0, road: 0x6f7796, edge: 0xffa02e, sun: 0xffc79c, sunPower: 2.1, ambient: 1.4,
    props: 'lava', flakes: 0xffb070,
  },
  bahia_neon: {
    name: 'Bahía de Neón', length: 1780, width: 9, grip: 2.4,
    points: [[0,0,0],[70,0,0],[128,4,0],[140,40,2],[108,58,4],[112,96,4],[70,112,2],[40,84,0],[4,78,0],[-22,108,2],[-68,98,3],[-78,54,1],[-60,10,0]],
    sky: ['#070b24', '#33246b'], fog: 0x1c1a4a, near: 70, far: 420,
    snow: 0x8a94d0, road: 0x4a5cab, edge: 0x20e6e0, sun: 0xc3cdff, sunPower: 1.7, ambient: 2.2,
    props: 'neon', flakes: 0xc8d4ff,
  },
  mercado_flotante: {
    name: 'Mercado Flotante', length: 1700, width: 7.5, grip: 2.9,
    points: [[0,0,0],[52,-4,0],[84,18,2],[122,14,3],[140,52,2],[110,84,0],[74,74,0],[46,104,2],[4,96,4],[-16,64,3],[-54,72,1],[-78,40,0],[-46,6,0]],
    sky: ['#e58a5e', '#ffe2b4'], fog: 0xf3cfa8, near: 85, far: 460,
    snow: 0xfff0e2, road: 0xa9cfd8, edge: 0x7a3b22, sun: 0xffd09a, sunPower: 2.7, ambient: 1.3,
    props: 'market', flakes: 0xffffff,
  },
  glaciar_aurora: {
    name: 'Glaciar Aurora', length: 1950, width: 8, grip: 2.1,
    points: [[0,0,0],[40,-12,2],[86,-4,8],[118,-26,14],[156,2,16],[148,52,11],[106,58,8],[96,100,5],[48,108,7],[26,72,10],[-14,82,8],[-40,116,4],[-84,92,2],[-82,42,0],[-44,14,0]],
    sky: ['#04121f', '#12505a'], fog: 0x0f3a48, near: 80, far: 460,
    snow: 0x9fd0dc, road: 0x4f9fc0, edge: 0xb7fff0, sun: 0xbff5ff, sunPower: 1.7, ambient: 1.6,
    props: 'ice', flakes: 0xd8fff6,
  },
};

const catmull = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** Convierte los puntos de control en muestras equidistantes (una cada ~3 m). */
export function buildTrack(id) {
  const def = TRACKS[id] ?? TRACKS.paramo_helado;
  const P = def.points, n = P.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 40; k++) {
      const t = k / 40, q = [P[(i + n - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]];
      raw.push([0, 1, 2].map((c) => catmull(q[0][c], q[1][c], q[2][c], q[3][c], t)));
    }
  }
  const cum = [0];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i], b = raw[(i + 1) % raw.length];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const scale = def.length / cum[raw.length];
  const N = Math.round(def.length / 3), ds = def.length / N;
  const s = [];
  for (let i = 0, j = 0; i < N; i++) {
    const target = (i * ds) / scale;
    while (cum[j + 1] < target) j++;
    const f = (target - cum[j]) / (cum[j + 1] - cum[j]);
    const a = raw[j], b = raw[(j + 1) % raw.length];
    s.push({ x: (a[0] + (b[0] - a[0]) * f) * scale, z: (a[1] + (b[1] - a[1]) * f) * scale, y: a[2] + (b[2] - a[2]) * f });
  }
  for (let i = 0; i < N; i++) {
    const a = s[(i + N - 1) % N], b = s[(i + 1) % N], l = Math.hypot(b.x - a.x, b.z - a.z);
    s[i].tx = (b.x - a.x) / l; s[i].tz = (b.z - a.z) / l;
    s[i].slope = (b.y - a.y) / l;
  }
  for (let i = 0; i < N; i++) { // curvatura con signo (1/radio)
    const a = s[(i + N - 2) % N], b = s[(i + 2) % N];
    s[i].k = Math.asin(Math.max(-1, Math.min(1, a.tz * b.tx - a.tx * b.tz))) / (4 * ds);
  }
  return { id, def, s, N, ds, L: def.length, width: def.width };
}

/** Punto a `dist` metros de la salida, desplazado `off` metros hacia la izquierda. */
export function pointAt(track, dist, off = 0) {
  const u = ((((dist % track.L) + track.L) % track.L) / track.ds), i = Math.floor(u) % track.N, f = u - Math.floor(u);
  const a = track.s[i], b = track.s[(i + 1) % track.N], m = (p) => a[p] + (b[p] - a[p]) * f;
  const tx = m('tx'), tz = m('tz');
  // izquierda = arriba × adelante = (tz, 0, -tx)
  return { x: m('x') + tz * off, z: m('z') - tx * off, y: m('y'), tx, tz, slope: m('slope'), k: m('k') };
}

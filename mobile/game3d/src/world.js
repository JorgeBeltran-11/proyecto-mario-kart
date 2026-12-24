// Construye el escenario 3D de un circuito: cielo, terreno, pista, adornos y nieve.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pointAt } from './tracks.js';

function rng(seed) { // aleatorio reproducible: el circuito se ve siempre igual
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const RED = 0xc81e2b, WHITE = 0xffffff, GOLD = 0xffb52e;
const BULBS = [0xff3b30, 0xffc02e, 0x37d15c, 0x3f8cff];

/** Une piezas de geometría pintando cada una con su color por vértice. */
function paint(parts) {
  return mergeGeometries(parts.map(([geo, color, m]) => {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g = g.applyMatrix4(m);
    const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.deleteAttribute('uv');
    return g;
  }));
}
const at = (x, y, z, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));

function pine(leaf, snow, decorated) {
  const p = [[new THREE.CylinderGeometry(0.25, 0.32, 1.2, 6), 0x5a3820, at(0, 0.6, 0)]];
  for (let k = 0; k < 4; k++) {
    const r = 2.1 - k * 0.45, y = 1.7 + k * 1.15;
    p.push([new THREE.ConeGeometry(r, 1.9, 9), leaf, at(0, y, 0)], [new THREE.ConeGeometry(r * 0.74, 1.25, 9), snow, at(0, y + 0.42, 0)]);
  }
  if (decorated) {
    for (let k = 0; k < 16; k++) {
      const a = k * 2.4, t = k / 16, r = 2.05 - 1.55 * t;
      p.push([new THREE.OctahedronGeometry(0.2), BULBS[k % 4], at(Math.cos(a) * r, 1.0 + 4 * t, Math.sin(a) * r)]);
    }
    p.push([new THREE.OctahedronGeometry(0.42), GOLD, at(0, 6.4, 0)]);
  }
  return paint(p);
}

const PROPS = {
  pines: () => [pine(0x1d6b3c, 0xf6fbff, false), pine(0x15592f, 0xf6fbff, true), snowman()],
  lava: () => [pine(0x4a2f33, 0xa79ba4, false), rock(0x3b2f38, 0xff6a1f), pine(0x3d3a2c, 0xa79ba4, true)],
  neon: () => [tower(0x1b2150, [0x20e6e0, 0xff4fa3, 0xffc02e], 13), tower(0x261a52, [0xff4fa3, 0x7a6bff, 0x37d15c], 8), pine(0x12695f, 0x9fb0ff, true)],
  market: () => [stall(RED, WHITE), stall(0x1f7a4a, 0xffe9bf), pine(0x24703f, 0xfff4e8, true)],
  ice: () => [spikes(0x8fe3f2), spikes(0x5fb7dd), pine(0x1b6d6a, 0xd6fbff, true)],
};
function snowman() {
  const s = (r) => new THREE.IcosahedronGeometry(r, 2);
  return paint([[s(1.3), WHITE, at(0, 1.1, 0)], [s(0.95), WHITE, at(0, 2.8, 0)], [s(0.68), WHITE, at(0, 4.1, 0)],
    [new THREE.CylinderGeometry(0.85, 0.85, 0.1, 14), 0x20232b, at(0, 4.6, 0)], [new THREE.CylinderGeometry(0.55, 0.55, 0.8, 14), 0x20232b, at(0, 5, 0)],
    [new THREE.CylinderGeometry(0.57, 0.57, 0.2, 14), RED, at(0, 4.75, 0)], [new THREE.TorusGeometry(0.66, 0.17, 6, 14).rotateX(Math.PI / 2), RED, at(0, 3.55, 0)],
    [new THREE.ConeGeometry(0.14, 0.8, 7).rotateX(Math.PI / 2), 0xff7a1a, at(0, 4.1, 0.9)],
    ...[-0.24, 0.24].map((x) => [s(0.09), 0x20232b, at(x, 4.3, 0.6)])]);
}
function rock(stone, hot) {
  return paint([[new THREE.DodecahedronGeometry(1.7), stone, at(0, 0.9, 0, 1, 0.8, 1.2)], [new THREE.DodecahedronGeometry(0.9), stone, at(1.6, 0.4, 0.8)],
    [new THREE.OctahedronGeometry(0.8), hot, at(-0.7, 1.9, 0.3, 0.6, 1.4, 0.6)], [new THREE.OctahedronGeometry(0.5), hot, at(1.2, 1.1, 1.2, 0.6, 1.5, 0.6)]]);
}
function tower(wall, neon, h) {
  const p = [[new THREE.BoxGeometry(5, h, 5), wall, at(0, h / 2, 0)], [new THREE.BoxGeometry(5.4, 0.5, 5.4), 0xe8eeff, at(0, h + 0.2, 0)]];
  for (let y = 1.6, i = 0; y < h - 0.6; y += 1.7, i++) p.push([new THREE.BoxGeometry(i % 2 ? 5.15 : 3.4, 0.35, 5.15), neon[i % 3], at(0, y, 0)], [new THREE.BoxGeometry(5.15, 0.35, i % 2 ? 1.2 : 3.4), neon[(i + 1) % 3], at(0, y, 0)]);
  return paint(p);
}
function stall(a, b) {
  const p = [[new THREE.BoxGeometry(4.4, 1.3, 2.4), 0x8a5a35, at(0, 0.65, 0)], [new THREE.BoxGeometry(4.6, 0.15, 2.7), 0xc58b56, at(0, 1.35, 0)]];
  for (const x of [-2.1, 2.1]) for (const z of [-1.1, 1.1]) p.push([new THREE.BoxGeometry(0.14, 3.2, 0.14), 0x5e3b22, at(x, 1.6, z)]);
  for (let i = 0; i < 6; i++) p.push([new THREE.BoxGeometry(0.82, 0.16, 3.4), i % 2 ? a : b, at(-2.05 + i * 0.82, 3.3, 0)]);
  p.push([new THREE.BoxGeometry(5, 0.22, 2.2), WHITE, at(0, 3.5, 0)]);
  for (let i = 0; i < 7; i++) for (const z of [-1.75, 1.75]) p.push([new THREE.IcosahedronGeometry(0.17, 0), BULBS[i % 4], at(-2.1 + i * 0.7, 3.05, z)]);
  for (let i = 0; i < 5; i++) p.push([new THREE.BoxGeometry(0.5, 0.5, 0.5), [RED, 0x1f7a4a, GOLD][i % 3], at(-1.6 + i * 0.8, 1.7, 0.3)]);
  return paint(p);
}
function spikes(c) {
  return paint([[0, 0, 6.5, 1], [1.4, 0.5, 4, 0.8], [-1.2, 0.8, 4.6, 0.8], [0.3, -1.3, 3, 0.7]].map(([x, z, h, r], i) =>
    [new THREE.ConeGeometry(r, h, 5), i % 2 ? 0xd9fbff : c, at(x, h / 2 - 0.2, z)]));
}

export function buildWorld(track) {
  const { def, s, N, L, width: w } = track;
  const root = new THREE.Group(), rand = rng(track.id.length * 977 + def.length);
  const fog = new THREE.Fog(def.fog, def.near, def.far);

  // --- luces
  const sun = new THREE.DirectionalLight(def.sun, def.sunPower);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 130 });
  root.add(sun, sun.target, new THREE.HemisphereLight(new THREE.Color(def.sky[1]).lerp(new THREE.Color(WHITE), 0.45), new THREE.Color(def.snow).multiplyScalar(0.7), def.ambient));

  // --- cielo (sigue a la cámara)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(560, 24, 14), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new THREE.Color(def.sky[0]) }, b: { value: new THREE.Color(def.sky[1]) }, f: { value: new THREE.Color(def.fog) }, t: { value: 0 }, aurora: { value: def.props === 'ice' ? 1 : 0 }, night: { value: def.props === 'neon' || def.props === 'ice' ? 1 : 0 } },
    vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 a,b,f; uniform float t,aurora,night;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); }
      void main(){ vec3 n=normalize(d); float y=max(n.y,0.); vec3 c=mix(b,a,smoothstep(.05,.6,y)); c=mix(f,c,smoothstep(0.,.14,n.y));
        vec3 g=n*150.; c+=night*step(.9975,h(floor(g)))*smoothstep(.6,.2,length(fract(g)-.5))*smoothstep(.1,.35,y);
        float ang=atan(n.x,n.z); float band=.36+.09*sin(ang*3.+t*.15)+.04*sin(ang*7.-t*.2);
        float ray=.6+.4*sin(ang*46.+3.*sin(ang*5.+t*.3)); float g1=smoothstep(band-.03,band,y)*exp(-(y-band)*7.);
        c+=aurora*g1*ray*mix(vec3(.15,1.,.6),vec3(.55,.3,1.),clamp((y-band)*3.5,0.,1.));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1; sky.frustumCulled = false; root.add(sky);

  // --- terreno: a la altura de la pista cerca de ella y con colinas lejos
  const xs = s.map((p) => p.x), zs = s.map((p) => p.z), M = 170;
  const x0 = Math.min(...xs) - M, x1 = Math.max(...xs) + M, z0 = Math.min(...zs) - M, z1 = Math.max(...zs) + M;
  const near = (x, z) => { let b = Infinity, bi = 0; for (let i = 0; i < N; i += 2) { const d = (s[i].x - x) ** 2 + (s[i].z - z) ** 2; if (d < b) { b = d; bi = i; } } return [Math.sqrt(b), s[bi].y]; };
  const hills = (x, z) => 7 + 6 * Math.sin(x * 0.021 + 1) * Math.cos(z * 0.024) + 3 * Math.sin(x * 0.06 + z * 0.045);
  const height = (x, z) => { const [d, y] = near(x, z), k = THREE.MathUtils.smoothstep(d, w + 6, w + 75); return (y - 0.75) * (1 - k) + hills(x, z) * k; };
  const G = 120, tp = [], ti = [];
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const x = x0 + ((x1 - x0) * i) / G, z = z0 + ((z1 - z0) * j) / G; tp.push(x, height(x, z), z); }
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1; ti.push(a, c, b, b, c, d); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti); tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, lambert(def.snow)); terrain.receiveShadow = true; root.add(terrain);

  // --- pista: hielo pulido con taludes de nieve y borde de caramelo
  const strip = (cols, colorOf, mat) => {
    const pos = [], col = [], idx = [], n = cols.length, c = new THREE.Color();
    for (let i = 0; i <= N; i++) {
      const p = s[i % N];
      cols.forEach(([o, y], k) => { pos.push(p.x + p.tz * o, p.y + y, p.z - p.tx * o); c.set(colorOf(k, i)); col.push(c.r, c.g, c.b); });
      if (i < N) for (let k = 0; k < n - 1; k++) { const a = i * n + k, b = a + 1, d = a + n, e = d + 1; idx.push(a, b, d, b, e, d); }
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; root.add(m); return m;
  };
  const road = new THREE.Color(def.road), groove = road.clone().multiplyScalar(0.93), both = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  strip([-w, -w * 0.62, -w * 0.58, -w * 0.2, w * 0.2, w * 0.58, w * 0.62, w].map((o) => [o, 0]), (k, i) => (i % 8 < 4 ? road : groove),
    new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 70, specular: new THREE.Color(def.sky[1]).multiplyScalar(0.3) }));
  for (const sd of [-1, 1]) {
    strip([[sd * (w - 0.55), 0.03], [sd * w, 0.03]], (k, i) => ((i >> 1) % 2 ? def.edge : WHITE), both);
    strip([[sd * w, 0], [sd * (w + 1.7), 0.75], [sd * (w + 2.8), 0.85], [sd * (w + 7), -1.4]], () => def.snow, both);
  }

  const dummy = new THREE.Object3D();
  // Cada lista se divide por zonas de 90 m: three.js descarta las que no se ven.
  const scatter = (geo, mat, list, shadow = true) => {
    const zones = new Map();
    for (const p of list) { const k = `${Math.round(p.x / 90)},${Math.round(p.z / 90)}`; zones.has(k) ? zones.get(k).push(p) : zones.set(k, [p]); }
    zones.forEach((zone) => place(geo, mat, zone, shadow));
  };
  const place = (geo, mat, list, shadow) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => { dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.r ?? 0, 0); dummy.scale.setScalar(p.k ?? 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); if (p.c != null) im.setColorAt(i, new THREE.Color(p.c)); });
    im.castShadow = shadow; im.computeBoundingSphere(); root.add(im);
  };

  // --- adornos a los lados (siempre fuera de cualquier tramo de pista)
  const vcol = lambert(WHITE, { vertexColors: true, flatShading: true });
  if (def.props === 'neon' || def.props === 'market') vcol.emissive = new THREE.Color(0x1c1c2c);
  const lists = [[], [], []];
  for (let d = 6; d < L; d += 8) for (const sd of [-1, 1]) {
    const off = sd * (w + 8 + rand() ** 1.6 * 46), p = pointAt(track, d + rand() * 5, off), kind = rand() < 0.5 ? 0 : rand() < 0.6 ? 1 : 2;
    if (near(p.x, p.z)[0] < w + 7) continue;
    const face = def.props === 'market' || def.props === 'neon' ? Math.atan2(p.tx, p.tz) + Math.PI / 2 : rand() * 6.3;
    lists[kind].push({ x: p.x, y: height(p.x, p.z) - 0.15, z: p.z, r: face, k: 0.85 + rand() * 0.6 });
  }
  PROPS[def.props]().forEach((g, i) => lists[i].length && scatter(g, vcol, lists[i]));

  // --- bastones de caramelo y guirnaldas de luces sobre la pista
  const caneGeo = (() => {
    const pts = [[0, 0], [0, 1.2], [0, 2.4], [0, 3.4], [0.35, 4], [0.9, 4], [1.2, 3.5]].map(([x, y]) => new THREE.Vector3(x, y, 0));
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.17, 7), n = g.attributes.position.count, c = new THREE.Color(), arr = [];
    for (let i = 0; i < n; i++) { c.set((Math.floor(i / 8 / 2) % 2) ? RED : WHITE); arr.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3)); return g;
  })();
  const canes = [], bulbs = [];
  for (let d = 40; d < L - 20; d += 62) {
    for (const sd of [-1, 1]) { const p = pointAt(track, d, sd * (w + 2.4)); canes.push({ x: p.x, y: p.y + 0.6, z: p.z, r: Math.atan2(p.tx, p.tz) + (sd > 0 ? Math.PI : 0), k: 1.25 }); }
    for (let i = 0; i <= 16; i++) { const f = i / 8 - 1, p = pointAt(track, d, f * (w + 1.6)); bulbs.push({ x: p.x, y: p.y + 5.5 - (1 - f * f) * 1.1, z: p.z, c: BULBS[i % 4], k: 0.2 }); }
  }
  scatter(caneGeo, lambert(WHITE, { vertexColors: true }), canes);
  scatter(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial(), bulbs, false);

  // --- meta
  const p0 = pointAt(track, 0), gate = new THREE.Group();
  gate.position.set(p0.x, p0.y, p0.z); gate.rotation.y = Math.atan2(p0.tx, p0.tz);
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128;
  const g2 = cv.getContext('2d'); g2.fillStyle = '#b3141f'; g2.fillRect(0, 0, 1024, 128);
  g2.fillStyle = '#fff'; g2.font = 'bold 84px sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('★  TURBO RALLY  ★', 512, 68);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.MeshBasicMaterial({ map: tex }), side = lambert(0xb3141f);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 3, 2, 0.5), [side, side, side, side, face, face]);
  sign.position.y = 7; gate.add(sign);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 3.6, 0.4, 1), lambert(WHITE)); cap.position.y = 8.15; gate.add(cap);
  for (const sd of [-1, 1]) for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.9, 12), lambert(i % 2 ? RED : WHITE)); b.position.set(sd * (w + 1.5), 0.4 + i * 0.9, 0); b.castShadow = true; gate.add(b); }
  const chk = []; for (let i = 0; i < Math.floor(w * 2); i++) for (let j = 0; j < 2; j++) chk.push([new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), (i + j) % 2 ? 0x15161c : WHITE, at(-w + 0.5 + i, 0.05, j - 0.5)]);
  gate.add(new THREE.Mesh(paint(chk), lambert(WHITE, { vertexColors: true })));
  root.add(gate);

  // --- montañas (o volcán) al fondo
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.max(x1 - x0, z1 - z0) / 2, peaks = [];
  for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283, r = R + 30 + rand() * 40, h = 50 + rand() * 60, m = at(cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r);
    const rockC = new THREE.Color(def.fog).lerp(new THREE.Color(def.sky[0]), 0.45);
    peaks.push([new THREE.ConeGeometry(h * 0.95, h, 7).translate(0, h / 2 - 6, 0), rockC, m], [new THREE.ConeGeometry(h * 0.4, h * 0.42, 7).translate(0, h * 0.79 - 5.4, 0), def.snow, m]); }
  root.add(new THREE.Mesh(paint(peaks), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: true })));
  if (def.props === 'lava') {
    const v = new THREE.Mesh(paint([[new THREE.CylinderGeometry(20, 95, 115, 16, 1, true).translate(0, 50, 0), 0x4b3540], [new THREE.CircleGeometry(20, 16).rotateX(-Math.PI / 2).translate(0, 105, 0), 0xff7a2a]]),
      new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false }));
    v.position.set(cx + R * 0.9, 0, cz + R * 1.05); root.add(v);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a, fog: false }); // coladas de lava
    for (let i = 0; i < 6; i++) { const a = Math.PI + 0.35 + i * 0.32, m = new THREE.Mesh(new THREE.BoxGeometry(3.5, 70 + (i % 3) * 18, 1.2), glowMat), hgt = 105 - (35 + (i % 3) * 9) * 0.84, rad = 20 + (105 - hgt) * 0.655;
      m.position.set(Math.cos(a) * rad, hgt, Math.sin(a) * rad); m.lookAt(v.position.x + Math.cos(a) * 500, hgt, v.position.z + Math.sin(a) * 500); m.rotation.set(0, Math.PI / 2 - a, 0); m.rotateX(-Math.atan(0.655)); v.add(m); }
  }

  // --- cristales de turbo
  const crystals = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshPhongMaterial({ color: GOLD, emissive: 0xb35a00, shininess: 90, flatShading: true }), 80);
  crystals.frustumCulled = false; root.add(crystals);

  // --- nieve que cae alrededor de la cámara
  const F = 500, fp = new Float32Array(F * 3); for (let i = 0; i < F * 3; i++) fp[i] = rand() * 50;
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const flakes = new THREE.Points(fg, new THREE.PointsMaterial({ color: def.flakes, size: 0.16, transparent: true, opacity: 0.85, depthWrite: false })); flakes.frustumCulled = false; root.add(flakes);

  return {
    root, fog, sun,
    update(time, dt, camera, focus, race) {
      sky.position.copy(camera.position); sky.material.uniforms.t.value = time;
      sun.target.position.copy(focus); sun.position.copy(focus).add(new THREE.Vector3(28, 48, -22));
      for (let i = 0; i < F; i++) { // cada copo se recoloca en un cubo de 50 m centrado en la cámara
        const wrap = (v, c) => c - 25 + ((((v - c + 25) % 50) + 50) % 50);
        fp[i * 3] = wrap(fp[i * 3] + Math.sin(time + i) * dt, camera.position.x); fp[i * 3 + 1] = wrap(fp[i * 3 + 1] - dt * (2.5 + (i % 5) * 0.4), camera.position.y); fp[i * 3 + 2] = wrap(fp[i * 3 + 2], camera.position.z);
      }
      fg.attributes.position.needsUpdate = true;
      crystals.count = race.crystals.length;
      race.crystals.forEach((c, i) => { dummy.position.set(c.x, c.y + 1 + Math.sin(time * 3 + i) * 0.15, c.z); dummy.rotation.set(0, time * 2 + i, 0); dummy.scale.set(1, 1.35, 1).multiplyScalar(c.wait > 0 ? 0.0001 : 1); dummy.updateMatrix(); crystals.setMatrixAt(i, dummy.matrix); });
      crystals.instanceMatrix.needsUpdate = true;
    },
    dispose() { root.traverse((o) => { o.geometry?.dispose(); [].concat(o.material ?? []).forEach((m) => { m.map?.dispose(); m.dispose(); }); if (o.isInstancedMesh) o.dispose(); }); sun.shadow.map?.dispose(); },
  };
}

// Graba con Playwright el video de demostración: node grabar.mjs
//
// Nada está simulado: la app es la compilación web de Flutter (mobile/build/web), el API y
// PostgreSQL son los de Docker, y los comandos del panel derecho se ejecutan de verdad.
// Antes hay que tener: docker compose up -d   y   flutter build web --no-web-resources-cdn
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '../..');
const app = path.resolve(process.env.APP_WEB ?? path.join(raiz, 'mobile/build/web'));
const validador = path.resolve(process.env.VALIDADOR ?? path.join(aqui, 'app-store-compliance'));
const bash = process.env.BASH_EXE ?? (process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash');
const salida = path.join(raiz, 'demo');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

if (!fs.existsSync(path.join(app, 'index.html'))) throw new Error(`Falta la app web en ${app}. Ejecuta: flutter build web --no-web-resources-cdn`);
if (!(await fetch('http://localhost:8080/health').catch(() => null))?.ok) throw new Error('El API no responde. Ejecuta: docker compose up -d');
if (!fs.existsSync(validador)) spawnSync('git', ['clone', '--depth', '1', 'https://github.com/mjmirza/app-store-compliance', validador], { stdio: 'inherit' });

// ---------------------------------------------------------------- servidor de la app web
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' };
const servidor = http.createServer((q, r) => {
  const ruta = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  const f = ruta === '/escenario' ? path.join(aqui, 'escenario.html') : path.join(app, ruta === '/' ? 'index.html' : ruta);
  if (!f.startsWith(app) && ruta !== '/escenario' || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': tipos[path.extname(f)] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
}).listen(5055);

// ---------------------------------------------------------------- navegador y grabación
const tam = { width: 1600, height: 900 };
const navegador = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const contexto = await navegador.newContext({ viewport: tam, recordVideo: { dir: path.join(aqui, 'tmp'), size: tam } });
const page = await contexto.newPage();
const errores = [];
// Si algo se queda colgado (por ejemplo, el PC se suspende), se corta en lugar de esperar siempre.
setTimeout(() => { console.log('ERROR: la grabación superó los 7 minutos'); process.exit(1); }, 7 * 60000).unref();
page.on('pageerror', (e) => errores.push(e.message));

const E = (fn, ...a) => page.evaluate(([f, x]) => window.E[f](...x), [fn, a]);
// Tráfico real de la app, que se muestra en el panel mientras se usa.
let trafico = false;
const ver = (t, c) => trafico && linea(t, c).catch(() => {});
page.on('console', (m) => m.text().startsWith('[puente] ') && ver(`Motor 3D → app   ${m.text().slice(9)}`));
const esApi = (q) => q.url().includes(':8080') && q.method() !== 'OPTIONS';
page.on('requestfailed', (q) => esApi(q) && ver(`${q.method()} ${new URL(q.url()).pathname} → ${q.failure()?.errorText}`, 'mal'));
page.on('response', async (r) => {
  if (!esApi(r.request()) || !r.url().includes('/sync/batch')) return;
  await ver(`POST /sync/batch → ${r.status()}`, 'cmd');
  for (const v of (await r.json()).results) await ver(`  ${v.id}  ${v.status}${v.reason ? `\n    ${v.reason}` : ''}`, v.status === 'rejected' ? 'mal' : 'ok');
});
const paso = async (t, x, ms = 4500) => { await E('paso', t, x); await espera(ms); };
const linea = (t, c) => E('linea', t, c);

let mx = 900, my = 950;
async function mover(x, y, n = 14) {
  const [x0, y0] = [mx, my];
  for (let i = 1; i <= n; i++) { mx = x0 + ((x - x0) * i) / n; my = y0 + ((y - y0) * i) / n; await page.mouse.move(mx, my); await E('raton', mx, my, false); }
}
const tel = () => page.frameLocator('#app');
async function pulsar(loc) {
  await loc.waitFor({ state: 'attached', timeout: 15000 });
  const b = await loc.boundingBox();
  await mover(b.x + b.width / 2, b.y + b.height / 2);
  await E('raton', mx, my, true); await page.mouse.down(); await espera(90); await page.mouse.up(); await E('raton', mx, my, false);
  await espera(500);
}
const boton = (n) => tel().getByRole('button', { name: n });
const juego = () => page.frames().find((f) => f.url().includes('assets/game/index.html'));

/** Conduce con el joystick real: lee la pista y mueve la palanca con el ratón. */
async function conducir(seg) {
  const b = await juego().locator('#stick').boundingBox();
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2, R = b.width / 2;
  await mover(cx, cy, 8); await page.mouse.down();
  const fin = Date.now() + seg * 1000;
  while (Date.now() < fin) {
    const giro = await juego().evaluate(() => {
      const r = Game.debug.race, p = r.player, s = r.track.s, L = r.track.L;
      const d = p.dist + 8 + Math.abs(p.speed) * 0.45, i = Math.floor((((d % L) + L) % L) / L * s.length) % s.length;
      const e = Math.atan2(s[i].x - p.x, s[i].z - p.z) - p.heading;
      return Math.max(-1, Math.min(1, -Math.atan2(Math.sin(e), Math.cos(e)) * 2.6));
    });
    mx = cx + giro * R * 0.75; my = cy - R * 0.62;
    await page.mouse.move(mx, my); await E('raton', mx, my, true); await espera(35);
  }
  await page.mouse.up(); await E('raton', mx, my, false);
}

/** Ejecuta un comando y muestra su salida en el panel según va saliendo. */
async function comando(texto, exe, args, { cwd = raiz, filtro = (l) => l, pausa = 0, env = {} } = {}) {
  await linea(`> ${texto}`, 'cmd');
  const p = spawn(exe, args, { cwd, env: { ...process.env, ...env } });
  let resto = '', todo = '', cola = Promise.resolve();
  const recibir = (d) => {
    todo += d; const ls = (resto + d).split(/\r?\n/); resto = ls.pop();
    for (const l of ls) { const v = filtro(l); if (v !== null && v !== undefined) cola = cola.then(() => linea(v, color(v))).then(() => espera(pausa)); }
  };
  p.stdout.setEncoding('utf8').on('data', recibir); p.stderr.setEncoding('utf8').on('data', recibir);
  const codigo = await new Promise((r) => p.on('close', r));
  if (resto) recibir('\n');
  await cola;
  return { codigo, todo };
}
// Git Bash trae otro programa llamado `link` que cargo confundiría con el de Visual Studio.
const clavePath = Object.keys(process.env).find((k) => k.toLowerCase() === 'path');
const sinGitBash = { [clavePath]: process.env[clavePath].split(path.delimiter).filter((d) => !/[\\/]usr[\\/]bin/i.test(d)).join(path.delimiter) };
const color = (l) => (/^\s*\[(CRITICAL|HIGH)\]|BLOCKED|FALLO|FAILED/.test(l) ? 'mal' : /^OK |CLEAR|\.\.\. ok|test result: ok|Todo correcto/.test(l) ? 'ok' : '');

try {
  await page.goto('http://localhost:5055/escenario');
  await E('portada', 'Turbo Rally', ['Carreras de trineos en 3D que funcionan sin conexión.', 'Backend en Rust de 3 capas, PostgreSQL y app Flutter con SQLite.', 'Arquitectura de Software. Video grabado con Playwright.']);
  await tel().locator('flt-semantics-placeholder').waitFor({ state: 'attached', timeout: 30000 });
  await espera(5000);
  // Flutter dibuja en un canvas: al activar la accesibilidad, Playwright encuentra los botones por su nombre.
  await tel().locator('flt-semantics-placeholder').evaluate((e) => e.click());
  await boton('Iniciar carrera').waitFor({ state: 'attached' });

  // 1. La app
  await E('portada', '');
  await paso('Pilotos y circuitos', 'Seis competidores con su trineo y cinco circuitos propios. Los modelos se hicieron en Blender.', 2500);
  for (const n of ['Brix Bolt', 'Mara Volt', 'Kilo Nieve', 'Nova Rocket']) { await pulsar(boton(n)); await espera(700); }
  for (const c of ['Bahía de Neón', 'Mercado Flotante', 'Glaciar Aurora', 'Páramo Helado']) {
    await pulsar(boton(/^Circuito/));
    await pulsar(tel().getByRole('button', { name: c }).or(tel().getByRole('menuitem', { name: c })).last());
    await espera(1300);
  }

  // 2. Modo avión
  await page.frames().find((f) => f.parentFrame() === page.mainFrame()).evaluate(() => addEventListener('message', (e) => {
    if (typeof e.data === 'string' && e.data.includes('"lap"')) console.log(`[puente] ${e.data}`);
  }));
  trafico = true;
  await contexto.setOffline(true); await E('red', false);
  await paso('Dos vueltas en modo avión', 'Se corta la red del navegador. El motor 3D va dentro de la app, así que se puede correr igual.', 3500);
  await pulsar(tel().getByRole('switch', { name: /Modo demo/ }));
  await E('paso', 'Dos vueltas en modo avión', 'El modo demo acelera el cronómetro ×10 para superar los 40 s mínimos en pocos segundos. El trineo se maneja con el joystick.');
  await pulsar(boton('Iniciar carrera')); await espera(2600);
  await conducir(9); await pulsar(boton('Registrar vuelta'));
  await conducir(8); await pulsar(boton('Registrar vuelta'));
  await paso('Un tiempo inválido', 'Ahora una vuelta de menos de 40 segundos. La app la guarda y avisa, pero quien decide si vale es el servidor.', 300);
  await conducir(1.4); await pulsar(boton('Registrar vuelta')); await espera(2500);
  await pulsar(boton('Salir'));
  await espera(3000);
  await mover(250, 700); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 70); await espera(120); }
  await paso('Guardadas en SQLite', 'Las tres vueltas quedan como pendientes, cada una con su UUID creado en el móvil.', 5000);
  await pulsar(tel().getByRole('tab', { name: 'Clasificación' }));
  await pulsar(boton(/^Circuito/));
  await pulsar(tel().getByRole('button', { name: 'Páramo Helado' }).or(tel().getByRole('menuitem', { name: 'Páramo Helado' })).last());
  await E('paso', 'Sincronizar sin red', 'La clasificación se lee de SQLite. Sin conexión, el envío falla y no se pierde ninguna vuelta.');
  await pulsar(boton('Sincronizar')); await espera(5000);

  // 3. Reconectar
  await contexto.setOffline(false); await E('red', true);
  await paso('Vuelve la conexión', 'Se envían las tres a POST /sync/batch. El servidor acepta dos y rechaza la que dura menos de 40 s.', 1500);
  await pulsar(boton('Sincronizar')); await espera(5500);
  await E('paso', 'En PostgreSQL', 'Solo están las dos vueltas válidas. El teléfono y el servidor usan el mismo UUID.');
  trafico = false;
  await comando('SELECT * FROM laps ORDER BY received_at DESC LIMIT 2', 'docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'turbo', '-d', 'turbo_rally', '-c', "SELECT id, driver_id, track_id, lap_ms FROM laps ORDER BY received_at DESC LIMIT 2"]);
  await espera(5500);
  trafico = true;
  await E('paso', 'Sincronizar otra vez', 'Ya no queda nada pendiente: se envían 0 vueltas.');
  await pulsar(boton('Sincronizar')); await espera(4500);

  // 4. Idempotencia y reglas
  trafico = false;
  await E('limpiar');
  await E('paso', 'Idempotencia y tiempo inválido', 'El mismo UUID enviado dos veces no se duplica (201 y 200). Con otros datos da conflicto (409) y 39 999 ms se rechaza (422).');
  const demo = await comando('demo_api.ps1', 'powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'demo/demo_api.ps1'], { pausa: 350 });
  if (demo.codigo) throw new Error('demo_api.ps1 falló');
  await espera(5000);
  await E('limpiar');
  await E('paso', 'Pruebas sin base de datos', 'La capa de negocio no importa axum ni sqlx: se prueba con un repositorio en memoria.');
  const pruebas = await comando('cargo test', 'powershell', ['-NoProfile', '-Command', 'cargo test --lib; exit $LASTEXITCODE'], { cwd: path.join(raiz, 'backend'), env: sinGitBash, pausa: 60, filtro: (l) => (/^test /.test(l) ? l.replace(/finished in.*/, '') : null) });
  if (pruebas.codigo) throw new Error('cargo test falló');
  await espera(4500);

  // 5. Validación con el repositorio indicado
  await E('limpiar');
  await E('paso', 'Validación para las tiendas', 'Se usa el repositorio github.com/mjmirza/app-store-compliance. Primer informe, antes de corregir:');
  await linea('> informe inicial (demo/validacion/antes.txt)', 'cmd');
  const corto = (l) => (/^\s+\[|^Summary|^BLOCKED|^CLEAR/.test(l) ? l.trim() : null);
  for (const l of fs.readFileSync(path.join(salida, 'validacion/antes.txt'), 'utf8').split('\n').map(corto).filter(Boolean)) { await linea(l, color(l)); await espera(250); }
  await espera(8000);
  await paso('Qué se corrigió', 'Manifiesto de privacidad de iOS, declaración de cifrado, política de privacidad dentro de la app y reducción de código con R8 en Android.', 500);
  await pulsar(tel().getByRole('tab', { name: 'Carrera' }));
  await pulsar(boton('Privacidad')); await espera(5500);
  await pulsar(boton('Cerrar'));
  // En la otra pestaña el motor 3D se pausa y el análisis va más rápido.
  await pulsar(tel().getByRole('tab', { name: 'Clasificación' }));
  await E('limpiar');
  await E('paso', 'Validación en vivo', 'Se ejecuta de nuevo sobre la carpeta mobile. Tarda menos de un minuto.');
  const limpia = (l) => l.replaceAll(/(\/c|C:)\/Users\/[^\n]*?proyecto-23-diciembre/gi, 'proyecto-23-diciembre');
  let lista = false;
  const val = await comando('bash app-store-compliance-guard.sh mobile', bash, [path.join(validador, 'agent-os/hooks/app-store-compliance-guard.sh').replaceAll('\\', '/'), path.join(raiz, 'mobile').replaceAll('\\', '/')], {
    pausa: 120,
    // La lista de plazos legales por país es informativa y muy larga: en pantalla se resume.
    filtro: (l) => {
      if (l.startsWith('== Regulatory')) { lista = true; return '(lista de plazos legales por país: ver demo/validacion/despues.txt)'; }
      if (l.startsWith('Full detail') || l.startsWith('Note.')) { lista = false; return null; }
      return lista || !l.trim() || l.startsWith('Rule pack.') || l.startsWith('Manual checks') ? null : limpia(l);
    },
  });
  fs.writeFileSync(path.join(salida, 'validacion/despues.txt'), limpia(val.todo).split('\n').filter((l) => !l.startsWith('Full detail')).join('\n'));
  if (val.codigo) throw new Error('La validación no quedó en CLEAR');
  await E('paso', 'Resultado: CLEAR', 'Sin riesgos críticos ni altos en el código. Los dos avisos medios son trámites de las cuentas de Apple y Google. CLEAR no garantiza la aprobación de las tiendas.');
  await espera(9000);
  await E('portada', 'Turbo Rally', ['App sin conexión, sincronización sin duplicados y validación en CLEAR.', 'Código, documentación y guion en el repositorio.', 'Arquitectura de Software']);
  await espera(4500);
} catch (e) { errores.push(String(e)); await page.screenshot({ path: path.join(aqui, 'tmp/error.png') }).catch(() => {}); }

const video = page.video();
await contexto.close();
await video.saveAs(path.join(salida, 'video-turbo-rally.webm'));
await navegador.close(); servidor.close();
console.log(errores.length ? `ERRORES:\n${errores.join('\n')}` : 'Video listo: demo/video-turbo-rally.webm');
process.exit(errores.length ? 1 : 0);

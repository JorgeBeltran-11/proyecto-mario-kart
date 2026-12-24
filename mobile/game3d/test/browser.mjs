// Prueba en Chrome real: node test/browser.mjs <carpeta_capturas>
import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const out = process.argv[2] ?? '.', url = pathToFileURL(path.resolve('../assets/game/index.html')).href;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors = [];
const open = async (q, viewport) => {
  const page = await browser.newPage({ viewport, hasTouch: true });
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text()));
  page.msgs = []; page.on('console', (m) => m.text().startsWith('[bridge]') && page.msgs.push(JSON.parse(m.text().slice(9))));
  await page.goto(url + q); await page.waitForFunction(() => window.Game?.debug.race, null, { timeout: 20000 }); await page.waitForTimeout(500); return page;
};
const tracks = ['paramo_helado', 'volcan_cuyabeno', 'bahia_neon', 'mercado_flotante', 'glaciar_aurora'], drivers = ['nova', 'mara', 'pola', 'brix', 'tico'];
await Promise.all(tracks.map(async (t, i) => {
  const page = await open(`?start=1&track=${t}&driver=${drivers[i]}`, { width: 960, height: 480 });
  await page.evaluate(() => { Game.debug.auto(true); Game.debug.advance(17); }); await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${t}.png` });
  console.log(t, await page.evaluate(() => JSON.stringify({ tri: Game.debug.info.triangles, calls: Game.debug.info.calls })));
  await page.close();
}));
// Vertical: joystick con puntero real, registro manual y fin de carrera
const page = await open('?start=1&track=paramo_helado&driver=kilo&scale=10', { width: 412, height: 800 });
await page.evaluate(() => Game.debug.advance(3.1));
const b = await page.locator('#stick').boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 40, cy - 45, { steps: 4 });
const input = await page.evaluate(() => Game.debug.read()); await page.waitForTimeout(1200);
const speed = await page.evaluate(() => Game.debug.race.player.speed);
await page.screenshot({ path: `${out}/vertical.png` }); await page.mouse.up();
console.log('joystick', JSON.stringify(input), 'velocidad', speed.toFixed(1), 'suelto', await page.evaluate(() => JSON.stringify(Game.debug.read())));
await page.evaluate(() => { Game.registerLap(); Game.debug.auto(true); Game.debug.advance(200); }); await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/final.png` }); console.log('mensajes', JSON.stringify(page.msgs));
await page.evaluate(() => Game.stop()); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/preview.png` });
await browser.close(); console.log('errores', errors.length, [...new Set(errors)].slice(0, 5));

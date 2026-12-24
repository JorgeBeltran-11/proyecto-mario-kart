// node --test : simula carreras completas sin pantalla.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, buildTrack } from '../src/tracks.js';
import { Race, autopilot, STEP, TURBO_SPEED } from '../src/race.js';

const RIVALS = ['a', 'b', 'c', 'd', 'e'];
const run = (race, seconds, drive) => {
  for (let t = 0; t < seconds && !race.finished; t += STEP) { race.input = drive(race); race.update(STEP); }
};

for (const id of Object.keys(TRACKS)) {
  test(`${id}: se completa y toda vuelta supera 40 s`, () => {
    const track = buildTrack(id);
    assert.ok((track.L / TURBO_SPEED) * 1000 >= 40000, 'ni con turbo permanente se baja de 40 s');
    // Dos tramos lejanos en recorrido no deben tocarse en el plano.
    let gap = Infinity;
    for (let i = 0; i < track.N; i++) for (let j = i + 25; j < track.N && i + track.N - j > 25; j++)
      gap = Math.min(gap, Math.hypot(track.s[i].x - track.s[j].x, track.s[i].z - track.s[j].z));
    assert.ok(gap > track.width * 2 + 8, `tramos demasiado juntos: ${gap.toFixed(1)} m`);
    const minR = 1 / Math.max(...track.s.map((p) => Math.abs(p.k)));
    assert.ok(minR > track.width + 2, `curva demasiado cerrada: r=${minR.toFixed(1)} m`);

    const laps = [];
    const race = new Race(id, 'nova', RIVALS, { onLap: (l) => laps.push(l) });
    run(race, 400, autopilot);
    console.log(id, 'radio mín', minR.toFixed(0), 'vueltas', laps.map((l) => l.lapMs), 'puesto', race.finalPosition);
    assert.equal(laps.length, 3);
    assert.ok(laps.every((l) => l.lapMs >= 40000 && l.lapMs < 120000));
  });
}

test('la palanca a la derecha gira a la derecha', () => {
  const race = new Race('paramo_helado', 'nova', []);
  const h0 = race.player.heading;
  run(race, 5, () => ({ steer: 0.5, throttle: 1 }));
  assert.ok(race.player.heading < h0);
});

test('ir marcha atrás por la meta no cuenta como vuelta', () => {
  const laps = [], race = new Race('paramo_helado', 'nova', [], { onLap: (l) => laps.push(l) });
  run(race, 6, () => ({ steer: 0, throttle: 1 }));
  run(race, 60, () => ({ steer: 0, throttle: -1 }));
  assert.equal(laps.length, 0);
});

test('registrar a mano: vuelta corta y cronómetro x10', () => {
  const laps = [], race = new Race('paramo_helado', 'nova', [], { onLap: (l) => laps.push(l), timeScale: 10 });
  assert.equal(race.registerLap('manual'), null, 'en la cuenta atrás no se registra');
  run(race, 3 + 5, autopilot);
  race.registerLap('manual');
  assert.ok(Math.abs(laps[0].lapMs - 50000) < 400);
  assert.ok(race.lapMs < 200, 'empieza una vuelta nueva');
});

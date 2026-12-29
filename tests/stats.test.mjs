import test from 'node:test';
import assert from 'node:assert/strict';
import { fitness, weeks, advice, monday, sport, addDays } from '../site/stats.js';

const T = '2026-12-29';
const run = (d, load = 70) => ({ type: 'running', start: d + ' 08:00:00', dur: 3600, load, z: [0, 3000, 600, 0, 0] });

test('Woche beginnt am Montag', () => { assert.equal(monday(T), '2026-12-28'); assert.equal(monday('2026-12-27'), '2026-12-21'); });
test('Sommerzeit verschiebt keine Tage', () => assert.equal(addDays('2026-03-28', 2), '2026-03-30'));
test('Sportarten', () => { assert.equal(sport('trail_running'), 'Laufen'); assert.equal(sport('road_biking'), 'Rad'); assert.equal(sport(null), 'Anderes'); });
test('gleichmässige Belastung ergibt Form null', () => {
  const list = Array.from({ length: 100 }, (_, i) => run(addDays(T, -i)));
  const f = fitness(list, T).at(-1);
  assert.ok(Math.abs(f.fit - 70) < 1e-6 && Math.abs(f.form) < 1e-6);
});
test('ohne Aktivitäten', () => assert.deepEqual(fitness([], T), []));
test('Wochensummen', () => { const w = weeks([run('2026-12-28'), run('2026-12-21')], '2026-12-21', T); assert.equal(w.length, 2); assert.equal(w[0].Laufen, 1); assert.equal(w[1].running, true); });
test('Empfehlung', () => {
  const d = { hrv: [{ d: T, avg: 40, low: 50, high: 70 }], days: [], sleep: [{ d: T, total: 5 * 3600, score: 50 }] };
  assert.equal(advice(d, [], T).title, 'Heute ist Erholung dran');
  assert.equal(advice({ hrv: [{ d: '2026-12-01', avg: 60, low: 50 }], days: [], sleep: [] }, [], T).title, 'Keine aktuellen Erholungswerte');
});

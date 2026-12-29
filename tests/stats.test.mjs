import test from 'node:test';
import assert from 'node:assert/strict';
import { fitness, weeks, advice, monday, sport, bike, rhythm, ownRhythm, addDays, reportWeek } from '../site/stats.js';

const T = '2026-12-29';
const run = (d, load = 70) => ({ type: 'running', start: d + ' 08:00:00', dur: 3600, load, z: [0, 3000, 600, 0, 0] });

test('Woche beginnt am Montag', () => { assert.equal(monday(T), '2026-12-28'); assert.equal(monday('2026-12-27'), '2026-12-21'); });
test('Sommerzeit verschiebt keine Tage', () => assert.equal(addDays('2026-03-28', 2), '2026-03-30'));
test('Sportarten', () => {
  const kind = (type, name) => sport({ type, name });
  assert.equal(kind('mountain_biking'), 'Rad'); assert.equal(kind('gravel_cycling'), 'Rad'); assert.equal(kind('indoor_cycling'), 'Rad');
  assert.equal(kind('trail_running'), 'Joggen'); assert.equal(kind('strength_training'), 'Gym'); assert.equal(kind('padel'), 'Padel');
  assert.equal(kind('tennis_v2', 'Zürich Padel'), 'Padel'); assert.equal(kind('mountaineering'), 'Anderes'); assert.equal(kind(null), 'Anderes');
  assert.equal(bike({ type: 'e_bike_mountain' }), 'Mountainbike'); assert.equal(bike({ type: 'gravel_cycling' }), 'Gravel');
  assert.equal(bike({ type: 'cycling' }), 'Übriges Rad'); assert.equal(bike({ type: 'running' }), null);
});
test('Rhythmus', () => {
  const at = (type, d, dur = 3600) => ({ type, start: d + ' 10:00:00', dur });
  const r = Object.fromEntries(rhythm([at('gravel_cycling', '2026-12-28'), at('cycling', '2026-12-29', 300), at('mountain_biking', '2026-12-27'), at('running', '2026-12-16'), at('padel', '2026-12-15')], T).map(x => [x.sport, x]));
  assert.equal(r.Rad.done, 1); assert.equal(r.Rad.open, 2); assert.equal(r.Rad.average, 1 / 8);
  assert.equal(r.Joggen.done, 1); assert.equal(r.Padel.done, 0); assert.equal(r.Padel.last, '2026-12-15'); assert.equal(r.Gym.last, null);
});
test('gleichmässige Belastung ergibt Form null', () => {
  const list = Array.from({ length: 100 }, (_, i) => run(addDays(T, -i)));
  const f = fitness(list, T).at(-1);
  assert.ok(Math.abs(f.fit - 70) < 1e-6 && Math.abs(f.form) < 1e-6);
});
test('ohne Aktivitäten', () => assert.deepEqual(fitness([], T), []));
test('Wochensummen', () => { const w = weeks([run('2026-12-28'), run('2026-12-21')], '2026-12-21', T); assert.equal(w.length, 2); assert.equal(w[0].Joggen, 1); assert.equal(w[1].running, true); });
test('Empfehlung', () => {
  const d = { hrv: [{ d: T, avg: 40, low: 50, high: 70 }], days: [], sleep: [{ d: T, total: 5 * 3600, score: 50 }] };
  assert.equal(advice(d, [], T).title, 'Heute ist Erholung dran');
  assert.equal(advice({ hrv: [{ d: '2026-12-01', avg: 60, low: 50 }], days: [], sleep: [] }, [], T).title, 'Keine aktuellen Erholungswerte');
});
test('Ziele für Gäste folgen dem eigenen Schnitt', () => {
  const list = Array.from({ length: 8 }, (_, w) => [0, 2].map(i => run(addDays('2026-12-21', i - 7 * w)))).flat().concat({ type: 'padel', start: '2026-12-10 10:00:00', dur: 3600 }, { type: 'padel', start: '2026-11-20 10:00:00', dur: 3600 });
  assert.deepEqual(ownRhythm(list, T), [{ sport: 'Joggen', times: 2, days: 7 }, { sport: 'Padel', times: 1, days: 14 }]);
  assert.deepEqual(ownRhythm([], T), []);
});
test('Wochenbericht ist sonntags und bis Mittwoch fällig', () => {
  const t = { plan: {}, since: '2026-12-22', reports: [] };
  assert.equal(reportWeek(t, '2026-12-27'), '2026-12-21'); assert.equal(reportWeek(t, '2026-12-30'), '2026-12-21');
  assert.equal(reportWeek(t, '2026-12-31'), null); assert.equal(reportWeek({ ...t, since: '2026-12-28' }, '2026-12-29'), null);
  assert.equal(reportWeek({ ...t, reports: [{ week: '2026-12-21' }] }, '2026-12-28'), null); assert.equal(reportWeek({}, '2026-12-27'), null);
});

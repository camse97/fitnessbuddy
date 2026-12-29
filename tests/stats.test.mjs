import test from 'node:test';
import assert from 'node:assert/strict';
import { fitness, weeks, advice, monday, rhythm, ownRhythm, addDays, reportWeek } from '../site/stats.js';
import { kind, chain, matches, bucket, GROUPS } from '../site/sports.js';

const T = '2026-12-29';
const run = (d, load = 70) => ({ type: 'running', start: d + ' 08:00:00', dur: 3600, load, z: [0, 3000, 600, 0, 0] });

test('Woche beginnt am Montag', () => { assert.equal(monday(T), '2026-12-28'); assert.equal(monday('2026-12-27'), '2026-12-21'); });
test('Sommerzeit verschiebt keine Tage', () => assert.equal(addDays('2026-03-28', 2), '2026-03-30'));
test('Sportarten', () => {
  const k = (type, name) => kind({ type, name });
  assert.equal(k('mountain_biking'), 'Mountainbike'); assert.equal(k('road_biking'), 'Rennrad'); assert.equal(k('hiking'), 'Wandern');
  assert.equal(k('backcountry_skiing_snowboarding_ws'), 'Skitour'); assert.equal(k('tennis_v2'), 'Tennis'); assert.equal(k('tennis_v2', 'Zürich Padel'), 'Padel');
  assert.equal(k('hiit', 'HYROX Simulation'), 'Hyrox'); assert.equal(k('steps'), 'Anderes'); assert.equal(k(null), 'Anderes'); assert.equal(k('new_cycling'), 'Rad allgemein');
  assert.deepEqual(chain('Enduro'), ['Enduro', 'Mountainbike', 'Rad allgemein']);
  for (const type of ['mountain_biking', 'gravel_cycling', 'road_biking', 'cycling']) assert.ok(matches({ type }, 'Rad allgemein'));
  assert.equal(bucket({ type: 'gravel_cycling' }, ['Rad allgemein', 'Gravel']), 'Gravel'); assert.equal(bucket({ type: 'yoga' }, ['Gym']), 'Anderes');
  const all = GROUPS.flatMap(g => g.sports); assert.equal(new Set(all).size, all.length); assert.ok(all.every(n => chain(n).every(p => all.includes(p))));
});
test('Rhythmus', () => {
  const at = (type, d, dur = 3600) => ({ type, start: d + ' 10:00:00', dur });
  const list = [at('gravel_cycling', '2026-12-28'), at('cycling', '2026-12-29', 300), at('mountain_biking', '2026-12-27'), at('running', '2026-12-16'), at('padel', '2026-12-15')];
  const r = Object.fromEntries(rhythm(list, T).map(x => [x.sport, x]));
  assert.equal(r['Rad allgemein'].done, 1); assert.equal(r['Rad allgemein'].open, 2); assert.equal(r['Rad allgemein'].average, 1 / 8);
  assert.equal(r.Joggen.done, 1); assert.equal(r.Padel.done, 0); assert.equal(r.Padel.last, '2026-12-15'); assert.equal(r.Gym.last, null);
  assert.equal(rhythm(list, T, [{ sport: 'Gravel', times: 1, days: 7 }])[0].open, 0);
  const long = rhythm([...list, at('hiking', '2026-01-01'), at('hiking', '2025-12-31'), at('hiking', '2026-11-30'), at('hiking', '2026-12-01')], T, [{ sport: 'Wandern', times: 12, days: 365 }, { sport: 'Wandern', times: 2, days: 30 }]);
  assert.deepEqual(long.map(x => [x.done, x.open]), [[3, 9], [1, 1]]); assert.equal(long[0].average, 4);
});
test('gleichmässige Belastung ergibt Form null', () => {
  const list = Array.from({ length: 100 }, (_, i) => run(addDays(T, -i)));
  const f = fitness(list, T).at(-1);
  assert.ok(Math.abs(f.fit - 70) < 1e-6 && Math.abs(f.form) < 1e-6);
});
test('ohne Aktivitäten', () => assert.deepEqual(fitness([], T), []));
test('Wochensummen', () => { const w = weeks([run('2026-12-28'), run('2026-12-21')], '2026-12-21', T, ['Joggen']); assert.equal(w.length, 2); assert.equal(w[0].hours.Joggen, 1); assert.equal(w[1].running, true); });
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

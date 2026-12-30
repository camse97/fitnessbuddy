import test from 'node:test';
import assert from 'node:assert/strict';
import { season, loadPerHour, lastYear, peakLevels, addDays, betterDay, seasonDays } from '../site/stats.js';
import { named, outdoor } from '../site/sports.js';

test('Saison: erst gemacht, dann geplant, dann Ausblick', () => {
  const t = { profile: { start: '2026-12-16' }, plan: { weeks: [{ start: '2026-12-28', sessions: [{ sport: 'Gym', minutes: 60 }, { sport: 'Gravel', minutes: 90 }] }], outlook: [{ start: '2027-01-04', sports: [{ sport: 'Gravel', minutes: 120 }] }] } };
  const rows = season(t, [{ start: '2026-12-17 08:00:00', type: 'strength_training', dur: 3600 }], '2026-12-30');
  assert.deepEqual(rows.map(r => [r.w, !!r.done]), [['2026-12-14', true], ['2026-12-21', true], ['2026-12-28', false], ['2027-01-04', false]]);
  assert.deepEqual(rows[0].sports, { Krafttraining: 1 }); assert.deepEqual(rows[2].sports, { Krafttraining: 1, Gravel: 1.5 });
});
test('Namen aus dem Plan werden vereinheitlicht', () => {
  assert.deepEqual(['Gym', 'MTB', 'Gravelbike', 'Rad', 'Wandern', 'Curling'].map(named), ['Krafttraining', 'Mountainbike', 'Gravel', 'Rad allgemein', 'Wandern', 'Curling']);
});
test('Belastung je Stunde', () => {
  const a = Array.from({ length: 6 }, () => ({ start: '2026-12-20 08:00:00', dur: 3600, load: 60 }));
  assert.equal(loadPerHour(a, '2026-12-30'), 60); assert.equal(loadPerHour(a.slice(0, 2), '2026-12-30'), null);
});
test('Stufen richten sich nach dem Höchstwert des letzten Jahres', () => {
  const { list, max } = peakLevels(47, 123);
  assert.deepEqual(list.map(x => x[1]), [47, 105, 123, 135, 148]); assert.ok(max >= 170);
  assert.deepEqual(peakLevels(100, 100).list.map(x => x[0]), ['Wie letztes Jahr', 'Etwas höher', 'Deutlich höher']);
});
test('Höchstwert zählt nur das letzte Jahr und nennt die Stunden davor', () => {
  const a = Array.from({ length: 420 }, (_, i) => ({ start: addDays('2026-12-30', -i) + ' 08:00:00', dur: 3600, load: i > 380 ? 120 : i > 100 && i < 200 ? 120 : 40 })), y = lastYear(a, '2026-12-30');
  assert.equal(y.curve.length, 365); assert.equal(y.at, addDays('2026-12-30', -101)); assert.equal(y.hours, 7); assert.ok(y.now < y.best);
});
test('Schlechtes Wetter: guter Tag derselben Woche, frei oder im Tausch', () => {
  const s = { date: '2026-12-31', sport: 'Gravel', title: 'Lang', details: '', minutes: 120 }, gym = { date: '2027-01-02', sport: 'Gym', title: 'Kraft', details: '', minutes: 60 };
  const weather = { days: [{ d: '2026-12-31', rate: 'schlecht' }, { d: '2027-01-01', rate: 'mittel' }, { d: '2027-01-02', rate: 'gut' }, { d: '2027-01-04', rate: 'gut' }] }, at = (list, m) => betterDay(s, list, weather, m, '2026-12-30');
  assert.deepEqual(at([s], [0, 0, 0, 120, 0, 240, 0]), { d: '2027-01-02' });
  assert.deepEqual(at([s, gym], [0, 0, 0, 120, 0, 240, 0]), { d: '2027-01-02', swap: 'Kraft' });
  assert.deepEqual(at([s], [240, 0, 0, 120, 0, 60, 0]), {});
  assert.equal(betterDay({ ...s, title: 'Rolle locker' }, [s], weather, Array(7).fill(240), '2026-12-30'), null);
  assert.equal(outdoor(gym), false); assert.equal(outdoor(s), true);
});
test('Saison je Tag: bis gestern gemacht, ab heute geplant', () => {
  const t = { plan: { weeks: [{ start: '2026-12-28', sessions: [{ date: '2026-12-29', sport: 'Gym', minutes: 60 }, { date: '2026-12-30', sport: 'Gym', minutes: 30 }, { date: '2027-01-02', sport: 'Gravel', minutes: 90 }] }] } };
  const rows = seasonDays(t, [{ start: '2026-12-28 08:00:00', type: 'running', dur: 1800 }], '2026-12-30', 7);
  assert.equal(rows.length, 7); assert.deepEqual(rows.map(r => r.sports), [{ Joggen: .5 }, {}, { Krafttraining: .5 }, {}, {}, { Gravel: 1.5 }, {}]);
});

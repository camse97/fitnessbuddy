import test from 'node:test';
import assert from 'node:assert/strict';
import { season, loadPerHour } from '../site/stats.js';
import { named } from '../site/sports.js';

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

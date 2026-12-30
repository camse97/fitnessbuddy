import test from 'node:test';
import assert from 'node:assert/strict';
import { hourSports, weeks } from '../site/stats.js';

const act = (type, h = 1) => ({ start: '2026-12-29 08:00:00', type, dur: h * 3600 });
test('jede gemachte Sportart erscheint einzeln', () => {
  const list = [act('gravel_cycling'), act('strength_training'), act('hiking', 3), act('yoga'), act('gibt_es_nicht')];
  const { names, rest } = hourSports(list, ['Rad allgemein', 'Joggen']);
  assert.equal(names[0], 'Rad allgemein'); assert.equal(names[1], 'Wandern'); assert.ok(names.includes('Yoga')); assert.ok(!names.includes('Joggen')); assert.deepEqual(rest, []);
  const [w] = weeks(list, '2026-12-28', '2026-12-30', names);
  assert.equal(w.hours.Wandern, 3); assert.equal(w.hours.Anderes, 1); assert.equal(w.hours['Rad allgemein'], 1);
});
test('über acht hinaus landen die kleinsten in Anderes', () => {
  const list = ['hiking', 'yoga', 'padel', 'running', 'lap_swimming', 'rowing', 'golf', 'mountain_biking', 'walking', 'bouldering'].map((t, i) => act(t, 20 - i));
  const { names, rest } = hourSports(list, ['Joggen']);
  assert.equal(names.length, 8); assert.equal(rest.length, 2);
  const [w] = weeks(list, '2026-12-28', '2026-12-30', names); assert.equal(w.hours.Anderes, 11 + 12);
});

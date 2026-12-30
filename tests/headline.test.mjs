import test from 'node:test';
import assert from 'node:assert/strict';
import { headline, openGoals, weeks } from '../site/stats.js';

const today = '2026-12-30', good = [{ name: 'HRV' }, { name: 'Schlaf' }], bad = n => ['HRV', 'Schlaf'].slice(0, n).map(name => ({ name, bad: true }));
const session = (date, intensity = 'Hart') => ({ date, title: 'Intervalle', sport: 'Rad', minutes: 60, intensity, details: '' });
const plan = (...sessions) => ({ plan: { weeks: [{ sessions }] } });
const title = o => headline({ signals: good, goals: [], training: {}, activities: [], today, ...o }).title;
const goal = (sport, times, open, last, days = 7) => ({ sport, times, open, last, days });

test('Überschrift folgt Plan und Erholung', () => {
  assert.equal(title({ training: plan(session(today)) }), 'Heute: Intervalle');
  assert.equal(title({ training: plan(session(today)), signals: bad(1) }), 'Heute locker statt hart');
  assert.equal(title({ training: plan(session(today, 'Locker')), signals: bad(1) }), 'Heute: Intervalle');
  assert.equal(title({ training: plan(session(today)), signals: bad(2) }), 'Heute besser ausruhen');
  assert.equal(title({ training: plan(session('2026-12-29'), session('2026-12-31')) }), 'Heute ist trainingsfrei');
  assert.equal(title({ training: plan(session(today)), activities: [{ start: `${today} 08:00:00`, dur: 3600, type: 'mountain_biking' }] }), 'Mountainbike geschafft');
});
test('ohne Plan zählt das offene Ziel, das am längsten her ist', () => {
  const goals = [goal('Rad allgemein', 3, 1, '2026-12-29'), goal('Gym', 1, 1, '2026-12-22')];
  assert.equal(title({ goals }), 'Heute passt Gym');
  assert.equal(title({ goals: [goal('Rad allgemein', 1, 0, '2026-12-29')] }), 'Wochenziele erreicht');
  assert.equal(title({ goals, signals: bad(2) }), 'Heute ist Erholung dran');
});
test('offene Ziele: Woche vor Monat vor Jahr', () => {
  assert.equal(openGoals([goal('Gym', 1, 1), goal('Yoga', 2, 2, null, 30)]), 'Noch offen: 1× Gym');
  assert.equal(openGoals([goal('Gym', 1, 0), goal('Yoga', 2, 2, null, 30)]), 'Diesen Monat noch offen: 2× Yoga');
  assert.equal(openGoals([goal('Gym', 1, 0)]), 'Alle Ziele erreicht');
});
test('Stunden je Tag', () => {
  const w = weeks([{ start: `${today} 08:00:00`, dur: 3600, type: 'mountain_biking' }], '2026-12-24', today, [], 1);
  assert.equal(w.length, 7); assert.equal(w[6].hours.Anderes, 1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { followed, forecasts, hoursFor } from '../site/stats.js';

const today = '2026-12-30', race = { what: 'Rennen', date: '2027-05-30' }, key = 'Rennen|2027-05-30';
const past = ['2026-12-15', '2026-12-17', '2026-12-19', '2026-12-22', '2026-12-24'].map(date => ({ date, minutes: 60 }));
const did = (n, min = 60) => past.slice(0, n).map(s => ({ start: `${s.date} 08:00:00`, dur: min * 60 }));
const t = { past, profile: { races: [race] }, targets: { [key]: 70 }, plan: { weeks: [], forecasts: [{ key, fitness: 70, text: 'x' }] } };

test('Anteil des Plans zählt je Woche und höchstens ganz', () => {
  assert.equal(followed(t, did(5), today), 1); assert.equal(followed(t, did(5, 200), today), 1); assert.equal(followed(t, did(5, 30), today), .5);
  assert.equal(followed(t, [], today), 0); assert.equal(followed({ past: past.slice(0, 2) }, [], today), null);
});
test('Prognose folgt dem wirklichen Training', () => {
  const at = (acts, now = 50) => forecasts(t, acts, now, today).list[0];
  assert.equal(at(did(5)).value, 70); assert.equal(at(did(5)).state, 'gut');
  const half = at(did(5, 30)); assert.ok(half.value > 33 && half.value < 40); assert.equal(half.state, 'verfehlt');
  assert.equal(at(did(5, 57)).state, 'gut'); assert.equal(at(did(5, 54)).state, 'knapp');
});
test('ohne Prognose im Plan bleibt der Wettkampf sichtbar, vergangene fallen weg', () => {
  assert.equal(forecasts({ ...t, plan: { weeks: [] } }, [], 50, today).list[0].state, undefined);
  assert.equal(forecasts({ ...t, profile: { races: [{ what: 'alt', date: '2026-10-01' }] } }, [], 50, today).list.length, 0);
});
test('Ziel aus dem Plan gilt, Prognose bleibt eigenständig', () => {
  const f = forecasts({ ...t, peakRace: key, plan: { weeks: [], forecasts: [{ key, target: 148, fitness: 94, text: 'x' }] } }, [], 50, today).list[0];
  assert.equal(f.target, 148); assert.equal(f.best, 94); assert.equal(f.state, 'verfehlt'); assert.equal(f.peak, true);
});
test('Nötige Stunden: halten braucht die übliche Belastung, steigern mehr', () => {
  assert.equal(Math.round(hoursFor(50, 50, 100, 50)), 7); assert.ok(hoursFor(148, 47, 60, 50) > hoursFor(148, 47, 200, 50)); assert.equal(hoursFor(50, 50, 0, 50), null);
});

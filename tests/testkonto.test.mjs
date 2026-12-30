import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlan, testData, testSend } from '../site/testkonto.js';
import { reportWeek } from '../site/stats.js';

const now = new Date(2026, 11, 29, 21), profile = { sport: 'Rad', goal: 'Rennen', start: '2026-12-29', seasonStart: '2027-04-01', seasonEnd: '2027-09-30', races: [], minutes: [60, 0, 90, 0, 45, 240, 0] };
test('Plan hält verfügbare Zeit und Zeitraum ein', () => {
  const s = { profile, profileAt: 1 }; makePlan(s, now);
  const all = s.plan.weeks.flatMap(w => w.sessions);
  assert.equal(s.plan.weeks.length, 5); assert.ok(all.length > 15);
  for (const x of all) { const i = (new Date(`${x.date}T12:00`).getDay() + 6) % 7; assert.ok(x.date >= '2026-12-29' && profile.minutes[i] && x.minutes <= profile.minutes[i]); }
});
test('Konto ohne GitHub-Zugang, Eingaben bleiben, Bericht ist fällig', () => {
  let d = testData(now); assert.equal(d.refresh, undefined); assert.equal(d.guest, true); assert.deepEqual(d.training, {});
  testSend({ prefs: { sports: [{ sport: 'Yoga', times: 2, days: 30 }] } }, now); testSend({ profile }, now);
  d = testData(now); assert.equal(d.training.prefs.sports[0].sport, 'Yoga'); assert.equal(reportWeek(d.training, '2026-12-29'), '2026-12-21');
  testSend({ report: { week: '2026-12-21', text: 'gut' } }, now);
  assert.equal(reportWeek(testData(now).training, '2026-12-29'), null);
  assert.equal(testData(new Date(2027, 0, 5)).training.plan.from, '2027-01-04');
});
test('Phasen folgen der Saison', () => {
  const s = { profile }; makePlan(s, now);
  assert.deepEqual(s.plan.phases.map(p => [p.name, p.start, p.end]), [['Aufbau', '2026-12-29', '2027-03-31'], ['Saison', '2027-04-01', '2027-09-30']]);
  const free = { profile: { ...profile, seasonStart: '', seasonEnd: '' } }; makePlan(free, now); assert.equal(free.plan.phases.length, 1);
});

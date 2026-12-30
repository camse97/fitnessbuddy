import test from 'node:test';
import assert from 'node:assert/strict';
import { headline, thisWeek, weeks } from '../site/stats.js';

const today = '2026-12-30', good = [{ name: 'HRV' }, { name: 'Schlaf' }], bad = n => ['HRV', 'Schlaf'].slice(0, n).map(name => ({ name, bad: true }));
const session = (date, intensity = 'Hart') => ({ date, title: 'Intervalle', sport: 'Rad', minutes: 60, intensity, details: '' });
const plan = (...sessions) => ({ plan: { weeks: [{ sessions }] } });
const title = o => headline({ signals: good, training: {}, activities: [], today, ...o }).title;

test('Überschrift folgt Plan und Erholung', () => {
  assert.equal(title({ training: plan(session(today)) }), 'Heute: Intervalle');
  assert.equal(title({ training: plan(session(today)), signals: bad(1) }), 'Heute locker statt hart');
  assert.equal(title({ training: plan(session(today, 'Locker')), signals: bad(1) }), 'Heute: Intervalle');
  assert.equal(title({ training: plan(session(today)), signals: bad(2) }), 'Heute besser ausruhen');
  assert.equal(title({ training: plan(session('2026-12-29'), session('2026-12-31')) }), 'Heute ist trainingsfrei');
  assert.equal(title({ training: plan(session(today)), activities: [{ start: `${today} 08:00:00`, dur: 3600, type: 'mountain_biking' }] }), 'Mountainbike geschafft');
});
test('ohne Plan zählt die Erholung', () => {
  assert.equal(title({}), 'Bereit für eine harte Einheit'); assert.equal(title({ signals: bad(2) }), 'Heute ist Erholung dran');
});
test('diese Woche: gemacht, verschoben, verpasst, offen und zusätzlich', () => {
  const s = (date, sport) => ({ ...session(date), sport }), did = (d, type, dur = 3600) => ({ start: `${d} 08:00:00`, type, dur });
  const t = plan(s('2026-12-28', 'Gravel'), s('2026-12-29', 'Krafttraining'), s('2026-12-30', 'Joggen'), s('2027-01-02', 'Mountainbike'), s('2027-01-05', 'Gravel'));
  const at = acts => thisWeek(t, acts, today).map(x => [x.date.slice(8), x.state, x.on?.slice(8)]);
  assert.deepEqual(at([]), [['28', 'missed', undefined], ['29', 'missed', undefined], ['30', 'today', undefined], ['02', 'open', undefined]]);
  assert.deepEqual(at([did('2026-12-29', 'mountain_biking'), did('2026-12-29', 'strength_training'), did('2026-12-30', 'yoga'), did('2026-12-30', 'running', 300), did('2026-12-27', 'running')]),
    [['28', 'done', '29'], ['29', 'done', '29'], ['30', 'today', undefined], ['30', 'extra', undefined], ['02', 'open', undefined]]);
  assert.deepEqual(thisWeek(undefined, [], today), []);
});
test('Stunden je Tag', () => {
  const w = weeks([{ start: `${today} 08:00:00`, dur: 3600, type: 'mountain_biking' }], '2026-12-24', today, [], 1);
  assert.equal(w.length, 7); assert.equal(w[6].hours.Anderes, 1);
});

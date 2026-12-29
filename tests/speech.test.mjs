import test from 'node:test';
import assert from 'node:assert/strict';
import { dictation, join } from '../site/speech.js';

const res = (...t) => t.map(transcript => ({ 0: { transcript } }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function ui() { const u = { out: '', msg: '', run: false, begin() {}, text: t => { u.out = t; }, say: m => { u.msg = m; }, on: r => { u.run = r; }, alive: () => true }; return u; }
const fake = (behave, extra = {}) => Object.assign(class { start() { setTimeout(() => behave(this), 1); } stop() { setTimeout(() => this.onend?.(), 1); } abort() {} }, extra);

test('Android-Wiederholungen werden zusammengefasst', () => {
  assert.equal(join(res('ich', 'ich fahre', 'ich fahre Rad', 'im Straßenverkehr')), 'ich fahre Rad im Strassenverkehr');
});
test('Zwischenergebnisse erscheinen sofort', async () => {
  const u = ui(), d = dictation(fake(r => r.onresult({ results: res('hallo') })), u);
  d.start(); await sleep(15); assert.equal(u.out, 'hallo'); assert.equal(u.run, true);
  d.stop(); await sleep(15); assert.equal(u.run, false); assert.equal(u.msg, '');
});
for (const [name, behave] of [['Netzfehler', r => { r.onerror({ error: 'network' }); r.onend?.(); }], ['Stille trotz Sprache', r => r.onspeechstart()]]) {
  test(`${name}: Wechsel auf das Gerät`, async () => {
    const u = ui(), S = fake(r => r.processLocally ? r.onresult({ results: res('lokal') }) : behave(r), { available: async () => 'downloadable', install: async () => true });
    const d = dictation(S, u, 20); d.start(); await sleep(70); assert.equal(u.out, 'lokal'); d.cancel();
  });
  test(`${name}: ohne Gerätemodell klare Meldung`, async () => {
    const u = ui(), d = dictation(fake(behave), u, 20); d.start(); await sleep(70);
    assert.equal(u.run, false); assert.match(u.msg, /liefert aber keinen Text.*Windows-Taste/);
  });
}
test('nach einer Pause hört es weiter zu', async () => {
  let n = 0; const u = ui(), d = dictation(fake(r => { n++; r.onresult({ results: res(`Satz ${n}`) }); if (n === 1) r.onend(); }), u);
  d.start(); await sleep(260); assert.equal(n, 2); assert.equal(u.run, true); d.cancel();
});
test('ein zweites Feld beendet das erste', async () => {
  const a = ui(), b = ui(), S = fake(() => {}); const x = dictation(S, a), y = dictation(S, b);
  x.start(); y.start(); assert.equal(a.run, false); assert.equal(b.run, true); y.cancel();
});

import { demoData } from './demo.js';
import { iso, day, addDays, mean, rhythm, ownRhythm, RHYTHM, MAX_SPORTS, BIKES, loadOf, fitness, weeks, advice, range, reportWeek } from './stats.js';
import { isTest, testLogin, testActive, testReset, testData, testSend } from './testkonto.js';
import { planView } from './plan.js';
import { OTHER, BIKE, GROUPS, kind, chain, matches, top, bucket } from './sports.js';

const $ = id => document.getElementById(id);
const nf = (v, n = 0) => v == null ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n });
const short = d => day(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
const long = d => day(d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' });
const hm = sec => { const m = Math.round(sec / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const today = () => iso(new Date());
let data, fit, days = 91, unlocked = null, shown = 30, only = null;

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter(k => k != null));
  return e;
}
function svg(tag, attrs = {}, text) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  return e;
}

// ---------- Diagramm: Linien oder gestapelte Balken über einer gemeinsamen x-Achse ----------
const sizes = new ResizeObserver(list => list.forEach(x => x.target.draw?.()));
function nice(lo, hi) {
  const raw = (hi - lo || 1) / 4, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find(k => k * p >= raw) * p;
  const t = []; for (let v = Math.floor(lo / step) * step; v < hi + step; v += step) t.push(+v.toFixed(6));
  return t;
}
function chart({ title, note, x, label = short, series, bars, band, zero, unit = '', digits = 0, wide }) {
  const box = el('section', { className: wide ? 'wide' : '' }, el('h2', { textContent: title }), el('p', { textContent: note }));
  const all = series.flatMap(s => s.vals).filter(v => v != null);
  if (!all.length) { box.append(el('p', { textContent: 'Für diesen Zeitraum liefert Garmin hier keine Werte.' })); return box; }
  if (series.length > 1 || band) {
    const lg = el('div', { className: 'legend' });
    for (const s of series) { const i = el('i', { className: bars ? 'box' : '' }); i.style.background = s.color; lg.append(el('span', {}, i, s.name)); }
    if (band) { const i = el('i', { className: 'box' }); i.style.background = 'var(--grid)'; lg.append(el('span', {}, i, band.name)); }
    box.append(lg);
  }
  const g = svg('svg', { class: 'chart', tabindex: 0, role: 'img', 'aria-label': `${title}. Werte stehen in der Tabelle darunter.` });
  const sum = i => series.reduce((t, s) => t + (s.vals[i] || 0), 0);
  const tops = bars ? x.map((_, i) => sum(i)) : [...all, ...(band ? [...band.lo, ...band.hi].filter(v => v != null) : [])];
  const ticks = nice(bars || zero ? Math.min(0, ...tops) : Math.min(...tops), Math.max(...tops));
  const step = +(ticks[1] - ticks[0]).toFixed(6), tickDigits = (String(step).split('.')[1] || '').length;
  let at = null, geo;
  g.draw = () => {
    const W = g.clientWidth, H = g.clientHeight; if (!W) return;
    const L = Math.max(40, 8 + 7.5 * Math.max(...ticks.map(t => nf(t, tickDigits).length))), R = 12, T = 10, B = 26, lo = ticks[0], hi = ticks.at(-1), n = x.length, slot = (W - L - R) / n;
    const px = i => L + slot * (i + .5), py = v => T + (hi - v) / (hi - lo) * (H - T - B);
    geo = { L, slot, n, px };
    g.replaceChildren();
    if (band) {
      const pts = x.map((_, i) => i).filter(i => band.lo[i] != null && band.hi[i] != null);
      if (pts.length) g.append(svg('path', { fill: 'var(--grid)', d: 'M' + pts.map(i => `${px(i)},${py(band.hi[i])}`).join('L') + 'L' + pts.reverse().map(i => `${px(i)},${py(band.lo[i])}`).join('L') + 'Z' }));
    }
    for (const t of ticks) {
      g.append(svg('line', { x1: L, x2: W - R, y1: py(t), y2: py(t), stroke: t === 0 ? 'var(--axis)' : 'var(--grid)' }));
      g.append(svg('text', { x: L - 6, y: py(t) + 4, 'text-anchor': 'end' }, nf(t, tickDigits)));
    }
    const every = Math.ceil(n / Math.max(2, Math.floor((W - L) / 90)));
    for (let i = n - 1; i >= 0 && px(i) > L + 14; i -= every) { const edge = px(i) > W - 40; g.append(svg('text', { x: edge ? W - 2 : px(i), y: H - 6, 'text-anchor': edge ? 'end' : 'middle' }, label(x[i]))); }
    if (bars) {
      const w = Math.min(24, Math.max(2, slot - 2));
      x.forEach((_, i) => {
        let base = 0; const seen = series.filter(s => s.vals[i] > 0);
        seen.forEach((s, k) => {
          const y0 = py(base), y1 = py(base += s.vals[i]), last = k === seen.length - 1, h = Math.max(.5, y0 - y1 - (last ? 0 : 2)), r = last ? Math.min(4, h, w / 2) : 0, X = px(i) - w / 2, Y = y0 - h;
          g.append(svg('path', { fill: s.color, opacity: at == null || at === i ? 1 : .55, d: `M${X},${y0}V${Y + r}Q${X},${Y} ${X + r},${Y}H${X + w - r}Q${X + w},${Y} ${X + w},${Y + r}V${y0}Z` }));
        });
      });
    } else for (const s of series) {
      let d = '', pen = false, end;
      s.vals.forEach((v, i) => { if (v == null) { if (!s.join) pen = false; return; } d += `${pen ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`; pen = true; end = i; });
      if (s.dots) s.vals.forEach((v, i) => v != null && g.append(svg('circle', { cx: px(i), cy: py(v), r: 4, fill: s.color, stroke: 'var(--bg)', 'stroke-width': 1.5 })));
      else { g.append(svg('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
        if (end != null) g.append(svg('circle', { cx: px(end), cy: py(s.vals[end]), r: 4.5, fill: s.color, stroke: 'var(--bg)', 'stroke-width': 2 })); }
    }
    if (at != null && !bars) {
      g.append(svg('line', { x1: px(at), x2: px(at), y1: T, y2: H - B, stroke: 'var(--mute)' }));
      for (const s of series) if (s.vals[at] != null) g.append(svg('circle', { cx: px(at), cy: py(s.vals[at]), r: 5, fill: s.color, stroke: 'var(--bg)', 'stroke-width': 2 }));
    }
  };
  const show = (i, cx, cy) => {
    if (i !== at) { at = i; g.draw(); }
    const tip = $('tip'); tip.hidden = i == null; if (i == null) return;
    tip.replaceChildren(el('div', { textContent: (label === short ? long : label)(x[i]) }));
    const row = (name, v, color) => { if (v == null && series.length > 1) return; const k = el('i'); k.style.background = color; tip.append(el('div', {}, k, el('b', { textContent: `${nf(v, digits)}${v == null ? '' : unit}` }), name)); };
    series.forEach(s => row(s.name, s.vals[i], s.color));
    if (band && band.lo[i] != null) tip.append(el('div', { textContent: `${band.name}: ${nf(band.lo[i])}–${nf(band.hi[i])}${unit}` }));
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, cx + 14)) + 'px';
    tip.style.top = Math.max(8, cy - tip.offsetHeight - 14) + 'px';
  };
  const point = e => { const b = g.getBoundingClientRect(); show(Math.max(0, Math.min(geo.n - 1, Math.floor((e.clientX - b.left - geo.L) / geo.slot))), e.clientX, e.clientY); };
  g.addEventListener('pointermove', point); g.addEventListener('pointerdown', point);
  g.addEventListener('pointerleave', () => show(null)); g.addEventListener('blur', () => show(null));
  g.addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!step) return; e.preventDefault();
    const i = Math.max(0, Math.min(x.length - 1, (at ?? x.length) + step)), b = g.getBoundingClientRect(); show(i, b.left + geo.px(i), b.top + 60);
  });
  sizes.observe(g);
  const det = el('details', {}, el('summary', { textContent: 'Als Tabelle' }));
  det.addEventListener('toggle', () => {
    if (!det.open || det.children.length > 1) return;
    const rows = x.map((d, i) => [label(d), ...series.map(s => nf(s.vals[i], digits)), ...(band ? [band.lo[i] == null ? '–' : `${nf(band.lo[i])}–${nf(band.hi[i])}`] : [])]).reverse();
    det.append(el('div', { className: 'scroll' }, table(['Datum', ...series.map(s => s.name), ...(band ? [band.name] : [])], rows)));
  });
  box.append(g, det);
  return box;
}
function table(head, rows) {
  return el('table', {}, el('thead', {}, el('tr', {}, ...head.map(t => el('th', { textContent: t })))),
    el('tbody', {}, ...rows.map(r => el('tr', {}, ...r.map((t, i) => { const c = el('td', { textContent: t }); c.dataset.l = head[i]; return c; })))));
}

// ---------- Ansichten ----------
function todayBox() {
  const r = data.days.find(x => x.d === today()) || {};
  const tile = (name, value, share, text) => el('li', {}, el('b', { textContent: name }), el('strong', { textContent: value }),
    share == null ? null : el('span', { className: 'steps' }, Object.assign(el('i', { className: 'on' }), { style: `flex:0 0 ${Math.min(100, share * 100)}%` })), el('span', { textContent: text }));
  return el('section', { className: 'wide' }, el('h2', { textContent: 'Heute bisher' }), el('ul', { className: 'rhythm two' },
    tile('Schritte', nf(r.steps), r.steps != null && r.goal ? r.steps / r.goal : null, r.steps == null ? 'Heute noch nicht synchronisiert' : r.goal ? `von ${nf(r.goal)} als Tagesziel` : 'seit Mitternacht'),
    tile('Kalorienverbrauch', r.kcal == null ? '–' : `${nf(r.kcal)} kcal`, r.kcal ? (r.active || 0) / r.kcal : null, r.kcal == null ? 'Heute noch nicht synchronisiert' : `davon ${nf(r.active)} kcal durch Bewegung`)));
}
// Über drei Monate hinaus wären Tagesbalken zu schmal: dann ein Balken je Woche mit Tagesschnitt.
function dailyCharts() {
  const weekly = days > 91, by = new Map(data.days.map(r => [r.d, r]));
  const x = weekly ? weeks([], from(), today()).map(r => r.w) : range(from(), today());
  const value = key => x.map(d => weekly ? mean(range(d, addDays(d, 6)).filter(k => k < today()).map(k => by.get(k)?.[key])) : by.get(d)?.[key] ?? null);
  const full = key => mean(range(from(), addDays(today(), -1)).map(d => by.get(d)?.[key]));
  const base = { x, bars: true, label: weekly ? d => 'ab ' + short(d) : short }, per = weekly ? 'Tagesschnitt je Woche. ' : '';
  const kcal = value('kcal'), active = value('active');
  return [
    chart({ ...base, title: 'Schritte pro Tag', note: `${per}Im Schnitt ${nf(full('steps'))} Schritte, ohne heute.`, series: [{ name: 'Schritte', color: COLORS[0], vals: value('steps') }] }),
    chart({ ...base, title: 'Kalorienverbrauch pro Tag', note: `${per}Im Schnitt ${nf(full('kcal'))} kcal, davon ${nf(full('active'))} durch Bewegung.`, unit: ' kcal',
      series: [{ name: 'Ruheverbrauch', color: COLORS[0], vals: kcal.map((k, i) => k == null ? null : k - (active[i] || 0)) }, { name: 'Bewegung', color: COLORS[1], vals: active }] }),
  ];
}
const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];
const stack = (rows, part, keys) => keys.map((k, i) => ({ name: k, color: k === OTHER ? 'var(--axis)' : COLORS[i], vals: rows.map(r => r[part][k]) })).filter(s => s.vals.some(v => v > 0));
function reportHint() {
  const week = reportWeek(data.training, today());
  return week && el('section', { className: 'wide notice' }, el('p', {}, 'Dein Wochenbericht fehlt noch. ', el('a', { href: '#plan', textContent: 'Bericht ausfüllen' })));
}
// ---------- Bevorzugte Sportarten und Ziele ----------
let editing = null, pending = null, undo = null, saved = ''; // pending: gewählt, aber noch nicht im veröffentlichten Stand
const banner = name => { document.documentElement.dataset.banner = name; };
const goals = () => data.training?.prefs?.sports ?? (data.guest ? ownRhythm(data.activities, today()) : RHYTHM);
// Auswahl mit Suche: `counts` stellt Sportarten mit Einheiten voran, `taken` lässt sich nicht erneut wählen.
function pickSport({ value, counts = {}, taken = [], pick }) {
  const box = el('dialog', { className: 'picker' }), list = el('div', { className: 'options' });
  const search = el('input', { type: 'search', placeholder: 'Sportart suchen', autocomplete: 'off' });
  search.setAttribute('aria-label', 'Sportart suchen');
  const option = name => {
    const used = taken.includes(name), b = el('button', { type: 'button', disabled: used, onclick: () => { box.close(); pick(name); } }, name, used ? el('small', { textContent: 'schon gewählt' }) : counts[name] ? el('small', { textContent: counts[name] }) : null);
    b.setAttribute('aria-pressed', name === value); return b;
  };
  const group = (title, names) => names.length ? [el('h3', { textContent: title }), el('div', {}, ...names.map(option))] : [];
  const plain = t => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const fill = () => {
    const q = plain(search.value), found = GROUPS.map(g => [g.name, g.sports.filter(n => !q || plain(n).includes(q) || plain(g.name).includes(q))]);
    const mine = q ? [] : Object.keys(counts).sort((x, y) => counts[y] - counts[x]);
    const out = [...group('Von dir gemacht', mine), ...found.flatMap(([name, names]) => group(name, names.filter(n => !mine.includes(n))))];
    list.replaceChildren(...(out.length ? out : [el('p', { textContent: 'Keine passende Sportart gefunden.' })]));
  };
  search.oninput = () => { fill(); list.scrollTop = 0; };
  search.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (search.value) list.querySelector('button:not(:disabled)')?.click(); } };
  box.setAttribute('aria-label', 'Sportart wählen');
  box.append(el('div', { className: 'head' }, el('h2', { textContent: 'Sportart wählen' }), el('button', { type: 'button', textContent: 'Schliessen', onclick: () => box.close() })), search, list);
  box.onclick = e => { if (e.target === box) box.close(); }; // Klick neben das Fenster
  box.onclose = () => box.remove();
  fill(); document.body.append(box); box.showModal();
}
// Einheiten je Sportart samt übergeordneten, etwa Enduro auch bei Mountainbike und Rad allgemein.
const countSports = list => { const n = {}; for (const a of list) for (const k of chain(kind(a))) if (k !== OTHER) n[k] = (n[k] || 0) + 1; return n; };
const isNew = () => !!data.guest && !data.training?.prefs;
function editButton() {
  return el('button', { textContent: 'Sportarten und Ziele bearbeiten', onclick: () => { if (isNew()) { location.hash = 'uebersicht'; return; } editing = structuredClone(goals()); saved = ''; undo = null; render(); } });
}
function savedNote() {
  const status = el('span', { id: 'saved' }, el('span', { className: 'note', textContent: saved })); status.setAttribute('role', 'status');
  if (pending && saved && !saved.startsWith('Gilt')) status.append(' ', el('button', { textContent: 'Erneut speichern', onclick: () => savePrefs(pending.sports) }));
  if (undo) status.prepend(el('span', { textContent: `${undo.name} entfernt. ` }), el('button', { textContent: 'Rückgängig', onclick: () => savePrefs(undo.sports) }), ' ');
  return status;
}
async function savePrefs(sports, back = null) {
  pending = { sports }; editing = null; only = null; undo = back;
  data.training = { ...data.training, prefs: pending };
  const say = message => { saved = message; const live = $('saved'); if (live) live.querySelector('.note').textContent = message; };
  const text = 'Gilt ab sofort. Wird für deine anderen Geräte gespeichert …', mine = pending;
  saved = text; render();
  await pause(1500); // mehrere schnelle Änderungen zusammen senden
  if (pending !== mine) return;
  const ok = await send({ prefs: mine }, say, text);
  if (pending && pending !== mine) return; // inzwischen erneut geändert
  if (ok) saved = 'Gespeichert.';
  render();
}
const removeSport = name => savePrefs(goals().filter(g => g.sport !== name), { name, sports: goals() });
const SPANS = [[7, 'Woche'], [14, '2 Wochen'], [30, 'Monat'], [365, 'Jahr']];
function prefsForm(first) {
  const rows = editing, counts = countSports(data.activities);
  const button = (textContent, onclick, label) => { const b = el('button', { type: 'button', textContent, onclick }); if (label) b.setAttribute('aria-label', label); return b; };
  const list = rows.map((r, i) => {
    const times = el('input', { type: 'number', min: 0, max: 400, inputMode: 'numeric', value: r.times }), hint = el('small');
    times.setAttribute('aria-label', `Ziel für ${r.sport}`);
    const set = n => { r.times = Math.min(400, Math.max(0, Math.round(n) || 0)); hint.textContent = r.times ? '' : 'ohne Ziel'; };
    const step = n => { set(r.times + n); times.value = r.times; };
    times.oninput = () => set(+times.value); times.onblur = () => { times.value = r.times; }; set(r.times);
    const spans = SPANS.map(([n, name]) => { const b = button(name, () => { r.days = n; spans.forEach(x => x.setAttribute('aria-pressed', x === b)); }); b.setAttribute('aria-pressed', r.days === n); return b; });
    const span = el('div', { className: 'spans' }, ...spans); span.setAttribute('role', 'group'); span.setAttribute('aria-label', `Zeitraum für ${r.sport}`);
    const drop = button('×', () => { rows.splice(i, 1); render(); }, `${r.sport} entfernen`); drop.className = 'drop';
    return el('div', { className: 'pref' }, el('div', {}, el('strong', { textContent: r.sport }), hint), drop,
      el('div', { className: 'count' }, button('−', () => step(-1), 'Weniger'), times, button('+', () => step(1), 'Mehr'), el('span', { textContent: 'mal pro' })), span);
  });
  const add = button('+ Sportart hinzufügen', () => pickSport({ counts, taken: rows.map(x => x.sport), pick: name => { rows.push({ sport: name, times: 1, days: 7 }); render(); } })); add.className = 'add';
  const form = el('form', { className: 'prefs' }, ...list, rows.length < MAX_SPORTS ? add : null,
    el('div', { className: 'weeknav' }, el('button', { className: 'send', textContent: 'Speichern' }), first ? null : button('Abbrechen', () => { editing = null; render(); })));
  form.onsubmit = e => { e.preventDefault(); savePrefs(rows.map(({ sport, times, days }) => ({ sport, times, days }))); };
  return el('section', { className: 'wide' }, el('h2', { textContent: first ? 'Welche Sportarten machst du?' : 'Deine Sportarten und Ziele' }),
    el('p', { textContent: `Wähle bis zu ${MAX_SPORTS} Sportarten und wie oft du sie machen möchtest. Alles Übrige erscheint unter „Anderes“.${first && rows.length ? ' Der Vorschlag stammt aus deinen letzten 8 Wochen.' : ''}` }), form);
}
function rhythmBox() {
  const first = isNew();
  if (first) editing ??= ownRhythm(data.activities, today());
  if (editing) return prefsForm(first);
  const list = rhythm(data.activities, today(), goals().filter(g => g.times)), soon = list.filter(r => r.days <= 14), due = soon.filter(r => r.open);
  const ago = d => { const n = Math.round((day(today()) - day(d)) / 864e5); return n === 0 ? 'heute' : n === 1 ? 'gestern' : `vor ${n} Tagen`; };
  const span = { 7: 'diese Woche', 14: 'letzte 14 Tage', 30: 'diesen Monat', 365: 'dieses Jahr' };
  const rows = list.map(r => {
    const bar = el('span', { className: 'steps' }, ...(r.times > 12 ? [Object.assign(el('i', { className: 'on' }), { style: `flex:0 0 ${Math.min(100, r.done / r.times * 100)}%` })] : Array.from({ length: r.times }, (_, i) => el('i', { className: i < r.done ? 'on' : '' }))));
    if (r.times > 12) bar.classList.add('full');
    return el('li', {}, el('b', { textContent: r.sport }), el('strong', { textContent: `${r.done} von ${r.times}` }), bar,
      el('span', { textContent: `${span[r.days]}, ${r.last ? `zuletzt ${ago(r.last)}` : 'im letzten Jahr noch nie'}` }),
      el('small', { textContent: r.days === 365 ? `Letzte 12 Monate: ${nf(r.average)}` : `Schnitt über 8 Wochen: ${nf(r.average, 1)}${r.days === 30 ? ' pro Monat' : ''}` }));
  });
  const free = goals().filter(g => !g.times).map(g => g.sport);
  return el('section', { className: 'wide' }, el('h2', { textContent: due.length ? `Noch offen: ${due.map(r => `${r.open}× ${r.sport}`).join(', ')}` : soon.length ? 'Dein Rhythmus ist erfüllt' : 'Deine Sportarten' }),
    el('p', { textContent: `Ziele zählen je Kalenderwoche, Monat oder Kalenderjahr, Zweiwochenziele über die letzten 14 Tage. Einheiten ab 15 Minuten zählen.${free.length ? ` Ohne Ziel: ${free.join(', ')}.` : ''}` }), el('ul', { className: 'rhythm' }, ...rows),
    el('div', { className: 'weeknav' }, editButton(), savedNote()));
}
const col = (rows, key, x) => { const by = new Map(rows.map(r => [r.d, r[key]])); return x.map(d => by.get(d) ?? null); };
const smooth = (vals, n = 7) => vals.map((_, i) => { const w = vals.slice(Math.max(0, i - n + 1), i + 1); return w.filter(v => v != null).length >= 3 ? mean(w) : null; });
const from = () => addDays(today(), 1 - days);
const views = {
  uebersicht() {
    const f = fit.filter(r => r.d >= from()), mine = goals().map(g => g.sport), w = weeks(data.activities, from(), today(), mine), lab = d => 'ab ' + short(d), x = w.map(r => r.w);
    const out = [];
    if (f.length) {
      const a = f[0].fit, b = f.at(-1).fit, diff = b - a;
      const form = f.at(-1).form;
      out.push(chart({ wide: true, title: `Deine Fitness ist ${Math.abs(diff) < 1.5 ? 'stabil geblieben' : diff > 0 ? 'gestiegen' : 'gesunken'}`,
        note: `Fitness ${nf(a)} auf ${nf(b)}, aktuelle Form ${form > 0 ? '+' : ''}${nf(form)}. Liegt die Ermüdung über der Fitness, trainierst du gerade mehr als gewohnt. Krafttraining zählt hier eher zu wenig, weil Garmin die Belastung aus dem Puls ableitet.`,
        x: f.map(r => r.d), zero: true, series: [{ name: 'Fitness (42 Tage)', color: 'var(--s1)', vals: f.map(r => r.fit) }, { name: 'Ermüdung (7 Tage)', color: 'var(--s2)', vals: f.map(r => r.tired) }] }));
    } else out.push(chart({ wide: true, title: 'Fitness', note: '', x: [], series: [] }));
    const full = w.filter(r => !r.running), hours = mean(full.map(r => Object.values(r.hours).reduce((t, h) => t + h, 0)));
    out.push(chart({ title: 'Stunden pro Woche', note: `Im Schnitt ${nf(hours, 1)} Stunden. Die laufende Woche ist noch nicht vollständig.`, x, label: lab, bars: true, digits: 1, unit: ' h',
      series: stack(w, 'hours', [...mine, OTHER]) }));
    const riding = w.some(r => BIKES.some(k => r.climb[k] > 0));
    const climb = mean(full.map(r => BIKES.reduce((t, k) => t + r.climb[k], 0)));
    if (riding) out.push(chart({ title: 'Höhenmeter auf dem Rad', note: `Pro Woche, im Schnitt ${nf(climb)} m.`, x, label: lab, bars: true, unit: ' m', series: stack(w, 'climb', BIKES) }));
    const z = k => w.reduce((t, r) => t + r[k], 0), total = z('low') + z('mid') + z('high'), low = total ? z('low') / total * 100 : null;
    out.push(chart({ title: low == null ? 'Intensität' : `${nf(low)} % im lockeren Bereich`, note: 'Zeit in Pulszonen pro Woche, nur Rad und Joggen. Für Ausdauer gilt rund 80 % locker als bewährte Orientierung.', x, label: lab, bars: true, digits: 1, unit: ' h',
      series: [['Locker (Z1–2)', 'low', 'var(--s1)'], ['Mittel (Z3)', 'mid', 'var(--s3)'], ['Hart (Z4–5)', 'high', 'var(--s2)']].map(([name, k, color]) => ({ name, color, vals: w.map(r => r[k]) })) }));
    out.push(...dailyCharts());
    const v = data.vo2.filter(r => r.v != null && r.d >= from());
    out.push(chart({ title: 'VO₂max', note: 'Garmins Schätzung deiner maximalen Sauerstoffaufnahme.' + (v.length ? ` Sie ändert sich nur nach passenden Einheiten, zuletzt am ${short(v.at(-1).d)}` : ''), x: v.map(r => r.d), digits: 1, series: [{ name: 'VO₂max', color: 'var(--s1)', vals: v.map(r => r.v) }] }));
    return out;
  },
  erholung() {
    const x = range(from(), today()), out = [];
    out.push(chart({ wide: true, title: 'Herzfrequenzvariabilität', note: 'Nächtlicher Wert im 7-Tage-Mittel. Bleibt er unter deinem Normalbereich, fehlt meist Erholung.', x, unit: ' ms',
      band: { name: 'Normalbereich', lo: col(data.hrv, 'low', x), hi: col(data.hrv, 'high', x) }, series: [{ name: 'HRV', color: 'var(--s1)', vals: smooth(col(data.hrv, 'avg', x)) }] }));
    out.push(chart({ title: 'Ruhepuls', note: '7-Tage-Mittel. Ein sinkender Trend spricht für bessere Ausdauer.', x, unit: ' bpm', series: [{ name: 'Ruhepuls', color: 'var(--s1)', vals: smooth(col(data.days, 'rhr', x)) }] }));
    const hours = col(data.sleep, 'total', x).map(v => v == null ? null : v / 3600);
    out.push(chart({ title: `${nf(mean(hours), 1)} Stunden Schlaf im Schnitt`, note: '7-Tage-Mittel der Schlafdauer.', x, digits: 1, unit: ' h', series: [{ name: 'Schlaf', color: 'var(--s1)', vals: smooth(hours) }] }));
    out.push(chart({ title: 'Stress im Alltag', note: 'Garmins Stresswert von 0 bis 100, 7-Tage-Mittel.', x, zero: true, series: [{ name: 'Stress', color: 'var(--s1)', vals: smooth(col(data.days, 'stress', x)) }] }));
    out.push(chart({ title: 'Body Battery', note: 'Höchster Wert des Tages, 7-Tage-Mittel.', x, zero: true, series: [{ name: 'Body Battery', color: 'var(--s1)', vals: smooth(col(data.days, 'bb', x)) }] }));
    return out;
  },
  aktivitaeten() {
    const mine = goals().map(g => g.sport), filters = [null, ...mine, OTHER];
    const pick = k => { only = k; shown = 30; render(); };
    const inRange = data.activities.filter(a => a.start.slice(0, 10) >= from());
    const list = data.activities.filter(a => a.start.slice(0, 10) >= from() && (!only || (only === OTHER ? bucket(a, mine) === OTHER : matches(a, only)))).sort((a, b) => a.start < b.start ? 1 : -1);
    const chip = (k, text = k ?? 'Alle') => { const b = el('button', { textContent: text, onclick: () => pick(only === k ? null : k) }); b.setAttribute('aria-pressed', only === k); return b; };
    // Das kleine × nimmt eine Sportart aus der eigenen Auswahl, bei einer nur gesuchten hebt es den Filter auf.
    const removable = (k, onclick) => { const x = el('button', { className: 'x', textContent: '×', title: `${k} entfernen`, onclick }); x.setAttribute('aria-label', `${k} entfernen`); return el('span', { className: 'chip' }, chip(k), x); };
    const extra = only && !filters.includes(only) && !(mine.includes(BIKE) && BIKES.includes(only)) ? removable(only, () => pick(null)) : null;
    const chips = el('div', { className: 'filters' }, el('div', { className: 'chips' }, chip(null), ...mine.map(k => isNew() ? chip(k) : removable(k, () => removeSport(k))), chip(OTHER), extra,
      el('button', { className: 'find', textContent: 'Sportart suchen', onclick: () => pickSport({ value: only, counts: countSports(inRange), pick }) })));
    // „Rad allgemein“ lässt sich nach Radart aufteilen.
    if (mine.includes(BIKE) && only && chain(only).includes(BIKE)) chips.append(el('div', { className: 'chips sub' }, el('span', { textContent: 'Radart' }), ...BIKES.slice(0, 3).filter(k => !mine.includes(k)).map(k => { const b = chip(k); b.onclick = () => pick(only === k ? BIKE : k); return b; })));
    const edit = editing && !isNew() ? prefsForm(false) : null;
    if (!edit) chips.append(el('div', { className: 'weeknav' }, editButton(), savedNote()));
    const sum = k => list.reduce((t, a) => t + (a[k] || 0), 0);
    const pace = a => !a.dist || !a.dur ? '' : top(a) !== BIKE && top(a) !== 'Joggen' ? '' : top(a) === 'Joggen' ? `${hm(a.dur / a.dist * 1000 * 60)} /km` : `${nf(a.dist / a.dur * 3.6, 1)} km/h`;
    const rows = list.slice(0, shown).map(a => [long(a.start), a.name || 'Aktivität', kind(a), hm(a.dur || 0) + ' h', a.dist ? nf(a.dist / 1000, 1) + ' km' : '', pace(a), a.hr ? nf(a.hr) + ' bpm' : '', a.elev ? nf(a.elev) + ' m' : '', nf(loadOf(a))]);
    const box = el('section', { className: 'wide acts' }, chips, el('h2', { textContent: `${nf(list.length)} Einheiten` }), el('p', { textContent: `${nf(sum('dur') / 3600)} Stunden, ${nf(sum('dist') / 1000)} km und ${nf(sum('elev'))} Höhenmeter in diesem Zeitraum. Neueste zuerst${list.length > shown ? `, angezeigt sind ${shown} bis zurück zum ${short(list[shown - 1].start)}` : '.'}` }),
      el('div', { className: 'scroll' }, table(['Datum', 'Einheit', 'Sportart', 'Dauer', 'Distanz', 'Tempo', 'Puls', 'Anstieg', 'Belastung'], rows)));
    if (list.length > shown) { const b = el('button', { textContent: 'Ältere anzeigen' }); b.onclick = () => { shown += 50; render(); }; box.append(b); }
    return edit ? [edit, box] : [box];
  },
  plan: () => planView({ data, el, render, send }),
};

function render() {
  const name = views[location.hash.slice(1)] ? location.hash.slice(1) : 'uebersicht';
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!data) return;
  $('ranges').hidden = name === 'plan';
  document.querySelectorAll('#ranges button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.days === days));
  sizes.disconnect(); $('tip').hidden = true;
  $('top').replaceChildren(...(name === 'uebersicht' ? [reportHint(), rhythmBox(), todayBox()].filter(Boolean) : []));
  $('view').replaceChildren(...views[name]());
}

function start(d) {
  data = d; if (pending) data.training = { ...data.training, prefs: pending };
  banner(!data.guest && !data.demo ? 'mine' : 'beach'); fit = fitness(data.activities, today());
  const a = advice(data, fit, today());
  $('title').textContent = a.title;
  $('state').textContent = data.test ? 'Testkonto mit erfundenen Garmin-Werten. Eingaben bleiben nur in diesem Browser.' : data.demo ? 'Das sind Beispieldaten. Deine Garmin-Werte erscheinen hier nach dem Verbinden.' : Date.now() - Date.parse(data.generated) > 864e5 ? `Seit ${new Date(data.generated).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })} kam nichts Neues von Garmin. Vermutlich ist der Garmin-Schlüssel abgelaufen.` : a.signals.length ? `${data.name ? `Hallo ${data.name}. ` : ''}Einschätzung aus deinen letzten Garmin-Werten.` : 'Synchronisiere deine Uhr, damit hier eine Einschätzung steht.';
  $('signals').replaceChildren(...a.signals.map(s => el('div', { className: s.bad ? 'bad' : '' }, el('dt', { textContent: s.name }), el('dd', { textContent: s.value }), el('p', { textContent: s.why }))));
  const names = { days: 'Tageswerte', sleep: 'Schlaf', hrv: 'HRV', vo2: 'VO₂max' };
  const last = rows => rows.map(r => (r.start || r.d).slice(0, 10)).sort().at(-1);
  const seen = [['Einheit', data.activities], ['Schlaf', data.sleep.filter(r => r.total)], ['Tageswerte', data.days.filter(r => r.rhr)]].map(([n, r]) => `${n} ${r.length ? short(last(r)) : 'keine'}`).join(', ');
  $('stamp').textContent = `Stand ${new Date(data.generated).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })} (neueste Garmin-Daten: ${seen}). ` + (data.missing.length ? `Nicht abrufbar: ${data.missing.map(m => names[m]).join(', ')}. ` : '') + 'Zur Orientierung, kein medizinischer Rat.';
  $('lock').hidden = true; $('main').hidden = $('foot').hidden = false; $('logout').hidden = !!data.demo; $('sync').hidden = !!data.demo; $('reset').hidden = !data.test;
  render();
}

// ---------- Entschlüsselung im Browser ----------
const raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function derive(pw, box) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: raw(box.salt), iterations: box.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const open = async (key, box) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(box.iv) }, key, raw(box.data))));
// Die Datei enthält einen Block je Person. Ein Passwort öffnet nur den eigenen.
async function unlock(key, file) {
  for (const box of [file, ...(file.others || [])]) {
    try { const plain = await open(key, box); unlocked = { key, file: file.iv }; return plain; } catch { /* Block einer anderen Person */ }
  }
  return null;
}
// Gespeichert wird nur ein nicht auslesbarer Schlüssel, nie das Passwort.
function store(mode, run) {
  return new Promise((ok, no) => {
    const r = indexedDB.open('fitnessbudy', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys');
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const q = run(r.result.transaction('keys', mode).objectStore('keys')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); };
  });
}

function lock(box) {
  banner('beach');
  $('title').textContent = 'Fitnessbudy'; $('state').textContent = 'Gib dein Passwort ein, um dein eigenes Dashboard zu öffnen.';
  $('lock').hidden = false; $('pw').focus();
  $('lock').onsubmit = async e => {
    e.preventDefault();
    if (isTest($('pw').value)) { testLogin($('keep').checked); $('pw').value = ''; $('lockmsg').textContent = ''; return start(testData()); }
    $('lockmsg').textContent = 'Wird geöffnet …';
    const key = await derive($('pw').value, box), plain = await unlock(key, box);
    if (!plain) { $('lockmsg').textContent = 'Das Passwort stimmt nicht.'; $('pw').select(); return; }
    $('pw').value = ''; $('lockmsg').textContent = '';
    if ($('keep').checked) await store('readwrite', s => s.put(key, 'key')).catch(() => {});
    start(plain);
  };
}

// ---------- Aktualisieren auf Knopfdruck ----------
const pause = ms => new Promise(ok => setTimeout(ok, ms));
const link = (href, textContent) => el('a', { href, textContent, target: '_blank', rel: 'noopener' });
// Startet den Ablauf bei GitHub und wartet, bis ein Stand online ist, der `arrived` erfüllt.
async function run(say, inputs, arrived, minutes) {
  const r = data.refresh;
  const api = (path, init = {}) => fetch(`https://api.github.com/repos/${r.repo}/actions/${path}`, { ...init, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${r.token}` } });
  try {
    const began = Date.now();
    let failed = 0; // Der neue Stand kann etwas nach dem Ablauf eintreffen
    const res = await api('workflows/dashboard.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs }) });
    if (res.status === 401 || res.status === 403 || res.status === 404) return say('GitHub lehnt den Zugang ab, vermutlich ist der Schlüssel für diesen Knopf abgelaufen.');
    if (!res.ok) return say(`GitHub konnte nicht starten (Fehler ${res.status}).`);
    while (Date.now() - began < minutes * 60e3) {
      await pause(6000);
      const next = await fetch(`data.enc.json?t=${Date.now()}`, { cache: 'no-store' }).catch(() => null);
      const box = next?.ok ? await next.json().catch(() => null) : null;
      if (box && box.iv !== unlocked.file) {
        const plain = await unlock(unlocked.key, box);
        if (!plain) return say('Das Passwort wurde geändert. Lade die Seite neu.');
        if (arrived(plain)) return plain;
      }
      const list = await api('workflows/dashboard.yml/runs?event=workflow_dispatch&per_page=1').then(x => x.ok ? x.json() : null).catch(() => null);
      const last = list?.workflow_runs?.[0];
      if (last && Date.parse(last.created_at) > began - 60e3 && last.status === 'completed' && last.conclusion !== 'success' && ++failed > 2) return say('Die Aktualisierung ist fehlgeschlagen. ', link(last.html_url, 'Protokoll ansehen'));
    }
    say('Das dauert länger als üblich. ', link(`https://github.com/${r.repo}/actions`, 'Stand bei GitHub ansehen'));
  } catch { say('Keine Verbindung zu GitHub. Versuch es später noch einmal.'); }
}
async function refresh() {
  const say = (...parts) => $('syncmsg').replaceChildren(...parts);
  if (data.test) { $('refresh').disabled = true; say('Garmin wird abgefragt …'); await pause(1500); start(testData()); say('Aktualisiert, im Testkonto ohne echte Abfrage.'); $('refresh').disabled = false; return; }
  if (!data.refresh) return say('Der Knopf ist noch nicht eingerichtet. Bis dahin geht es über ', link('https://github.com/camse97/fitnessbuddy/actions/workflows/dashboard.yml', '„Run workflow“ bei GitHub'), '.');
  $('refresh').disabled = true;
  say('Garmin wird abgefragt, das dauert etwa eine Minute …');
  const plain = await run(say, {}, () => true, 5);
  if (plain) { start(plain); say('Aktualisiert.'); }
  $('refresh').disabled = false;
}
// Schickt Angaben oder Bericht an den Ablauf, verschlüsselt mit dem eigenen Schlüssel.
async function send(payload, say, text = 'Wird gespeichert und geplant. Das kann einige Minuten dauern, lass die Seite offen …') {
  if (data.demo) return say('Das sind Beispieldaten. Melde dich an, um einen Plan zu erstellen.');
  if (data.test) {
    say(text); await pause(1500); testSend(payload);
    if (payload.prefs && payload.prefs === pending) pending = null;
    start(testData()); return true;
  }
  if (!data.refresh) return say('Zum Speichern fehlt noch der Zugang für den Knopf „Jetzt aktualisieren“.');
  const what = Object.keys(payload)[0], at = Math.max(Date.now(), (data.training?.seen?.[what] || 0) + 1), iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, unlocked.key, new TextEncoder().encode(JSON.stringify({ at, ...payload }))));
  const b64 = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
  const update = `${b64(iv)}.${b64(sealed)}`;
  if (update.length > 60000) return say('Der Text ist zu lang. Kürze ihn etwas.');
  say(text);
  const plain = await run((...parts) => say(parts.map(p => p.textContent ?? p).join('')), { update }, d => (d.training?.seen?.[what] || 0) >= at, 12);
  if (!plain) return false;
  if (what === 'prefs' && payload.prefs === pending) pending = null;
  start(plain);
  return true;
}

// Der Browser behält Dateien einige Minuten. Ist eine neuere Version online, einmal neu laden.
const version = new URL(import.meta.url).searchParams.get('v');
async function newest() {
  if (!version || editing || location.hash === '#plan' || document.querySelector('dialog')) return;
  const now = await fetch('version.txt', { cache: 'no-store' }).then(r => r.ok ? r.text() : '').catch(() => '');
  try { if (now && now !== version && sessionStorage.version !== now) { sessionStorage.version = now; location.reload(); } } catch { /* privat */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) newest(); });

async function boot() {
  if (testActive()) return start(testData());
  if (document.documentElement.dataset.demo != null) return start(demoData());
  let res;
  try { res = await fetch('data.enc.json', { cache: 'no-cache' }); }
  catch { $('state').textContent = 'Die Daten sind gerade nicht erreichbar. Prüfe deine Verbindung und lade die Seite neu.'; return; }
  if (res.status === 404) return start(demoData());
  if (!res.ok) { $('state').textContent = `Die Daten konnten nicht geladen werden (Fehler ${res.status}).`; return; }
  const box = await res.json();
  const key = await store('readonly', s => s.get('key')).catch(() => null);
  const plain = key?.usages.includes('encrypt') && await unlock(key, box); // null, wenn das Passwort geändert wurde; ältere Schlüssel können nichts senden
  if (plain) return start(plain);
  lock(box);
}

document.querySelectorAll('#ranges button').forEach(b => b.onclick = () => { days = +b.dataset.days; shown = 30; try { localStorage.fitnessbudyDays = days; } catch { /* privat */ } render(); });
try { if ([42, 91, 182, 365].includes(+localStorage.fitnessbudyDays)) days = +localStorage.fitnessbudyDays; } catch { /* privat */ }
$('refresh').onclick = refresh;
$('reset').onclick = () => { testReset(); location.hash = 'uebersicht'; location.reload(); };
$('logout').onclick = async () => { testLogin(false); await store('readwrite', s => s.delete('key')).catch(() => {}); location.reload(); };
addEventListener('hashchange', render);
render();
newest();
boot();

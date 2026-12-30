import { demoData } from './demo.js';
import { iso, day, addDays, mean, monday, thisWeek, BIKES, loadOf, fitness, weeks, advice, hourSports, headline, range, reportWeek } from './stats.js';
import { testReset, testData, testSend } from './testkonto.js';
import { planView, unsaved } from './plan.js';
import { OTHER, BIKE, GROUPS, kind, chain, matches, top, bucket, named } from './sports.js';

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
// Angewählter Balken oder Punkt: Die Werte bewegen sich beim Scrollen mit und verschwinden, sobald er aus dem Bild ist.
let picked = null;
function placeTip() {
  if (!picked) return;
  const tip = $('tip'), b = picked.g.getBoundingClientRect(), x = b.left + picked.x, y = b.top + picked.y;
  if (!picked.g.isConnected || y < 0 || y > innerHeight) return picked.clear();
  tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, x + 14)) + 'px';
  tip.style.top = Math.max(8, y - tip.offsetHeight - 14) + 'px';
}
addEventListener('scroll', placeTip, { passive: true });
document.addEventListener('pointerdown', e => { if (picked && !picked.g.contains(e.target)) picked.clear(); });
function chart({ title, note, x, label = short, series, bars, band, zero, unit = '', digits = 0, wide, control, marks = [], nowAt = null, current = null, currentName = 'Diese Woche', extra = () => null, top = null, empty = 'Für diesen Zeitraum gibt es hier keine Werte.' }) {
  // Immer dieselben sechs Teile, damit Diagramme nebeneinander auf einer Linie liegen.
  const lg = el('div', { className: 'legend' }), box = el('section', { className: wide ? 'tile wide' : 'tile' }, el('h2', { textContent: title }), control ?? el('div'), el('p', { textContent: note }), lg);
  const all = series.flatMap(s => s.vals).filter(v => v != null);
  if (!all.length) { box.append(el('p', { className: 'empty', textContent: empty }), el('div')); return box; }
  if (series.length > 1 || band) {
    for (const s of series) { const i = el('i', { className: bars ? 'box' : '' }); i.style.background = s.color; lg.append(el('span', {}, i, s.name)); }
    if (band) { const i = el('i', { className: 'box' }); i.style.background = 'var(--grid)'; lg.append(el('span', {}, i, band.name)); }
  }
  const g = svg('svg', { class: 'chart', tabindex: 0, role: 'img', 'aria-label': `${title}. Werte stehen in der Tabelle darunter.` });
  const sum = i => series.reduce((t, s) => t + (s.vals[i] || 0), 0);
  const tops = bars ? x.map((_, i) => sum(i)) : [...all, ...(band ? [...band.lo, ...band.hi].filter(v => v != null) : [])];
  const ticks = nice(bars || zero ? Math.min(0, ...tops) : Math.min(...tops), Math.max(...tops, top ?? -Infinity));
  const step = +(ticks[1] - ticks[0]).toFixed(6), tickDigits = (String(step).split('.')[1] || '').length;
  let at = null, geo;
  g.draw = () => {
    const W = g.clientWidth, H = g.clientHeight; if (!W) return;
    const L = Math.max(40, 8 + 7.5 * Math.max(...ticks.map(t => nf(t, tickDigits).length))), R = 12, B = 26, lo = ticks[0], hi = ticks.at(-1), n = x.length, slot = (W - L - R) / n;
    const px = i => L + slot * (i + .5), flags = [], ends = [];
    // Beschriftete Marken, etwa Wettkämpfe: jede rutscht so viele Zeilen nach oben, bis sie frei steht.
    for (const m of marks) { const text = m.text.length > 20 ? m.text.slice(0, 19) + '…' : m.text, w = text.length * 7 + 14, left = Math.max(L, Math.min(W - w, px(m.i) - w / 2)); let row = ends.findIndex(e => e < left); if (row < 0) row = ends.length; ends[row] = left + w + 4; flags.push({ ...m, text, left, w, row }); }
    const T = 10 + (nowAt == null ? 0 : 18) + ends.length * 26, py = v => T + (hi - v) / (hi - lo) * (H - T - B);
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
    if (current != null) g.append(svg('rect', { x: L + slot * current, y: T, width: slot, height: H - B - T, fill: 'var(--current)' }));
    if (nowAt != null) { const X = L + slot * nowAt; g.append(svg('line', { x1: X, x2: X, y1: T - 14, y2: H - B, stroke: 'var(--mute)', 'stroke-dasharray': '4 4' }), svg('text', { x: X + 5, y: T - 6 }, 'geplant'), ...(slot * nowAt > 60 ? [svg('text', { x: X - 5, y: T - 6, 'text-anchor': 'end' }, 'gemacht')] : [])); }
    for (const f of flags) {
      const y = (ends.length - 1 - f.row) * 26 + 2;
      g.append(svg('line', { x1: px(f.i), x2: px(f.i), y1: y + 20, y2: H - B, stroke: 'var(--flag)', 'stroke-width': 1.5 }));
    }
    const every = Math.ceil(n / Math.max(2, Math.floor((W - L) / 90)));
    for (let i = n - 1; i >= 0 && px(i) > L + 14; i -= every) { const edge = px(i) > W - 40; if (current != null && Math.abs(px(i) - px(current)) < 95) continue; g.append(svg('text', { x: edge ? W - 2 : px(i), y: H - 6, 'text-anchor': edge ? 'end' : 'middle' }, label(x[i]))); }
    if (current != null) { const X = px(current), start = X < L + 40, end = X > W - 48; g.append(svg('text', { x: start ? L : end ? W - 2 : X, y: H - 6, 'text-anchor': start ? 'start' : end ? 'end' : 'middle', class: 'current' }, currentName)); }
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
      else { g.append(svg('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-dasharray': s.dash ? '6 6' : 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
        if (end != null) g.append(svg('circle', { cx: px(end), cy: py(s.vals[end]), r: 4.5, fill: s.color, stroke: 'var(--bg)', 'stroke-width': 2 })); }
    }
    for (const f of flags) { const y = (ends.length - 1 - f.row) * 26 + 2; g.append(svg('rect', { x: f.left, y, width: f.w, height: 21, rx: 5, fill: 'var(--flag)' }), svg('text', { x: f.left + f.w / 2, y: y + 15, 'text-anchor': 'middle', class: 'flag' }, f.text)); }
    if (at != null && !bars) {
      g.append(svg('line', { x1: px(at), x2: px(at), y1: T, y2: H - B, stroke: 'var(--mute)' }));
      for (const s of series) if (s.vals[at] != null) g.append(svg('circle', { cx: px(at), cy: py(s.vals[at]), r: 5, fill: s.color, stroke: 'var(--bg)', 'stroke-width': 2 }));
    }
  };
  const show = (i, cx, cy) => {
    if (i != null && picked?.g !== g) { picked?.clear(); picked = { g, clear: () => show(null) }; }
    if (i !== at) { at = i; g.draw(); }
    if (picked?.g !== g) return; // die Werte gehören inzwischen zu einem anderen Diagramm
    const tip = $('tip'); tip.hidden = i == null; if (i == null) { picked = null; return; }
    tip.replaceChildren(el('div', { textContent: (label === short ? long : label)(x[i]) }));
    const row = (name, v, color) => { if (v == null && series.length > 1) return; const k = el('i'); k.style.background = color; tip.append(el('div', {}, k, el('b', { textContent: `${nf(v, digits)}${v == null ? '' : unit}` }), name)); };
    const some = bars && sum(i) > 0; // bei Balken nur, was an diesem Tag vorkommt
    series.filter(s => !some || s.vals[i] > 0).forEach(s => row(s.name, s.vals[i], s.color));
    if (band && band.lo[i] != null) tip.append(el('div', { textContent: `${band.name}: ${nf(band.lo[i])}–${nf(band.hi[i])}${unit}` }));
    const more = extra(i); if (more) tip.append(el('div', { textContent: more }));
    const b = g.getBoundingClientRect(); picked.x = cx - b.left; picked.y = cy - b.top; placeTip();
  };
  const point = e => { if (!geo) return; const b = g.getBoundingClientRect(); show(Math.max(0, Math.min(geo.n - 1, Math.floor((e.clientX - b.left - geo.L) / geo.slot))), e.clientX, e.clientY); };
  // Maus: Werte unter dem Zeiger. Finger: antippen oder seitlich ziehen, danach bleiben sie stehen. Senkrechtes Wischen scrollt nur.
  let finger = null;
  const lift = () => { clearTimeout(finger?.timer); finger = null; };
  g.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return point(e); lift(); finger = { x: e.clientX, timer: setTimeout(() => { if (finger) finger.on = true; point(e); }, 150) }; });
  g.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') return point(e); if (finger && (finger.on || Math.abs(e.clientX - finger.x) > 8)) { finger.on = true; clearTimeout(finger.timer); point(e); } });
  g.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse' && finger) { lift(); point(e); } });
  g.addEventListener('pointercancel', lift);
  g.addEventListener('pointerdown', () => g.classList.add('pointer')); // Rahmen nur bei Bedienung mit der Tastatur
  g.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') show(null); });
  g.addEventListener('contextmenu', e => { if (e.pointerType !== 'mouse') e.preventDefault(); });
  g.addEventListener('blur', () => show(null));
  g.addEventListener('keydown', e => {
    g.classList.remove('pointer');
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!step || !geo) return; e.preventDefault();
    const i = Math.max(0, Math.min(x.length - 1, (at ?? x.length) + step)), b = g.getBoundingClientRect(); show(i, b.left + geo.px(i), b.top + 60);
  });
  sizes.observe(g);
  const det = el('details', {}, el('summary', { textContent: 'Als Tabelle' }));
  det.addEventListener('toggle', () => {
    if (!det.open || det.children.length > 1) return;
    const rows = x.map((d, i) => [label(d), ...series.map(s => nf(s.vals[i], digits)), ...(band ? [band.lo[i] == null ? '–' : `${nf(band.lo[i])}–${nf(band.hi[i])}`] : [])]);
    // Rückblicke beginnen mit dem Neuesten, die Saison läuft von früh nach spät und öffnet bei der aktuellen Woche.
    if (current == null) rows.reverse();
    const wrap = el('div', { className: 'scroll' }, table(['Datum', ...series.map(s => s.name), ...(band ? [band.name] : [])], rows)); det.append(wrap);
    if (current != null) { const row = wrap.querySelectorAll('tbody tr')[current]; row.className = 'current'; row.setAttribute('aria-current', 'date'); wrap.scrollTop = row.offsetTop - 60; }
  });
  box.append(g, det);
  return box;
}
function table(head, rows) {
  return el('table', {}, el('thead', {}, el('tr', {}, ...head.map(t => el('th', { textContent: t })))),
    el('tbody', {}, ...rows.map(r => el('tr', {}, ...r.map((t, i) => { const c = el('td', { textContent: t }); c.dataset.l = head[i]; return c; })))));
}

// ---------- Zeitraum: für alle Diagramme oder je Diagramm ----------
const PERIODS = [[7, '1 W', '1 Woche'], [14, '2 W', '2 Wochen'], [30, '1 M', '1 Monat'], [91, '3 M', '3 Monate'], [182, '6 M', '6 Monate'], [365, '1 J', '1 Jahr']];
let own = {}; // Diagramm → eigener Zeitraum
const known = n => PERIODS.some(p => p[0] === n);
function keepPeriods() { try { localStorage.fitnessbudyDays = days; localStorage.fitnessbudyOwn = JSON.stringify(own); } catch { /* privat */ } }
function widget(key, build, fallback) {
  const make = () => {
    const now = own[key] ?? fallback ?? days, control = el('div', { className: 'periods' });
    control.setAttribute('role', 'group');
    const opts = build(now); control.setAttribute('aria-label', `Zeitraum für ${opts.title}`);
    const box = chart({ ...opts, control }); if (opts.className) box.classList.add(opts.className);
    control.append(...PERIODS.map(([n, text, name]) => {
      const b = el('button', { type: 'button', textContent: text, title: name, onclick: () => {
        own[key] = n; keepPeriods(); $('tip').hidden = true;
        const g = box.querySelector('svg.chart'); if (g) sizes.unobserve(g);
        const next = make(); box.replaceWith(next); next.querySelector('.periods [aria-pressed=true]').focus({ preventScroll: true }); showRanges();
      } });
      b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', n === now); return b;
    }));
    return box;
  };
  return make();
}
function showRanges() {
  const name = location.hash.slice(1), list = name === 'aktivitaeten';
  $('ranges').classList.toggle('list', list);
  $('ranges').querySelector('span').textContent = list ? 'Zeitraum' : 'Alle Diagramme';
  document.querySelectorAll('#ranges button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.days === days && (list || !Object.entries(own).some(([key, n]) => key !== 'season' && n !== days))));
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
function dailyChart(kind, n) {
  const weekly = n > 91, by = new Map(data.days.map(r => [r.d, r]));
  const x = weekly ? weeks([], from(n), today()).map(r => r.w) : range(from(n), today());
  const value = key => x.map(d => weekly ? mean(range(d, addDays(d, 6)).filter(k => k < today()).map(k => by.get(k)?.[key])) : by.get(d)?.[key] ?? null);
  const full = key => mean(range(from(n), addDays(today(), -1)).map(d => by.get(d)?.[key]));
  const base = { x, bars: true, label: weekly ? d => 'ab ' + short(d) : short }, per = weekly ? 'Tagesschnitt je Woche. ' : '';
  const kcal = value('kcal'), active = value('active');
  return kind === 'steps'
    ? { ...base, title: 'Schritte pro Tag', note: `${per}Im Schnitt ${nf(full('steps'))} Schritte, ohne heute.`, series: [{ name: 'Schritte', color: COLORS[0], vals: value('steps') }] }
    : { ...base, title: 'Kalorienverbrauch pro Tag', note: `${per}Im Schnitt ${nf(full('kcal'))} kcal, davon ${nf(full('active'))} durch Bewegung.`, unit: ' kcal',
      series: [{ name: 'Ruheverbrauch', color: COLORS[0], vals: kcal.map((k, i) => k == null ? null : k - (active[i] || 0)) }, { name: 'Bewegung', color: COLORS[1], vals: active }] };
}
const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
// Jede Sportart behält möglichst überall ihre Farbe: Es zählt die Reihenfolge nach Dauer im letzten Jahr.
function sportColors(names) {
  const order = hourSports(data.activities, [], Infinity).names, taken = new Set();
  order.push(...names.filter(n => !order.includes(n)));
  return new Map([...names].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(n => {
    let i = order.indexOf(n) % COLORS.length; while (taken.has(i)) i = (i + 1) % COLORS.length;
    taken.add(i); return [n, COLORS[i]];
  }));
}
const stack = (rows, part, keys) => keys.map((k, i) => ({ name: k, color: k === OTHER ? 'var(--axis)' : COLORS[i], vals: rows.map(r => r[part][k]) })).filter(s => s.vals.some(v => v > 0));
function reportHint() {
  const week = reportWeek(data.training, today());
  return week && el('section', { className: 'wide notice' }, el('p', {}, 'Dein Feedback zur Woche fehlt noch. ', el('a', { href: '#plan', textContent: 'Feedback geben' })));
}
// ---------- Sportarten und Woche ----------
const banner = name => { document.documentElement.dataset.banner = name; };
// Auswahl mit Suche: `counts` stellt Sportarten mit Einheiten voran.
function pickSport({ value, counts = {}, pick }) {
  const box = el('dialog', { className: 'picker' }), list = el('div', { className: 'options' });
  const search = el('input', { type: 'search', placeholder: 'Sportart suchen', autocomplete: 'off' });
  search.setAttribute('aria-label', 'Sportart suchen');
  const option = name => {
    const b = el('button', { type: 'button', onclick: () => { box.close(); pick(name); } }, name, counts[name] ? el('small', { textContent: counts[name] }) : null);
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
// Einheiten dieser Woche: geplante mit ihrem Stand, dazu alles, was sonst noch gemacht wurde.
function weekBox() {
  const list = thisWeek(data.training, data.activities, today()), planned = list.filter(s => s.state !== 'extra'), colors = sportColors([...new Set(list.map(s => named(s.sport)))]);
  const time = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`, name = d => day(d).toLocaleDateString('de-DE', { weekday: 'long' });
  const state = s => ({ done: `✓ Gemacht${s.on && s.on !== s.date ? ` am ${name(s.on)}` : ''}, ${time(s.did ?? 0)}`, extra: planned.length ? '✓ Zusätzlich gemacht' : '✓ Gemacht', today: 'Heute geplant', open: 'Noch offen', missed: 'Nicht gemacht' })[s.state];
  const cards = list.map(s => {
    const li = el('li', { className: s.state }, el('span', { textContent: s.date === today() ? `Heute, ${name(s.date)}` : name(s.date) }), el('b', { textContent: s.title }),
      el('span', { textContent: [named(s.sport) === named(s.title) ? null : s.sport, time(s.minutes), s.intensity].filter(Boolean).join(', ') }), el('em', { textContent: state(s) }));
    li.style.borderColor = colors.get(named(s.sport)) ?? 'var(--axis)'; return li;
  });
  const plan = data.training?.plan, next = plan?.weeks.flatMap(w => w.sessions).filter(s => s.date > addDays(monday(today()), 6)).sort((a, b) => a.date < b.date ? -1 : 1)[0];
  const hint = !plan ? el('p', {}, 'Du hast noch keinen Trainingsplan. ', el('a', { href: '#plan', textContent: 'Plan erstellen' })) : planned.length ? null
    : el('p', { textContent: `Für diese Woche ist nichts geplant.${next ? ` Die nächste Einheit ist am ${day(next.date).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}: ${next.title}.` : ''}` });
  return el('section', { className: 'wide' }, el('h2', { textContent: planned.length ? `Diese Woche: ${planned.filter(s => s.state === 'done').length} von ${planned.length} Einheiten gemacht` : 'Diese Woche' }), hint, cards.length ? el('ul', { className: 'thisweek' }, ...cards) : null);
}
const col = (rows, key, x) => { const by = new Map(rows.map(r => [r.d, r[key]])); return x.map(d => by.get(d) ?? null); };
const smooth = (vals, n = 7) => vals.map((_, i) => { const w = vals.slice(Math.max(0, i - n + 1), i + 1); return w.filter(v => v != null).length >= 3 ? mean(w) : null; });
const from = (n = days) => addDays(today(), 1 - n);
const views = {
  uebersicht() {
    // Bis einen Monat ein Balken je Tag, darüber je Woche.
    const bars = (n, names = []) => { const daily = n <= 30, w = weeks(data.activities, from(n), today(), names, daily ? 1 : 7); return { daily, w, base: { x: w.map(r => r.w), label: daily ? short : d => 'ab ' + short(d), bars: true } }; };
    const amount = (daily, w, value, digits, unit) => { const all = w.map(value), sum = all.reduce((t, v) => t + v, 0); return daily ? `Zusammen ${nf(sum, digits)} ${unit}.` : `Im Schnitt ${nf(mean(w.filter(r => !r.running).map(value)), digits)} ${unit}, ohne die laufende Woche.`; };
    const total = part => r => Object.values(r[part]).reduce((t, v) => t + v, 0);
    const out = [widget('fitness', n => {
      const f = fit.filter(r => r.d >= from(n)); if (!f.length) return { wide: true, title: 'Fitness', note: '', x: [], series: [] };
      const a = f[0].fit, b = f.at(-1).fit, diff = b - a, form = f.at(-1).form;
      return { wide: true, title: `Deine Fitness ist ${Math.abs(diff) < 1.5 ? 'stabil geblieben' : diff > 0 ? 'gestiegen' : 'gesunken'}`,
        note: `Fitness ${nf(a)} auf ${nf(b)}, aktuelle Form ${form > 0 ? '+' : ''}${nf(form)}. Liegt die Ermüdung über der Fitness, trainierst du gerade mehr als gewohnt.`,
        x: f.map(r => r.d), zero: true, series: [{ name: 'Fitness (42 Tage)', color: 'var(--s1)', vals: f.map(r => r.fit) }, { name: 'Ermüdung (7 Tage)', color: 'var(--s2)', vals: f.map(r => r.tired) }] };
    }), widget('hours', n => {
      const first = bars(n).w[0].w, { names, rest } = hourSports(data.activities.filter(a => a.start.slice(0, 10) >= first), []), { daily, w, base } = bars(n, names), colors = sportColors(names);
      return { ...base, title: `Stunden pro ${daily ? 'Tag' : 'Woche'}`, note: amount(daily, w, total('hours'), 1, 'Stunden') + (rest.length ? ` „Anderes“: ${rest.join(', ')}.` : ''), digits: 1, unit: ' h', series: stack(w, 'hours', [...names, OTHER]).map(s => ({ ...s, color: colors.get(s.name) ?? s.color })) };
    })];
    if (data.activities.some(a => top(a) === BIKE && a.elev > 0)) out.push(widget('climb', n => {
      const { daily, w, base } = bars(n);
      return { ...base, title: 'Höhenmeter auf dem Rad', note: `Pro ${daily ? 'Tag' : 'Woche'}. ${amount(daily, w, total('climb'), 0, 'm')}`, unit: ' m', series: stack(w, 'climb', BIKES) };
    }));
    out.push(widget('zones', n => {
      const { daily, w, base } = bars(n), z = k => w.reduce((t, r) => t + r[k], 0), all = z('low') + z('mid') + z('high');
      return { ...base, title: all ? `${nf(z('low') / all * 100)} % im lockeren Bereich` : 'Intensität', note: `Zeit in Pulszonen pro ${daily ? 'Tag' : 'Woche'}, nur Rad und Joggen. Gut sind rund 80 % locker.`, digits: 1, unit: ' h',
        series: all ? [['Locker (Z1–2)', 'low', 'var(--s1)'], ['Mittel (Z3)', 'mid', 'var(--s3)'], ['Hart (Z4–5)', 'high', 'var(--s2)']].map(([name, k, color]) => ({ name, color, vals: w.map(r => r[k]) })) : [] };
    }), widget('steps', n => dailyChart('steps', n)), widget('kcal', n => dailyChart('kcal', n)), widget('vo2', n => {
      const v = data.vo2.filter(r => r.v != null && r.d >= from(n));
      return { title: 'VO₂max', note: 'Garmins Schätzung deiner maximalen Sauerstoffaufnahme.' + (v.length ? ` Zuletzt am ${short(v.at(-1).d)}` : ''), x: v.map(r => r.d), digits: 1, series: [{ name: 'VO₂max', color: 'var(--s1)', vals: v.map(r => r.v) }] };
    }));
    return out;
  },
  erholung() {
    // Bis einen Monat die Tageswerte, darüber das 7-Tage-Mittel. Der Vorlauf verhindert eine Lücke am Anfang.
    const line = (n, rows, field, name, scale = v => v) => {
      const x = range(from(n), today()), raw = col(rows, field, range(addDays(x[0], -6), today())).map(v => v == null ? null : scale(v));
      const vals = n <= 30 ? raw.slice(6) : smooth(raw).slice(6);
      return { x, how: n <= 30 ? 'Tageswerte' : '7-Tage-Mittel', series: [{ name, color: 'var(--s1)', vals, join: n <= 30 }], average: mean(raw.slice(6)) };
    };
    const simple = (key, name, text, opts) => widget(key, n => { const { how, average, ...rest } = line(n, data.days, key, name); return { title: name, ...rest, ...opts, note: `${how}. ${text}` }; });
    return [
      widget('hrv', n => { const { how, average, ...rest } = line(n, data.hrv, 'avg', 'HRV'); return { ...rest, wide: true, title: 'Herzfrequenzvariabilität', note: `${how} der Nacht. Bleibt die HRV unter deinem Normalbereich, fehlt meist Erholung.`, unit: ' ms', band: { name: 'Normalbereich', lo: col(data.hrv, 'low', rest.x), hi: col(data.hrv, 'high', rest.x) } }; }),
      simple('rhr', 'Ruhepuls', 'Ein sinkender Trend spricht für bessere Ausdauer.', { unit: ' bpm' }),
      widget('sleep', n => { const { how, average, ...rest } = line(n, data.sleep, 'total', 'Schlaf', v => v / 3600); return { ...rest, title: average == null ? 'Schlaf' : `${nf(average, 1)} Stunden Schlaf im Schnitt`, note: `${how} der Schlafdauer.`, digits: 1, unit: ' h' }; }),
      simple('stress', 'Stress', 'Garmins Stresswert von 0 bis 100.', { title: 'Stress im Alltag', zero: true }),
      simple('bb', 'Body Battery', 'Höchster Wert des Tages.', { zero: true }),
    ];
  },
  aktivitaeten() {
    // Zur Auswahl stehen die fünf häufigsten Sportarten des letzten Jahres, alle übrigen findet die Suche.
    const often = {}; for (const a of data.activities) if (kind(a) !== OTHER) often[kind(a)] = (often[kind(a)] || 0) + 1;
    const mine = Object.keys(often).sort((a, b) => often[b] - often[a]).slice(0, 5), filters = [null, ...mine, OTHER];
    const pick = k => { only = k; shown = 30; render(); };
    const inRange = data.activities.filter(a => a.start.slice(0, 10) >= from());
    const list = data.activities.filter(a => a.start.slice(0, 10) >= from() && (!only || (only === OTHER ? bucket(a, mine) === OTHER : matches(a, only)))).sort((a, b) => a.start < b.start ? 1 : -1);
    const chip = (k, text = k ?? 'Alle') => { const b = el('button', { textContent: text, onclick: () => pick(only === k ? null : k) }); b.setAttribute('aria-pressed', only === k); return b; };
    // Das kleine × hebt den Filter einer gesuchten Sportart auf.
    const removable = (k, onclick) => { const x = el('button', { className: 'x', textContent: '×', title: `${k} entfernen`, onclick }); x.setAttribute('aria-label', `${k} entfernen`); return el('span', { className: 'chip' }, chip(k), x); };
    const extra = only && !filters.includes(only) ? removable(only, () => pick(null)) : null;
    const chips = el('div', { className: 'filters' }, el('span', { className: 'name', textContent: 'Sportart' }), el('div', { className: 'chips' }, chip(null), ...mine.map(k => chip(k)), chip(OTHER), extra,
      el('button', { className: 'find', textContent: 'Sportart suchen', onclick: () => pickSport({ value: only, counts: countSports(inRange), pick }) })));
    const sum = k => list.reduce((t, a) => t + (a[k] || 0), 0);
    const pace = a => !a.dist || !a.dur ? '' : top(a) !== BIKE && top(a) !== 'Joggen' ? '' : top(a) === 'Joggen' ? `${hm(a.dur / a.dist * 1000 * 60)} /km` : `${nf(a.dist / a.dur * 3.6, 1)} km/h`;
    const rows = list.slice(0, shown).map(a => [long(a.start), a.name || 'Aktivität', kind(a), hm(a.dur || 0) + ' h', a.dist ? nf(a.dist / 1000, 1) + ' km' : '', pace(a), a.hr ? nf(a.hr) + ' bpm' : '', a.elev ? nf(a.elev) + ' m' : '', nf(loadOf(a))]);
    const box = el('section', { className: 'wide acts' }, chips, el('h2', { textContent: `${nf(list.length)} Einheiten` }), el('p', { textContent: `${nf(sum('dur') / 3600)} Stunden, ${nf(sum('dist') / 1000)} km und ${nf(sum('elev'))} Höhenmeter in diesem Zeitraum. Neueste zuerst${list.length > shown ? `, angezeigt sind ${shown} bis zurück zum ${short(list[shown - 1].start)}` : '.'}` }),
      el('div', { className: 'scroll' }, table(['Datum', 'Einheit', 'Sportart', 'Dauer', 'Distanz', 'Tempo', 'Puls', 'Anstieg', 'Belastung'], rows)));
    if (list.length > shown) { const b = el('button', { textContent: 'Ältere anzeigen' }); b.onclick = () => { shown += 50; render(); }; box.append(b); }
    return [box];
  },
  plan: () => planView({ data, el, render, send, chart, widget, sportColors }),
};

function render() {
  const name = views[location.hash.slice(1)] ? location.hash.slice(1) : 'uebersicht';
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!data) return;
  $('ranges').hidden = name === 'plan'; showRanges(); head();
  sizes.disconnect(); $('tip').hidden = true;
  $('top').replaceChildren(...(name === 'uebersicht' ? [reportHint(), weekBox(), todayBox()].filter(Boolean) : []));
  $('view').replaceChildren(...views[name]());
}

// Folgt bei jedem Zeichnen dem Plan, der Erholung und den Zielen, also auch gleich nach einer Änderung.
function head() {
  const a = advice(data, fit, today()), h = headline({ signals: a.signals, training: data.training, activities: data.activities, today: today() });
  const old = !data.test && !data.demo && Date.now() - Date.parse(data.generated) > 864e5;
  $('title').textContent = h.title;
  $('state').textContent = [data.name && !data.test ? `Hallo ${data.name}.` : '', h.text, data.test ? 'Testkonto mit erfundenen Garmin-Werten.' : data.demo ? 'Das sind Beispieldaten.' : old ? `Seit ${new Date(data.generated).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })} kam nichts Neues von Garmin. Vermutlich ist der Garmin-Schlüssel abgelaufen.` : ''].filter(Boolean).join(' ');
  $('signals').replaceChildren(...a.signals.map(s => el('div', { className: s.bad ? 'bad' : '' }, el('dt', { textContent: s.name }), el('dd', { textContent: s.value }), el('p', { textContent: s.why }))));
}
function start(d) {
  data = d;
  banner(!data.guest && !data.demo ? 'mine' : 'beach'); fit = fitness(data.activities, today());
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
    try { const plain = await open(key, box); unlocked = { key, file: file.iv }; return plain.test ? testData() : plain; } catch { /* Block einer anderen Person */ }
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
async function run(say, inputs, arrived, minutes, accepted = () => {}) {
  const r = data.refresh;
  const api = (path, init = {}) => fetch(`https://api.github.com/repos/${r.repo}/actions/${path}`, { ...init, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${r.token}` } });
  try {
    const began = Date.now();
    let failed = 0; // Der neue Stand kann etwas nach dem Ablauf eintreffen
    const res = await api('workflows/dashboard.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs }) });
    if (res.status === 401 || res.status === 403 || res.status === 404) return say('GitHub lehnt den Zugang ab, vermutlich ist der Schlüssel für diesen Knopf abgelaufen.');
    if (!res.ok) return say(`GitHub konnte nicht starten (Fehler ${res.status}).`);
    accepted();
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
async function send(payload, say, text = 'Wird gespeichert und geplant. Das kann einige Minuten dauern, lass die Seite offen …', accepted = () => {}) {
  if (data.demo) return say('Das sind Beispieldaten. Melde dich an, um einen Plan zu erstellen.');
  if (data.test) {
    say(text); await pause(500); testSend(payload); accepted();
    start(testData()); return true;
  }
  if (!data.refresh) return say('Zum Speichern fehlt noch der Zugang für den Knopf „Jetzt aktualisieren“.');
  const what = Object.keys(payload)[0], at = Math.max(Date.now(), (data.training?.seen?.[what] || 0) + 1), iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, unlocked.key, new TextEncoder().encode(JSON.stringify({ at, ...payload }))));
  const b64 = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
  const update = `${b64(iv)}.${b64(sealed)}`;
  if (update.length > 60000) return say('Der Text ist zu lang. Kürze ihn etwas.');
  say(text);
  const plain = await run((...parts) => say(parts.map(p => p.textContent ?? p).join('')), { update }, d => (d.training?.seen?.[what] || 0) >= at, 12, accepted);
  if (!plain) return false;
  start(plain);
  return true;
}

// Der Browser behält Dateien einige Minuten. Ist eine neuere Version online, einmal neu laden.
const version = new URL(import.meta.url).searchParams.get('v');
async function newest() {
  if (!version || unsaved() || document.querySelector('dialog')) return;
  const now = await fetch('version.txt', { cache: 'no-store' }).then(r => r.ok ? r.text() : '').catch(() => '');
  try { if (now && now !== version && sessionStorage.version !== now) { sessionStorage.version = now; location.reload(); } } catch { /* privat */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) newest(); });

async function boot() {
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

document.querySelectorAll('#ranges button').forEach(b => b.onclick = () => { days = +b.dataset.days; shown = 30; if (location.hash !== '#aktivitaeten') own = own.season ? { season: own.season } : {}; keepPeriods(); render(); });
try {
  if (known(+localStorage.fitnessbudyDays)) days = +localStorage.fitnessbudyDays;
  own = Object.fromEntries(Object.entries(JSON.parse(localStorage.fitnessbudyOwn || '{}')).filter(([, n]) => known(n)));
} catch { /* privat */ }
$('refresh').onclick = refresh;
$('reset').onclick = () => { testReset(); location.hash = 'uebersicht'; location.reload(); };
$('logout').onclick = async () => { await store('readwrite', s => s.delete('key')).catch(() => {}); location.reload(); };
addEventListener('hashchange', () => { render(); newest(); }); addEventListener('focus', newest);
render();
newest();
boot();

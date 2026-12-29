// Reine Berechnungen ohne DOM, damit sie testbar bleiben.
export const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
export const day = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const x = day(s); x.setDate(x.getDate() + n); return iso(x); };
export const monday = s => addDays(s, -((day(s).getDay() + 6) % 7));
export const mean = a => { const b = a.filter(v => v != null); return b.length ? b.reduce((x, y) => x + y, 0) / b.length : null; };

export function sport(type = '') {
  type = type || '';
  if (/run|treadmill/.test(type)) return 'Laufen';
  if (/cycl|bik|ride|bmx/.test(type)) return 'Rad';
  return 'Anderes';
}

// Garmins Trainingsbelastung; fehlt sie, eine Schätzung aus Zeit in Pulszonen.
export function loadOf(a) {
  if (a.load != null) return a.load;
  return (a.z || []).reduce((sum, sec, i) => sum + sec / 60 * [.5, 1, 1.8, 3, 4][i], 0);
}

export function range(from, to) { const r = []; for (let d = from; d <= to; d = addDays(d, 1)) r.push(d); return r; }

// Fitness = 42-Tage-Mittel, Ermüdung = 7-Tage-Mittel (exponentiell gewichtet), Form = Differenz.
export function fitness(activities, to) {
  if (!activities.length) return [];
  const by = {};
  for (const a of activities) { const d = a.start.slice(0, 10); by[d] = (by[d] || 0) + loadOf(a); }
  const days = range(Object.keys(by).sort()[0], to);
  const seed = mean(days.slice(0, 28).map(d => by[d] || 0));
  let fit = seed, tired = seed;
  return days.map(d => {
    const load = by[d] || 0;
    fit += (load - fit) / 42; tired += (load - tired) / 7;
    return { d, load, fit, tired, form: fit - tired };
  });
}

export function weeks(activities, from, to) {
  const out = [];
  for (let w = monday(from); w <= to; w = addDays(w, 7)) {
    const end = addDays(w, 6), list = activities.filter(a => a.start.slice(0, 10) >= w && a.start.slice(0, 10) <= end);
    const row = { w, end, running: end > to, Laufen: 0, Rad: 0, Anderes: 0, km: 0, low: 0, mid: 0, high: 0 };
    for (const a of list) {
      row[sport(a.type)] += (a.dur || 0) / 3600;
      const z = a.z || [0, 0, 0, 0, 0];
      row.low += (z[0] + z[1]) / 3600; row.mid += z[2] / 3600; row.high += (z[3] + z[4]) / 3600;
    }
    out.push(row);
  }
  return out;
}

const recent = (rows, key, today) => rows.filter(r => r[key] != null && r.d >= addDays(today, -1)).at(-1);

// Tagesempfehlung aus bis zu vier Signalen. Jedes Signal nennt seinen Grund.
export function advice(data, fit, today) {
  const signals = [];
  const h = recent(data.hrv, 'avg', today);
  if (h && h.low != null) signals.push({ name: 'HRV', bad: h.avg < h.low, value: `${h.avg} ms`, why: h.avg < h.low ? `unter deinem Normalbereich ab ${h.low} ms` : h.high != null && h.avg > h.high ? 'über deinem Normalbereich' : 'im Normalbereich' });
  const r = recent(data.days, 'rhr', today);
  if (r) {
    const base = mean(data.days.filter(x => x.d < r.d && x.d >= addDays(r.d, -28)).map(x => x.rhr));
    if (base != null) { const diff = Math.round(r.rhr - base); signals.push({ name: 'Ruhepuls', bad: diff >= 4, value: `${r.rhr} bpm`, why: diff ? `${Math.abs(diff)} ${diff > 0 ? 'über' : 'unter'} dem 4-Wochen-Mittel` : 'wie im 4-Wochen-Mittel' }); }
  }
  const s = recent(data.sleep, 'total', today);
  if (s) { const min = Math.round(s.total / 60); signals.push({ name: 'Schlaf', bad: s.total < 6 * 3600 || (s.score != null && s.score < 60), value: `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`, why: s.score != null ? `Schlafwert ${s.score} von 100` : 'letzte Nacht' }); }
  const f = fit.at(-1);
  if (f && f.fit > 5) { const ratio = f.tired / f.fit; signals.push({ name: 'Belastung', bad: ratio > 1.35, value: `${Math.round(ratio * 100)} %`, why: ratio > 1.35 ? 'letzte Woche deutlich über deinem Niveau' : ratio < .8 ? 'letzte Woche unter deinem Niveau' : 'letzte Woche auf deinem Niveau' }); }
  const bad = signals.filter(x => x.bad).length;
  const title = !signals.some(x => x.name !== 'Belastung') ? 'Keine aktuellen Erholungswerte' : bad === 0 ? 'Bereit für eine harte Einheit' : bad === 1 ? 'Heute besser locker trainieren' : 'Heute ist Erholung dran';
  return { title, signals };
}

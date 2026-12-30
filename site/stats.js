// Reine Berechnungen ohne DOM, damit sie testbar bleiben.
import { BIKE, OTHER, bucket, chain, kind, matches, top, named, outdoor } from './sports.js';
export const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
export const day = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const x = day(s); x.setDate(x.getDate() + n); return iso(x); };
export const monday = s => addDays(s, -((day(s).getDay() + 6) % 7));
export const mean = a => { const b = a.filter(v => v != null); return b.length ? b.reduce((x, y) => x + y, 0) / b.length : null; };

export const BIKES = ['Mountainbike', 'Gravel', 'Rennrad', 'Übriges Rad'];
const MIN_SECONDS = 15 * 60; // kürzere Aufzeichnungen zählen nicht als Einheit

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

// Sportarten fürs Stunden-Diagramm: die eigenen, dann jede weitere gemachte nach Dauer.
// Mehr als `max` Farben kann niemand unterscheiden, deshalb gehen nur die kleinsten darüber hinaus in „Anderes“.
export function hourSports(activities, own, max = 8) {
  const sum = {}, used = new Set();
  for (const a of activities) {
    const mine = bucket(a, own);
    if (mine !== OTHER) used.add(mine); else if (kind(a) !== OTHER) sum[kind(a)] = (sum[kind(a)] || 0) + (a.dur || 0);
  }
  const more = Object.keys(sum).sort((x, y) => sum[y] - sum[x]), room = max - used.size;
  return { names: [...own.filter(n => used.has(n)), ...more.slice(0, room)], rest: more.slice(room) };
}

// Je Woche oder bei `step` 1 je Tag: Stunden nach `names` und „Anderes“, Höhenmeter je Radart, Stunden je Pulsbereich.
export function weeks(activities, from, to, names = [], step = 7) {
  const out = [];
  for (let w = step === 7 ? monday(from) : from; w <= to; w = addDays(w, step)) {
    const end = addDays(w, step - 1), list = activities.filter(a => a.start.slice(0, 10) >= w && a.start.slice(0, 10) <= end);
    const row = { w, end, running: end > to, low: 0, mid: 0, high: 0 };
    row.hours = Object.fromEntries([...names, OTHER].map(k => [k, 0]));
    row.climb = Object.fromEntries(BIKES.map(k => [k, 0]));
    for (const a of list) {
      const s = top(a);
      row.hours[bucket(a, names)] += (a.dur || 0) / 3600;
      if (s === BIKE) row.climb[BIKES.find(k => matches(a, k)) ?? 'Übriges Rad'] += a.elev || 0;
      if (s !== BIKE && s !== 'Joggen') continue; // Pulszonen sagen nur bei Ausdauer etwas aus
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

// Überschrift des Tages: erledigte Einheit, sonst Plan, jeweils abgeglichen mit der Erholung.
export function headline({ signals, training, activities, today }) {
  const bad = signals.filter(s => s.bad), rested = signals.some(s => s.name !== 'Belastung');
  const time = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`;
  const why = bad.map(s => ({ HRV: 'Deine HRV liegt unter dem Normalbereich.', Ruhepuls: 'Dein Ruhepuls ist erhöht.', Schlaf: parseInt(s.value) < 6 ? 'Du hast weniger als 6 Stunden geschlafen.' : 'Dein Schlafwert war niedrig.', Belastung: 'Deine letzte Woche war sehr belastend.' })[s.name]).join(' ');
  const load = signals.find(s => s.name === 'Belastung');
  const state = bad.length ? why : !rested ? 'Von letzter Nacht fehlen noch Werte.' : load && parseInt(load.value) < 80 ? 'Du bist gut erholt und hast zuletzt wenig trainiert.' : 'Du bist gut erholt.';
  const planned = (training?.plan?.weeks || []).flatMap(w => w.sessions), at = d => planned.filter(s => s.date === d);
  const about = s => `${s.title}, ${time(s.minutes)} ${s.sport}`;
  const tomorrow = at(addDays(today, 1))[0], ahead = tomorrow ? ` Morgen: ${about(tomorrow)}.` : '';

  const done = activities.filter(a => a.start.slice(0, 10) === today && (a.dur || 0) >= MIN_SECONDS);
  if (done.length) return { title: done.length > 1 ? `${done.length} Einheiten geschafft` : `${kind(done[0]) === OTHER ? 'Training' : kind(done[0])} geschafft`, text: `Heute ${time(Math.round(done.reduce((n, a) => n + a.dur, 0) / 60))} trainiert.${ahead}` };

  const now = at(today)[0];
  if (now) {
    if (bad.length > 1) return { title: 'Heute besser ausruhen', text: `${why} Geplant wäre: ${about(now)}.` };
    if (bad.length && ['Hart', 'Mittel', 'Kraft'].includes(now.intensity)) return { title: 'Heute locker statt hart', text: `${why} Geplant wäre: ${about(now)}.` };
    return { title: `Heute: ${now.title.length <= 38 ? now.title : now.sport}`, text: `Geplant: ${time(now.minutes)} ${now.sport}, ${now.intensity.toLowerCase()}. ${state}` };
  }
  if (bad.length > 1) return { title: 'Heute ist Erholung dran', text: why };
  if (planned.some(s => s.date > today) && planned.some(s => s.date < today)) return { title: 'Heute ist trainingsfrei', text: `${state}${ahead}` };
  if (bad.length) return { title: 'Heute besser locker trainieren', text: why };

  return rested ? { title: 'Bereit für eine harte Einheit', text: state } : { title: 'Noch keine Werte von heute', text: 'Synchronisiere deine Uhr, damit hier eine Einschätzung steht.' };
}

// Anteil des geplanten Trainings der letzten 4 Wochen, der wirklich gemacht wurde. Je Woche gerechnet,
// damit verschobene Einheiten zählen. Null, solange es kaum geplante Einheiten zum Vergleichen gibt.
export function followed(training, activities, today) {
  const past = [...(training.past || []), ...(training.plan?.weeks || []).flatMap(w => w.sessions)].filter(s => s.date < today && s.date >= addDays(today, -28));
  if (past.length < 3) return null;
  const first = past.map(s => s.date).sort()[0], planned = {}, done = {};
  for (const s of past) planned[monday(s.date)] = (planned[monday(s.date)] || 0) + s.minutes;
  for (const a of activities) { const d = a.start.slice(0, 10); if (d >= first && d <= today) done[monday(d)] = (done[monday(d)] || 0) + (a.dur || 0) / 60; }
  const sum = Object.values(planned).reduce((x, y) => x + y, 0);
  return Object.entries(planned).reduce((t, [w, m]) => t + Math.min(m, done[w] || 0), 0) / sum;
}

// Prognose je Wettkampf. Fitness ist ein 42-Tage-Mittel: Das Heutige klingt bis dahin ab, der Rest kommt
// aus künftigem Training. Davon zählt nur der Anteil, den die Person zuletzt vom Plan umgesetzt hat.
export function forecasts(training, activities, now, today) {
  const share = followed(training, activities, today), races = Array.isArray(training.profile?.races) ? training.profile.races : [];
  const list = races.filter(r => (r.end || r.date) >= today).map(race => {
    const key = `${race.what}|${race.date}`, plan = training.plan?.forecasts?.find(f => f.key === key);
    if (!plan) return { race };
    const days = Math.max(0, Math.round((day(race.date) - day(today)) / 864e5)), stays = now * Math.exp(-days / 42);
    const value = Math.round(stays + (share ?? 1) * Math.max(0, plan.fitness - stays)), target = plan.target ?? training.targets?.[key] ?? plan.fitness;
    return { race, days, now: Math.round(now), value, target, best: plan.fitness, peak: key === training.peakRace, text: plan.text, state: value >= target * .95 ? 'gut' : value >= target * .85 ? 'knapp' : 'verfehlt' };
  });
  return { share, list };
}

// Aufwand je Woche vom Trainingsstart bis Saisonende: vergangene Wochen wie gemacht, ab dieser Woche wie geplant.
export function season(training, activities, today) {
  const now = monday(today), start = training.profile?.start, first = start && start < now ? monday(start < addDays(now, -364) ? addDays(now, -364) : start) : now, rows = [];
  const add = (row, name, hours) => { row.sports[name] = (row.sports[name] || 0) + hours; };
  for (let w = first; w < now; w = addDays(w, 7)) {
    const row = { w, done: true, sports: {} };
    for (const a of activities) { const d = a.start.slice(0, 10); if (d >= w && d <= addDays(w, 6)) add(row, named(kind(a)), (a.dur || 0) / 3600); }
    rows.push(row);
  }
  for (const p of training.plan?.weeks || []) if (p.start >= now) { const row = { w: p.start, sports: {} }; for (const s of p.sessions) add(row, named(s.sport), s.minutes / 60); rows.push(row); }
  for (const p of training.plan?.outlook || []) if (p.start > (rows.at(-1)?.w ?? '')) { const row = { w: p.start, sports: {} }; for (const s of p.sports) add(row, named(s.sport), s.minutes / 60); rows.push(row); }
  return rows;
}

// Fitness im letzten Jahr, ihr Höchstwert und das Training in den sechs Wochen davor.
export function lastYear(activities, today) {
  const curve = fitness(activities, today).slice(-365); if (!curve.length) return null;
  const top = curve.reduce((a, b) => b.fit > a.fit ? b : a), from = addDays(top.d, -41);
  const hours = activities.reduce((t, a) => { const d = a.start.slice(0, 10); return d >= from && d <= top.d ? t + (a.dur || 0) / 3600 : t; }, 0) / 6;
  return { curve, now: Math.round(curve.at(-1).fit), best: Math.round(top.fit), at: top.d, hours };
}

// Stunden pro Woche, die ab heute im Schnitt nötig sind, um nach `days` Tagen `goal` zu erreichen.
export function hoursFor(goal, now, days, perHour) {
  const stays = Math.exp(-days / 42);
  return perHour && days > 0 ? Math.max(0, (goal - now * stays) / (1 - stays) * 7 / perHour) : null;
}

// Einheit draussen an einem schlechten Tag: ein guter Tag derselben Woche mit genug Zeit, frei oder zum Tauschen mit einer Einheit drinnen.
export function betterDay(session, sessions, weather, minutes, today) {
  const rate = d => weather?.days?.find(x => x.d === d)?.rate;
  if (session.date < today || rate(session.date) !== 'schlecht' || !outdoor(session)) return null;
  const free = d => minutes[(day(d).getDay() + 6) % 7], of = d => sessions.filter(s => s.date === d), sum = list => list.reduce((n, s) => n + s.minutes, 0), from = monday(session.date);
  const good = range(from, addDays(from, 6)).filter(d => d >= today && rate(d) === 'gut' && free(d) >= session.minutes), rest = sum(of(session.date)) - session.minutes;
  const empty = good.find(d => !of(d).length); if (empty) return { d: empty };
  const swap = good.find(d => !of(d).some(outdoor) && sum(of(d)) + rest <= free(session.date));
  return swap ? { d: swap, swap: of(swap)[0].title } : {};
}

// Wählbare Spitzenwerte: der Massstab ist der Höchstwert des letzten Jahres, nicht der heutige Stand.
export function peakLevels(now, best) {
  const list = [['Wie heute', now], ['Fast wie letztes Jahr', Math.round(best * .85)], ['Wie letztes Jahr', best], ['Etwas höher', Math.round(best * 1.1)], ['Deutlich höher', Math.round(best * 1.2)]];
  return { list: list.filter(([, v], i) => i > 1 || (i ? v > now * 1.05 : v < best * .97)), min: Math.max(10, Math.floor(now * .8 / 10) * 10), max: Math.max(60, Math.ceil(best * 1.4 / 10) * 10) };
}

// Dasselbe je Tag für diese und die nächsten Wochen: bis gestern wie gemacht, ab heute wie geplant.
export function seasonDays(training, activities, today, count) {
  const planned = (training.plan?.weeks || []).flatMap(w => w.sessions), from = monday(today);
  return range(from, addDays(from, count - 1)).map(w => {
    const sports = {}, add = (name, hours) => { sports[name] = (sports[name] || 0) + hours; };
    const done = w <= today ? activities.filter(a => a.start.slice(0, 10) === w) : [];
    if (w < today || done.length) for (const a of done) add(named(kind(a)), (a.dur || 0) / 3600);
    else for (const s of planned) if (s.date === w) add(named(s.sport), s.minutes / 60);
    return { w, done: w < today, sports };
  });
}

// Einheiten dieser Woche in der Reihenfolge der Tage. Eine geplante gilt als gemacht, wenn am selben Tag
// etwas aus derselben Sportfamilie aufgezeichnet ist, eine verpasste auch an einem anderen Tag der Woche.
export function thisWeek(training, activities, today) {
  const from = monday(today), to = addDays(from, 6), date = a => a.start.slice(0, 10), within = d => d >= from && d <= to;
  const rest = activities.filter(a => within(date(a)) && (a.dur || 0) >= MIN_SECONDS).sort((a, b) => a.start < b.start ? -1 : 1);
  const list = (training?.plan?.weeks || []).flatMap(w => w.sessions).filter(s => within(s.date)).map(s => ({ ...s, state: s.date < today ? 'missed' : s.date === today ? 'today' : 'open' }));
  const settle = fits => { for (const s of list) { if (s.state === 'done') continue; const i = rest.findIndex(a => top(a) === chain(named(s.sport)).at(-1) && fits(s, date(a))); if (i >= 0) { const [a] = rest.splice(i, 1); Object.assign(s, { state: 'done', on: date(a), did: Math.round(a.dur / 60) }); } } };
  settle((s, d) => s.date === d); settle(s => s.state === 'missed');
  return [...list, ...rest.map(a => ({ date: date(a), title: a.name || kind(a), sport: kind(a), minutes: Math.round(a.dur / 60), state: 'extra' }))].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

// Übliche Belastung je Stunde aus den letzten 12 Wochen; damit lässt sich eine Fitness in Wochenstunden übersetzen.
export function loadPerHour(activities, today) {
  const list = activities.filter(a => a.start.slice(0, 10) >= addDays(today, -84)), hours = list.reduce((t, a) => t + (a.dur || 0) / 3600, 0);
  return hours >= 5 ? list.reduce((t, a) => t + loadOf(a), 0) / hours : null;
}

// Woche (Montag), für die ein Bericht fehlt: sonntags die laufende, bis Mittwoch noch die letzte.
export function reportWeek(training, today) {
  if (!training?.plan || !training.since) return null;
  const weekday = (day(today).getDay() + 6) % 7;
  const week = weekday === 6 ? monday(today) : weekday <= 2 ? addDays(monday(today), -7) : null;
  if (!week || addDays(week, 6) < training.since || (training.reports || []).some(r => r.week === week)) return null;
  return week;
}

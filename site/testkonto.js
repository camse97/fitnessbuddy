// Testkonto: sieht aus wie eine neue Person mit erfundenen Garmin-Werten. Alles bleibt in diesem Browser,
// ohne Zugang zu GitHub oder Claude. Das Passwort liegt im Secret TEST_PASSWORD und öffnet nur eine leere Marke.
import { demoData } from './demo.js';
import { iso, day, addDays, monday, fitness, loadPerHour } from './stats.js';

const STATE = 'fitnessbudyTestStand';
const box = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* privat */ } }, drop: k => { try { localStorage.removeItem(k); } catch { /* privat */ } } };
let memory = null; // falls der Browser nichts speichern darf

export const testReset = () => { memory = null; box.drop(STATE); };

const load = () => { try { return JSON.parse(box.get(STATE)) || memory || {}; } catch { return memory || {}; } };
const save = state => { memory = state; box.set(STATE, JSON.stringify(state)); };

export function testData(now = new Date()) {
  const state = load();
  if (state.plan && state.plan.from < monday(iso(now))) { makePlan(state, now); save(state); } // neue Woche, neuer Plan
  return { ...demoData(), demo: false, test: true, guest: true, name: 'Testperson', training: state, ...(state.profile?.zip ? { weather: testWeather(state.profile.zip, iso(now)) } : {}) };
}

// Erfundenes Wetter für neun Tage
function testWeather(zip, today) {
  const kinds = [['wolken', 'teilweise sonnig', 0, 'gut'], ['regen', 'zeitweise Regen', 6.2, 'schlecht'], ['sonne', 'sonnig', 0, 'gut'], ['schnee', 'einzelne Schneeschauer', 1.4, 'mittel'], ['regen', 'anhaltender Regen', 12.5, 'schlecht'], ['nebel', 'Hochnebel', 0, 'gut'], ['gewitter', 'gewitterhaft', 5, 'schlecht']];
  return { zip, test: true, days: Array.from({ length: 9 }, (_, i) => { const d = addDays(today, i), [kind, text, rain, rate] = kinds[day(d).getDate() % 7]; return { d, kind, text, rain, rate, min: -1 + i % 3, max: 4 + i % 4 }; }) };
}

// Übernimmt eine Eingabe so, wie es der Ablauf bei echten Personen tut.
export function testSend(payload, now = new Date()) {
  const state = load(), at = now.getTime(), what = Object.keys(payload)[0], value = structuredClone(payload[what]);
  if (what === 'report') state.reports = [...(state.reports || []).filter(r => r.week !== value.week), { ...value, at }].sort((a, b) => a.week < b.week ? -1 : 1).slice(-12);
  else state[what] = value;
  if (what === 'profile') state.targets = {};
  if (what === 'profile') state.profileAt = at;
  if (what !== 'prefs' && state.profile) makePlan(state, now);
  state.seen = { ...state.seen, [what]: at };
  save(state);
}

export function makePlan(state, now = new Date(), activities = demoData().activities) {
  const p = state.profile, today = iso(now), first = monday(today), last = addDays(first, 41);
  delete state.problem;
  if (p.start > last) { state.problem = 'Dein Trainingsstart liegt mehr als fünf Wochen entfernt. Der Plan entsteht, sobald er näher rückt.'; return; }
  const free = p.minutes.map((m, i) => ({ m, i })).filter(x => x.m > 0), long = free.reduce((a, b) => b.m >= a.m ? b : a).i;
  const others = free.filter(x => x.i !== long).map(x => x.i), sport = (p.sport || 'Training').slice(0, 60);
  const kinds = {
    long: [sport, 'Lange Grundlageneinheit', 'Locker', 1, 'Gleichmässig in Pulszone 2. Iss und trink regelmässig.'],
    hard: [sport, 'Intervalle 4 × 6 Minuten', 'Hart', .8, '15 Minuten einlaufen oder einfahren, dann 4 × 6 Minuten in Zone 4 mit je 3 Minuten Pause, zum Schluss locker ausklingen.'],
    gym: ['Gym', 'Kraft für Beine und Rumpf', 'Kraft', .8, 'Kniebeugen, Kreuzheben, Ausfallschritte und Rumpf, je 3 × 8 Wiederholungen.'],
    mid: [sport, 'Zügige Dauereinheit', 'Mittel', .8, 'Nach dem Aufwärmen 20 bis 30 Minuten in Zone 3.'],
    easy: [sport, 'Lockere Einheit', 'Erholung', .6, 'Ganz entspannt in Zone 1 bis 2.'],
  };
  const role = i => i === long ? 'long' : ['hard', 'gym', 'mid', 'easy'][Math.min(3, others.indexOf(i))];
  const focus = ['Grundlage festigen', 'Umfang steigern', 'Intensität erhöhen', 'Entlastung', 'Wieder aufbauen', 'Spezifischer werden'], volume = [.8, .9, 1, .6, .9, 1];
  // Beim ersten Plan drei erfundene vergangene Wochen, damit Rückblick und Prognose etwas zu vergleichen haben.
  if (!state.plan) state.past = [-21, -14, -7].flatMap(back => free.map(({ m, i }) => { const [name, title, intensity, share, details] = kinds[role(i)]; return { date: addDays(first, back + i), sport: name, title, minutes: Math.max(20, Math.round(m * share / 5) * 5), intensity, details }; }));
  const old = [...(state.past || []), ...(state.plan?.weeks || []).flatMap(w => w.sessions)].filter(s => s.date < today && s.date >= addDays(first, -28));
  const weeks = focus.map((text, w) => {
    const start = addDays(first, 7 * w), sessions = [];
    for (const { m, i } of free) {
      const date = addDays(start, i), [name, title, intensity, share, details] = kinds[w === 3 && role(i) === 'hard' ? 'easy' : role(i)];
      if (date < today || date < p.start) continue;
      sessions.push({ date, sport: name, title, minutes: Math.min(m, Math.max(20, Math.round(m * share * volume[w] / 5) * 5)), intensity, details });
    }
    return { start, focus: text, sessions };
  });
  weeks[0].sessions.unshift(...old.filter(s => s.date >= first));
  state.past = old.filter(s => s.date < first);
  const n = (state.reports || []).length, phases = [], from = p.start > today ? p.start : today;
  const phase = (name, start, end, focus) => { if (start <= end) phases.push({ name, start, end, focus }); };
  const season = p.seasonStart && p.seasonEnd >= today;
  if (season) {
    phase('Aufbau', from, addDays(p.seasonStart, -1), 'Grundlage und Kraft, gegen Ende mehr Intensität.');
    phase('Saison', p.seasonStart > from ? p.seasonStart : from, p.seasonEnd, 'Form halten, vor wichtigen Terminen weniger Umfang.');
  } else phase('Aufbau', from, addDays(from, 180), 'Grundlage und Kraft, Schritt für Schritt mehr.');
  const fit = fitness(activities, today).at(-1)?.fit ?? 30;
  // Der letzte Wettkampf ist der Höhepunkt. Die Prognose folgt aus der freien Zeit und der üblichen Belastung je Stunde.
  const ahead = (p.races || []).filter(r => r.date >= today).sort((a, b) => a.date < b.date ? -1 : 1), main = ahead.at(-1), goal = p.peak ?? Math.round(fit * 1.3), until = r => (day(r.date) - day(today)) / 864e5;
  const steady = free.reduce((n, x) => n + x.m, 0) / 60 * .85 * (loadPerHour(activities, today) ?? 50) / 7;
  const forecasts = ahead.map(r => ({ key: `${r.what}|${r.date}`, target: r === main ? goal : Math.min(goal - 1, Math.round(fit + (goal - fit) * until(r) / until(main))), fitness: Math.max(1, Math.round(steady + (fit - steady) * Math.exp(-until(r) / 42))), text: 'Beispielprognose. Bei echten Personen schreibt Claude hier, was an diesem Wettkampf realistisch ist.' }));
  state.targets = Object.fromEntries(forecasts.map(f => [f.key, f.target])); state.peakRace = p.peak && main ? `${main.what}|${main.date}` : null;
  // Grober Ausblick bis Saisonende: drei Wochen aufbauen, eine entlasten.
  const end = season ? p.seasonEnd : (p.races || []).map(r => r.end || r.date).sort().at(-1) || addDays(today, 182), outlook = [];
  for (let w = addDays(first, 42), i = 0; w <= end && i < 54; w = addDays(w, 7), i++) {
    const share = [.85, .95, 1, .6][i % 4] * ((p.races || []).some(r => monday(r.date) === w) ? .5 : 1), sum = {};
    for (const { m, i: d } of free) { const [name, , , part] = kinds[role(d)]; sum[name] = (sum[name] || 0) + Math.round(m * part * share); }
    outlook.push({ start: w, sports: Object.entries(sum).map(([sport, minutes]) => ({ sport, minutes })) });
  }
  state.plan = {
    forecasts, outlook,
    from: first, created: now.toISOString(), profileAt: state.profileAt, weeks,
    summary: `Beispielplan des Testkontos, nach festen Regeln gebaut und nicht von Claude. Er richtet sich nach deinen Zeiten und deinem Ziel: ${p.goal}`,
    assessment: 'Bei echten Personen beschreibt Claude hier den Stand anhand der Garmin-Werte.',
    changes: n ? `${n === 1 ? 'Ein Feedback ist' : `${n} Feedbacks sind`} gespeichert. Bei echten Personen passt Claude den Plan daran an.` : '',
    phases,
    tips: [{ topic: 'Schlaf', text: 'Plane sieben bis acht Stunden ein.' }, { topic: 'Essen', text: 'Iss bei Einheiten über 90 Minuten unterwegs Kohlenhydrate.' }],
  };
  state.since ??= addDays(today, -21); // damit sich auch der Wochenbericht gleich ausprobieren lässt
}

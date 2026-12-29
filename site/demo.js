// Erfundene Beispieldaten, solange keine echten Garmin-Daten vorliegen.
export function demoData() {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const about = (m, d) => m + (rnd() + rnd() + rnd() - 1.5) * d;
  const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const out = { demo: true, generated: new Date().toISOString(), missing: [], activities: [], days: [], sleep: [], hrv: [], vo2: [] };
  const now = new Date();
  // Wochentag -> [Typ, Name, Minuten, km/h, Belastung pro Minute, Zonenanteile]
  const week = {
    1: ['strength_training', 'Krafttraining', 45, 0, 0.7, [.7, .25, .05, 0, 0]],
    2: ['running', 'Intervalle', 52, 11.6, 3.1, [.15, .3, .15, .25, .15]],
    3: ['road_biking', 'Lockere Radrunde', 75, 26, 1.1, [.3, .6, .1, 0, 0]],
    4: ['running', 'Dauerlauf', 48, 10.4, 1.7, [.15, .65, .2, 0, 0]],
    6: ['road_biking', 'Lange Ausfahrt', 130, 27.5, 1.3, [.2, .55, .2, .05, 0]],
    0: ['running', 'Langer Lauf', 88, 10.1, 1.7, [.1, .7, .2, 0, 0]],
  };
  let ctl = 45, atl = 45;
  for (let i = 364; i >= 0; i--) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), d = iso(day);
    const p = (364 - i) / 364, w = Math.floor((364 - i) / 7);
    const vol = (0.72 + 0.4 * p) * (w % 4 === 3 ? 0.62 : 1);
    let load = 0;
    const t = week[day.getDay()];
    if (t && i > 0 && rnd() > 0.13) {
      const dur = t[2] * 60 * vol * about(1, .2), kmh = t[3] * (0.94 + 0.09 * p) * about(1, .05);
      load = dur / 60 * t[4] * about(1, .2);
      out.activities.push({ id: i, name: t[1], type: t[0], start: d + (day.getDay() % 6 ? ' 18:10:00' : ' 09:20:00'), dur, dist: kmh ? kmh / 3.6 * dur : 0,
        elev: kmh ? dur / 60 * about(4, 3) : 0, hr: Math.round(about(t[4] > 3 ? 158 : t[4] < 1 ? 108 : 142, 7)), load, z: t[5].map(z => z * dur) });
    }
    const strain = atl / ctl - 1;
    out.hrv.push({ d, avg: Math.round(about(62 + 5 * p - 13 * strain, 8)), low: 55, high: 72 });
    out.days.push({ d, rhr: Math.round(about(52 - 4 * p + 5 * strain, 3)), stress: Math.round(about(30, 14)), bb: Math.round(about(80, 22)) });
    const total = about(7.3, 1.5) * 3600;
    out.sleep.push({ d, total, deep: total * .19, rem: total * .22, light: total * .59, score: Math.round(Math.min(96, about(77, 22))) });
    if (i % 5 === 0) out.vo2.push({ d, v: 48 + 4 * p + about(0, .4) });
    ctl += (load - ctl) / 42; atl += (load - atl) / 7;
  }
  return out;
}

// Erfundene Beispieldaten, solange keine echten Garmin-Daten vorliegen.
export function demoData() {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const about = (m, d) => m + (rnd() + rnd() + rnd() - 1.5) * d;
  const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const out = { demo: true, generated: new Date().toISOString(), missing: [], activities: [], days: [], sleep: [], hrv: [], vo2: [] };
  const moved = (load, part) => { const active = Math.round((380 + load * 5.5) * part * about(1, .3)); return { steps: Math.round(about(8300, 5200) * part), goal: 9000, active, kcal: Math.round(1780 * part) + active }; };
  const now = new Date();
  // [Typ, Name, Minuten, km/h, Belastung pro Minute, Zonenanteile, Höhenmeter pro Stunde]
  const gym = ['strength_training', 'Krafttraining', 62, 0, 0.6, [.75, .22, .03, 0, 0], 0];
  const mtb = ['mountain_biking', 'Trailrunde', 95, 14.5, 1.7, [.2, .4, .22, .14, .04], 480];
  const gravel = ['gravel_cycling', 'Gravelrunde', 90, 23, 1.3, [.25, .55, .15, .05, 0], 260];
  const run = ['running', 'Joggen', 42, 9.6, 1.8, [.1, .55, .28, .07, 0], 60];
  const padel = ['padel', 'Padel', 85, 0, 1.2, [.3, .35, .25, .1, 0], 0];
  const plan = (dow, w) => ({ 1: gym, 2: mtb, 3: gym, 4: gravel, 5: gym, 6: w % 3 === 2 ? [...gravel.slice(0, 1), 'Lange Gravelrunde', 170, ...gravel.slice(3)] : [...mtb.slice(0, 1), 'Lange Biketour', 160, ...mtb.slice(3)], 0: w % 2 ? run : padel })[dow];
  let ctl = 45, atl = 45;
  for (let i = 364; i >= 0; i--) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), d = iso(day);
    const p = (364 - i) / 364, w = Math.floor((364 - i) / 7);
    const vol = (0.72 + 0.4 * p) * (w % 4 === 3 ? 0.62 : 1);
    let load = 0;
    const t = plan(day.getDay(), Math.round((new Date(day.getFullYear(), day.getMonth(), day.getDate() - (day.getDay() + 6) % 7, 12) - new Date(2026, 0, 5, 12)) / 6048e5));
    if (t && i > 0 && rnd() > 0.1) {
      const dur = t[2] * 60 * vol * about(1, .2), kmh = t[3] * (0.94 + 0.09 * p) * about(1, .05);
      load = dur / 60 * t[4] * about(1, .2);
      out.activities.push({ id: i, name: t[1], type: t[0], start: d + (day.getDay() % 6 ? ' 18:10:00' : ' 09:20:00'), dur, dist: kmh ? kmh / 3.6 * dur : 0,
        elev: t[6] ? dur / 3600 * t[6] * about(1, .4) : 0, hr: Math.round(about(t[4] > 3 ? 158 : t[4] < 1 ? 108 : 142, 7)), load, z: t[5].map(z => z * dur) });
    }
    const strain = atl / ctl - 1;
    out.hrv.push({ d, avg: Math.round(about(62 + 5 * p - 13 * strain, 8)), low: 55, high: 72 });
    out.days.push({ d, rhr: Math.round(about(52 - 4 * p + 5 * strain, 3)), stress: Math.round(about(30, 14)), bb: Math.round(about(80, 22)), ...moved(load, i ? 1 : .7) });
    const total = about(7.3, 1.5) * 3600;
    out.sleep.push({ d, total, deep: total * .19, rem: total * .22, light: total * .59, score: Math.round(Math.min(96, about(77, 22))) });
    if (i % 5 === 0) out.vo2.push({ d, v: 48 + 4 * p + about(0, .4) });
    ctl += (load - ctl) / 42; atl += (load - atl) / 7;
  }
  return out;
}

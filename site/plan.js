// Ansicht „Plan“: Fragebogen, Wochenbericht und Trainingsplan. Alles Fremde landet nur als Text im DOM.
import { iso, day, addDays, monday, range, reportWeek, fitness, forecasts } from './stats.js';

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const TIMES = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360];
const COLOR = { Erholung: 'var(--axis)', Locker: 'var(--s1)', Mittel: 'var(--s3)', Hart: 'var(--s2)', Kraft: 'var(--s4)' };
const short = d => day(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
const full = d => day(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const time = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
const today = () => iso(new Date());

let draft = null, report = null, week = null, note = '', busy = false, feedback = false;

const until = e => e.end && e.end > e.date ? `${short(e.date)} bis ${full(e.end)}` : full(e.date);

export function planView({ data, el, render, send }) {
  const t = data.training || {};

  // ---------- Bausteine ----------
  let ids = 0;
  const field = (label, input, hint, ...more) => {
    input.id = `f${++ids}`;
    const kids = [el('label', { htmlFor: input.id, textContent: label })];
    if (hint) { const h = el('small', { id: `${input.id}h`, textContent: hint }); input.setAttribute('aria-describedby', h.id); kids.push(h); }
    return el('div', { className: 'field' }, ...kids, input, ...more);
  };
  function written(store, key, label, hint, rows = 2, required = false) {
    const input = el('textarea', { rows, required, maxLength: 4000, value: store[key] || '' });
    input.oninput = () => { store[key] = input.value; };
    return field(label, input, hint);
  }
  // Skala als Knopfreihe. Das versteckte Feld meldet, wenn die Auswahl fehlt.
  function choice(store, key, label, options, hint) {
    const box = el('div', { className: 'scale' }), need = el('input', { className: 'need', required: true, tabIndex: -1, value: store[key] ?? '' });
    need.setAttribute('aria-hidden', 'true');
    const buttons = options.map(n => {
      const b = el('button', { type: 'button', textContent: n, onclick: () => { store[key] = need.value = n; buttons.forEach(x => x.setAttribute('aria-pressed', x === b)); } });
      b.setAttribute('aria-pressed', store[key] === n); return b;
    });
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', label); box.append(...buttons, need);
    return el('div', { className: 'field' }, el('strong', { textContent: label }), el('small', { textContent: hint }), box);
  }
  const status = el('p', { className: 'status', textContent: note }); status.setAttribute('role', 'status');
  const say = message => { note = message; const live = document.querySelector('.status'); (live || status).textContent = message; };
  async function submit(payload, done) {
    if (busy) return;
    busy = true; document.querySelectorAll('.send').forEach(b => { b.disabled = true; });
    try { if (await send(payload, say)) { done(); note = ''; } }
    finally { busy = false; render(); }
  }

  // ---------- Fragebogen ----------
  function questions() {
    const p = draft, group = (title, ...kids) => el('fieldset', {}, el('legend', { textContent: title }), ...kids);
    const date = (key, label, hint, required) => { const i = el('input', { type: 'date', required, value: p[key] || '' }); i.oninput = () => { p[key] = i.value; }; return field(label, i, hint); };
    // Wettkämpfe und wichtige Termine: je Zeile Text, erster und bei mehrtägigen letzter Tag. Ältere Angaben sind noch ein einzelner Text.
    if (typeof p.races === 'string') p.races = p.races.trim() ? [{ what: p.races.trim().replace(/\s+/g, ' ').slice(0, 200), date: '' }] : [];
    const lists = {};
    function eventList(key, other, name, example, move) {
      const box = el('div', { className: 'events' }), empty = () => ({ what: '', date: '', end: '' });
      if (!p[key]?.length) p[key] = [empty()];
      const fill = focus => {
        box.replaceChildren(...p[key].map((r, i) => {
          const nr = `${name} ${i + 1}`, what = el('input', { type: 'text', maxLength: 200, placeholder: example, value: r.what });
          const from = el('input', { type: 'date', value: r.date || '' }), to = el('input', { type: 'date', value: r.end || '' });
          what.setAttribute('aria-label', `${nr}: Was`);
          const need = () => { what.required = !!(from.value || to.value); from.required = !!(what.value.trim() || to.value); to.min = from.value; }; need();
          what.oninput = () => { r.what = what.value; need(); }; from.oninput = () => { r.date = from.value; need(); }; to.oninput = () => { r.end = to.value; need(); };
          const take = () => { p[key].splice(i, 1); if (!p[key].length) p[key].push(empty()); };
          const drop = el('button', { type: 'button', className: 'drop', textContent: '×', onclick: () => { take(); fill(Math.min(i, p[key].length - 1)); } }); drop.setAttribute('aria-label', `${nr} entfernen`);
          const swap = el('button', { type: 'button', className: 'quiet', textContent: move, onclick: () => { take(); p[other] = [...p[other].filter(x => x.what.trim()), r]; fill(); lists[other](); } });
          return el('div', { className: 'event' }, what, el('label', {}, el('span', { textContent: 'Datum oder von' }), from), el('label', {}, el('span', { textContent: 'bis, falls mehrtägig' }), to), drop, swap);
        }), el('button', { type: 'button', className: 'add', textContent: `+ ${name} hinzufügen`, onclick: () => { p[key].push(empty()); fill(p[key].length - 1); } }));
        if (focus != null) box.children[focus].querySelector('input').focus();
      };
      lists[key] = fill; return box;
    }
    const raceBox = eventList('races', 'dates', 'Wettkampf', 'Zum Beispiel Swiss Epic', 'Zu „Wichtige Termine“ verschieben'), dateBox = eventList('dates', 'races', 'Termin', 'Zum Beispiel Ferien oder Prüfung', 'Zu „Wettkämpfe“ verschieben');
    lists.races(); lists.dates();
    const tidy = rows => rows.filter(r => r.what.trim()).map(r => ({ what: r.what.trim(), date: r.date, ...(r.end > r.date ? { end: r.end } : {}) })).sort((x, y) => x.date < y.date ? -1 : 1);
    p.minutes ??= Array(7).fill(0);
    const days = WEEKDAYS.map((name, i) => {
      const s = el('select', {}, ...[...new Set([...TIMES, p.minutes[i]])].sort((a, b) => a - b).map(m => el('option', { value: m, textContent: m ? time(m) : 'keine Zeit' })));
      s.value = p.minutes[i]; s.onchange = () => { p.minutes[i] = +s.value; }; return field(name, s);
    });
    const born = el('input', { type: 'number', min: 1900, max: new Date().getFullYear(), inputMode: 'numeric', value: p.born ?? '' }); born.oninput = () => { p.born = born.value ? +born.value : null; };
    const ok = el('input', { type: 'checkbox', required: true, checked: !!t.profile });
    const form = el('form', { className: 'ask' },
      group('Sport und Ziel',
        written(p, 'sport', 'Sportart', 'Wofür trainierst du hauptsächlich?', 1, true),
        written(p, 'goal', 'Ziel', 'Zum Beispiel ein Rennen, eine Zeit, eine Tour oder ein Fitnessziel.', 3, true)),
      group('Wettkämpfe', el('p', { textContent: 'Rennen und Touren, auf die du hinarbeitest. Für jeden bekommst du eine Prognose.' }), raceBox),
      group('Wichtige Termine', el('p', { textContent: 'Prüfungen, Ferien, Abwesenheiten und anderes, worauf der Plan Rücksicht nehmen soll.' }), dateBox),
      group('Zeitplan', el('div', { className: 'cols' },
        date('start', 'Trainingsstart', 'Ab wann der Plan beginnt', true), date('seasonStart', 'Saisonstart', 'Wenn du eine Saison hast'),
        date('seasonEnd', 'Saisonende', 'So lange hältst du die Form'))),
      group('Zeit für Training', el('p', { textContent: 'Wie viel Zeit hast du höchstens pro Tag? Zähle auch die Zeit für andere Sportarten mit.' }), el('div', { className: 'cols seven' }, ...days)),
      group('Über dich',
        written(p, 'general', 'Allgemein', 'Weitere Sportarten, feste Verpflichtungen, Ferien und alles, was sonst wichtig ist.', 4),
        written(p, 'level', 'Erfahrung und aktueller Stand', 'Seit wann trainierst du, was klappt gut, was fehlt dir?'),
        written(p, 'health', 'Verletzungen und Beschwerden', 'Auch alte, falls sie dich noch einschränken.'),
        written(p, 'gear', 'Ausrüstung und Orte', 'Zum Beispiel Pulsgurt, Leistungsmesser, Rolle, Gym, Hanteln.'),
        written(p, 'likes', 'Vorlieben', 'Was machst du gern, was gar nicht?'),
        field('Geburtsjahr', born, 'Freiwillig')),
      el('label', { className: 'check' }, ok, 'Zum Planen gehen meine Angaben, mein Feedback und eine Zusammenfassung meiner Garmin-Werte an Claude von Anthropic. Namen von Einheiten und Orte aus Garmin gehen nicht mit.'),
      el('div', { className: 'weeknav' }, el('button', { className: 'send', disabled: busy, textContent: t.profile ? 'Speichern und neu planen' : 'Trainingsplan erstellen' }),
        t.profile ? el('button', { type: 'button', className: 'quiet', textContent: 'Abbrechen', onclick: () => { draft = null; note = ''; render(); } }) : null), status);
    form.onsubmit = e => {
      e.preventDefault();
      if (p.seasonStart && p.seasonEnd && p.seasonEnd < p.seasonStart) return say('Das Saisonende muss nach dem Saisonstart liegen.');
      if (!p.minutes.some(m => m > 0)) return say('Gib für mindestens einen Wochentag Zeit an.');
      const { end, build, hold, ...rest } = p; // Felder aus älteren Fragebögen
      submit({ profile: { ...rest, races: tidy(p.races), dates: tidy(p.dates) } }, () => { draft = null; week = null; scrollTo(0, 0); });
    };
    return el('section', { className: 'wide' }, el('h2', { textContent: t.profile ? 'Deine Angaben' : 'Dein Trainingsplan beginnt hier' }),
      el('p', { textContent: 'Aus deinen Angaben und deinen Garmin-Werten entsteht ein Plan für diese und die nächsten fünf Wochen, dazu eine Prognose je Wettkampf. Du kannst alles später ändern.' }), form);
  }

  // ---------- Wochenbericht ----------
  function reportForm(of) {
    const sent = (t.reports || []).find(r => r.week === of);
    if (report?.week !== of) report = sent ? structuredClone(sent) : { week: of };
    const r = report, one = (n, from = 1) => Array.from({ length: n }, (_, i) => i + from), end = addDays(of, 6);
    const sum = rows => Math.round(rows.reduce((x, y) => x + y, 0));
    const planned = sum([...(t.past || []), ...t.plan.weeks.flatMap(w => w.sessions)].filter(s => s.date >= of && s.date <= end).map(s => s.minutes));
    const done = sum(data.activities.filter(a => a.start.slice(0, 10) >= of && a.start.slice(0, 10) <= end).map(a => (a.dur || 0) / 60));
    const form = el('form', { className: 'ask' },
      el('div', { className: 'cols' }, choice(r, 'feeling', 'Wie hast du dich gefühlt?', one(5), '1 schlecht, 5 sehr gut'), choice(r, 'motivation', 'Wie motiviert bist du?', one(5), '1 gar nicht, 5 sehr')),
      choice(r, 'effort', 'Wie anstrengend war die Woche?', one(10), '1 sehr leicht, 10 maximal'),
      choice(r, 'sick', 'An wie vielen Tagen warst du krank oder verhindert?', one(8, 0), '0, wenn alles normal war'),
      written(r, 'text', 'Wie lief das Training?', 'Was ging gut, was nicht, was hast du ausgelassen?', 3, true),
      written(r, 'pain', 'Schmerzen oder Krankheit', 'Leer lassen, wenn alles gut ist.'),
      written(r, 'next', 'Was steht nächste Woche an?', 'Zum Beispiel Reisen, wenig Zeit oder ein Rennen.'),
      el('div', { className: 'weeknav' }, el('button', { className: 'send', disabled: busy, textContent: 'Feedback senden' }),
        feedback ? el('button', { type: 'button', className: 'quiet', textContent: 'Abbrechen', onclick: () => { feedback = false; report = null; note = ''; render(); } }) : null), status);
    form.onsubmit = e => { e.preventDefault(); const { at, ...rest } = r; submit({ report: rest }, () => { report = null; feedback = false; }); };
    return el('section', { className: 'wide', id: 'bericht' }, el('h2', { textContent: `Wie war deine Woche vom ${short(of)} bis ${short(end)}?` }),
      el('p', { textContent: `${planned ? `Geplant ${time(planned)}, gemacht ${time(done)} laut Garmin. ` : ''}${of === monday(today()) ? 'Dein Feedback fliesst in den Plan ein, der in der Nacht auf Montag entsteht.' : 'Nach dem Senden wird dein Plan damit neu erstellt.'}` }), form);
  }
  function feedbackBox() {
    const of = monday(today()), sent = (t.reports || []).find(r => r.week === of);
    return el('section', { className: 'wide' }, el('h2', { textContent: 'Dein Feedback zur Woche' }),
      el('p', { textContent: sent ? 'Für diese Woche hast du schon Feedback gegeben. Du kannst es bis Sonntag anpassen.' : 'Jeden Sonntag wirst du hier gefragt, wie es lief. Warst du krank oder ist etwas dazwischengekommen, kannst du es auch jetzt schon festhalten.' }),
      el('div', { className: 'weeknav' }, el('button', { textContent: sent ? 'Feedback anpassen' : 'Feedback geben', onclick: () => { feedback = true; report = null; note = ''; render(); document.getElementById('bericht')?.scrollIntoView({ block: 'start' }); } })));
  }

  // ---------- Prognose ----------
  function forecastBox() {
    const now = fitness(data.activities, today()).at(-1)?.fit ?? 0, { share, list } = forecasts(t, data.activities, now, today());
    if (!list.length) return el('section', { className: 'wide' }, el('h2', { textContent: 'Deine Prognose' }), el('p', { textContent: 'Trage unter „Angaben bearbeiten“ einen Wettkampf ein, dann steht hier, wie fit du dort voraussichtlich bist.' }));
    const percent = share == null ? null : Math.round(share * 100), known = list.filter(f => f.state);
    const label = { gut: 'Auf Kurs', knapp: 'Knapp hinter dem Ziel', verfehlt: 'So erreichst du dein Ziel nicht' };
    const cards = list.map(f => {
      const head = [el('b', { textContent: f.race.what }), el('span', { textContent: `${until(f.race)}${f.days > 13 ? `, in ${Math.round(f.days / 7)} Wochen` : f.days > 1 ? `, in ${f.days} Tagen` : f.days === 1 ? ', morgen' : ''}` })];
      if (!f.state) return el('li', {}, ...head, el('p', { textContent: 'Die Prognose entsteht mit dem nächsten Plan.' }));
      const top = Math.max(f.now, f.value, f.target) * 1.08, at = v => `${v / top * 100}%`, bar = el('div', { className: 'track' });
      bar.append(Object.assign(el('i', { className: 'on' }), { style: `width:${at(f.value)}` }), Object.assign(el('i', { className: 'nowmark' }), { style: `left:${at(f.now)}` }), Object.assign(el('i', { className: 'goalmark' }), { style: `left:${at(f.target)}` }));
      bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `Heute ${f.now}, Prognose ${f.value}, Ziel ${f.target}`);
      const value = (name, v, cls) => el('div', { className: cls }, el('span', { textContent: name }), el('strong', { textContent: v }));
      return el('li', { className: f.state }, ...head, el('em', { textContent: label[f.state] }), el('div', { className: 'values' }, value('Heute', f.now, 'v-now'), value('Prognose', f.value, 'v-on'), value('Ziel', f.target, 'v-goal')), bar, el('p', { textContent: f.text }));
    });
    return el('section', { className: 'wide' }, el('h2', { textContent: 'Deine Prognose' }),
      el('p', { textContent: !known.length ? 'Speichere deine Angaben einmal neu, dann berechnet Claude die Prognosen. Sonst kommen sie in der Nacht auf Montag.' : `${percent == null ? 'Sobald einige geplante Einheiten vorbei sind, zählt, wie viel du davon wirklich machst.' : `In den letzten 4 Wochen hast du ${percent} % des geplanten Trainings gemacht. Die Prognose zeigt deine Fitness am Wettkampf, wenn du so weitermachst.`} Ziel ist der Wert, wenn du den Plan ganz einhältst.` }),
      el('ul', { className: 'forecast' }, ...cards));
  }

  // ---------- Plan ----------
  function schedule(plan) {
    const first = monday(today()), starts = [addDays(first, -7), ...plan.weeks.map(w => w.start).filter(w => w >= first)];
    if (!starts.includes(week)) week = starts.includes(first) ? first : starts.at(-1);
    const sessions = [...(t.past || []), ...plan.weeks.flatMap(w => w.sessions)], w = plan.weeks.find(x => x.start === week);
    const events = [...(Array.isArray(t.profile.races) ? t.profile.races : []).map(e => ({ ...e, race: true })), ...(t.profile.dates || [])].filter(e => e.date);
    const during = (from, to) => events.filter(e => e.date <= to && (e.end || e.date) >= from), minutes = from => sessions.filter(s => s.date >= from && s.date <= addDays(from, 6)).reduce((n, s) => n + s.minutes, 0);
    const strip = el('div', { className: 'weeks' }, ...starts.map(from => {
      const n = Math.round((day(from) - day(first)) / 6048e5), total = minutes(from), marks = during(from, addDays(from, 6));
      const b = el('button', { type: 'button', onclick: () => { week = from; render(); const now = document.querySelector('.weeks [aria-pressed=true]'); if (now) { now.parentElement.scrollLeft = now.offsetLeft - 40; now.focus({ preventScroll: true }); } } }, el('b', { textContent: n < 0 ? 'Vorherige' : n === 0 ? 'Diese Woche' : n === 1 ? 'Nächste' : `In ${n} Wochen` }),
        el('span', { textContent: `${short(from)} bis ${short(addDays(from, 6))}` }), el('span', { textContent: total ? time(total) : 'nichts geplant' }), ...marks.slice(0, 2).map(e => el('span', { className: e.race ? 'mark race' : 'mark', textContent: e.what })));
      b.setAttribute('aria-pressed', from === week); return b;
    }));
    const rows = range(week, addDays(week, 6)).map(d => {
      const planned = sessions.filter(s => s.date === d), done = data.activities.filter(a => a.start.slice(0, 10) === d);
      const box = el('li', { className: d === today() ? 'today' : '' }, el('b', { textContent: day(d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }) }));
      const list = el('div');
      for (const e of during(d, d)) list.append(el('p', { className: e.race ? 'mark race' : 'mark', textContent: e.what }));
      for (const s of planned) {
        const item = el('div', { className: 'session' }, el('strong', { textContent: s.title }), el('span', { textContent: `${s.sport}, ${time(s.minutes)}, ${s.intensity}` }), el('p', { textContent: s.details }));
        item.style.borderColor = COLOR[s.intensity]; list.append(item);
      }
      for (const a of done) list.append(el('p', { className: 'done', textContent: `✓ ${a.name || 'Aktivität'}, ${time(Math.round((a.dur || 0) / 60))}` }));
      if (!planned.length && !done.length) list.append(el('p', { className: 'free', textContent: w ? 'Frei' : 'Nichts geplant' }));
      box.append(list); return box;
    });
    const total = minutes(week);
    return el('section', { className: 'wide' }, el('h2', { textContent: `Woche vom ${short(week)} bis ${short(addDays(week, 6))}` }), strip,
      el('p', { textContent: [w?.focus, total ? `${time(total)} geplant` : null].filter(Boolean).join('. ') }), el('ol', { className: 'days' }, ...rows));
  }

  const out = [], open = reportWeek(t, today());
  if (!t.profile || draft) {
    if (!draft) draft = { start: today() };
    if (t.problem && !t.profile) out.push(el('section', { className: 'wide notice' }, el('p', { textContent: t.problem })));
    return [...out, questions()];
  }
  const edit = el('button', { textContent: 'Angaben bearbeiten', onclick: () => { draft = structuredClone(t.profile); note = ''; render(); scrollTo(0, 0); } });
  if (t.problem) out.push(el('section', { className: 'wide notice' }, el('p', { textContent: t.problem })));
  if (open && !feedback) out.push(reportForm(open));
  if (!t.plan) return [...out, el('section', { className: 'wide' }, el('h2', { textContent: 'Deine Angaben sind gespeichert' }), el('p', { textContent: t.problem ? 'Sobald das behoben ist, entsteht dein Plan beim nächsten Aktualisieren.' : 'Dein Plan entsteht beim nächsten Aktualisieren.' }), el('div', { className: 'weeknav' }, edit))];
  const plan = t.plan, block = (title, ...texts) => texts.some(Boolean) ? el('section', {}, el('h2', { textContent: title }), ...texts.filter(Boolean).map(textContent => el('p', { className: 'read', textContent }))) : null;
  out.push(el('section', { className: 'wide' }, el('h2', { textContent: 'Dein Weg zum Ziel' }), el('p', { className: 'read', textContent: plan.summary }),
    el('p', { textContent: `Erstellt am ${new Date(plan.created).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' })}. Der nächste Plan entsteht in der Nacht auf Montag.` }), el('div', { className: 'weeknav' }, edit)),
    forecastBox(), schedule(plan), feedback ? reportForm(monday(today())) : open ? null : feedbackBox(), block('Dein aktueller Stand', plan.assessment), block('Was sich geändert hat', plan.changes),
    el('section', {}, el('h2', { textContent: 'Phasen' }), el('ol', { className: 'phases' }, ...plan.phases.map(p => el('li', { className: p.start <= today() && p.end >= today() ? 'now' : '' }, el('strong', { textContent: p.name }), el('span', { textContent: `${short(p.start)} bis ${short(p.end)}` }), el('p', { textContent: p.focus }))))),
    el('section', {}, el('h2', { textContent: 'Empfehlungen' }), el('ul', { className: 'phases' }, ...plan.tips.map(x => el('li', {}, el('strong', { textContent: x.topic }), el('p', { textContent: x.text }))))),
    el('section', { className: 'wide' }, el('p', { textContent: (data.test ? 'Beispielplan im Testkonto, nicht von Claude. Er' : 'Der Plan stammt von einer KI und') + ' ersetzt keinen ärztlichen Rat. Bei Schmerzen oder Krankheit pausiere und lass es abklären.' })));
  return out.filter(Boolean);
}

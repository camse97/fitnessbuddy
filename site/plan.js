// Ansicht „Plan“: Fragebogen, Wochenbericht und Trainingsplan. Alles Fremde landet nur als Text im DOM.
import { iso, day, addDays, monday, range, reportWeek } from './stats.js';
import { dictation } from './speech.js';

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const TIMES = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360];
const COLOR = { Erholung: 'var(--axis)', Locker: 'var(--s1)', Mittel: 'var(--s3)', Hart: 'var(--s2)', Kraft: 'var(--s4)' };
const short = d => day(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
const full = d => day(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const time = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
const today = () => iso(new Date());

let draft = null, report = null, week = null, note = '', busy = false;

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
  function spoken(store, key, label, hint, rows = 2, required = false) {
    const input = el('textarea', { rows, required, maxLength: 4000, value: store[key] || '' });
    input.oninput = () => { store[key] = input.value; };
    return field(label, input, hint, dictate(input));
  }
  function dictate(input) {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    const say = el('span', { textContent: Speech ? '' : 'Dieser Browser kann nicht mitschreiben. Klicke ins Textfeld und drücke Windows-Taste + H, am Handy das Mikrofon auf der Tastatur.' });
    say.setAttribute('role', 'status');
    if (!Speech) return el('div', { className: 'speak' }, say);
    const button = el('button', { type: 'button', textContent: 'Sprechen' });
    let base = '', heard = '', skip = 0, last = '';
    const talk = dictation(Speech, {
      begin: () => { base = input.value.trimEnd(); heard = last = ''; skip = 0; },
      text: full => {
        // Von Hand Geändertes bleibt stehen: nur der zuletzt diktierte Schluss wird ersetzt.
        const now = input.value;
        if (!now.endsWith(heard)) { base = now.trimEnd(); skip = last.length; }
        else base = now.slice(0, now.length - heard.length).trimEnd();
        last = full; const text = heard = full.slice(skip).trim(); input.value = `${base} ${text}`.trim().slice(0, 4000);
        input.dispatchEvent(new Event('input')); input.scrollTop = input.scrollHeight;
      },
      say: message => { say.textContent = message; },
      on: running => { button.textContent = running ? 'Stopp' : 'Sprechen'; button.setAttribute('aria-pressed', running); },
      alive: () => input.isConnected,
    });
    button.onclick = () => talk.running ? talk.stop() : talk.start();
    return el('div', { className: 'speak' }, button, say);
  }
  function choice(store, key, label, options) {
    const input = el('select', { required: true }, el('option', { value: '', textContent: 'Bitte wählen' }), ...options.map(([value, textContent]) => el('option', { value, textContent })));
    input.value = store[key] ?? ''; input.onchange = () => { store[key] = +input.value; };
    return field(label, input);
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
    const date = (key, label, hint, required) => { const i = el('input', { type: 'date', required, value: p[key] || '' }); i.oninput = () => { p[key] = i.value; until(); }; return field(label, i, hint); };
    const out = { build: el('span'), hold: el('span') };
    const count = (key, label, hint) => { const i = el('input', { type: 'number', min: 1, max: 52, inputMode: 'numeric', value: p[key] ?? '' }); i.oninput = () => { p[key] = i.value ? +i.value : null; until(); }; return field(label, i, hint, out[key]); };
    function until() {
      const built = p.start && p.build ? addDays(p.start, p.build * 7) : null, peak = p.seasonStart || built;
      out.build.textContent = built ? `bis ${full(built)}` : '';
      out.hold.textContent = peak && p.hold ? `${full(peak)} bis ${full(addDays(peak, p.hold * 7))}` : '';
    }
    p.minutes ??= Array(7).fill(0);
    const days = WEEKDAYS.map((name, i) => {
      const s = el('select', {}, ...[...new Set([...TIMES, p.minutes[i]])].sort((a, b) => a - b).map(m => el('option', { value: m, textContent: m ? time(m) : 'keine Zeit' })));
      s.value = p.minutes[i]; s.onchange = () => { p.minutes[i] = +s.value; }; return field(name, s);
    });
    const born = el('input', { type: 'number', min: 1900, max: new Date().getFullYear(), inputMode: 'numeric', value: p.born ?? '' }); born.oninput = () => { p.born = born.value ? +born.value : null; };
    const ok = el('input', { type: 'checkbox', required: true, checked: !!t.profile });
    until();
    const form = el('form', { className: 'ask' },
      group('Sport und Ziel',
        spoken(p, 'sport', 'Sportart', 'Wofür trainierst du hauptsächlich?', 1, true),
        spoken(p, 'goal', 'Ziel', 'Zum Beispiel ein Rennen, eine Zeit, eine Tour oder ein Fitnessziel.', 3, true),
        spoken(p, 'races', 'Wettkämpfe und wichtige Termine', 'Mit Datum. Welcher ist der wichtigste?')),
      group('Zeitplan', el('div', { className: 'cols' },
        date('start', 'Trainingsstart', 'Ab wann der Plan beginnt', true), date('seasonStart', 'Saisonstart', 'Wenn du eine Saison hast'),
        date('seasonEnd', 'Saisonende', 'Wenn du eine Saison hast'), date('end', 'Trainingsende', 'Der Tag, auf den du hinarbeitest', true),
        count('build', 'Aufbauphase in Wochen', 'Leer lassen, wenn Claude es vorschlagen soll'), count('hold', 'Form halten in Wochen', 'So lange soll deine Topform bestehen'))),
      group('Zeit für Training', el('p', { textContent: 'Wie viel Zeit hast du höchstens pro Tag? Zähle auch die Zeit für andere Sportarten mit.' }), el('div', { className: 'cols seven' }, ...days)),
      group('Über dich',
        spoken(p, 'general', 'Allgemein', 'Weitere Sportarten, feste Verpflichtungen, Ferien und alles, was sonst wichtig ist.', 4),
        spoken(p, 'level', 'Erfahrung und aktueller Stand', 'Seit wann trainierst du, was klappt gut, was fehlt dir?'),
        spoken(p, 'health', 'Verletzungen und Beschwerden', 'Auch alte, falls sie dich noch einschränken.'),
        spoken(p, 'gear', 'Ausrüstung und Orte', 'Zum Beispiel Pulsgurt, Leistungsmesser, Rolle, Gym, Hanteln.'),
        spoken(p, 'likes', 'Vorlieben', 'Was machst du gern, was gar nicht?'),
        field('Geburtsjahr', born, 'Freiwillig')),
      el('label', { className: 'check' }, ok, 'Zum Planen gehen meine Angaben, meine Wochenberichte und eine Zusammenfassung meiner Garmin-Werte an Claude von Anthropic. Namen von Einheiten und Orte aus Garmin gehen nicht mit.'),
      el('small', { textContent: 'Beim Sprechen wandelt dein Browser die Sprache in Text um, je nach Gerät über Server von Google, Microsoft oder Apple.' }),
      el('div', { className: 'weeknav' }, el('button', { className: 'send', disabled: busy, textContent: t.profile ? 'Speichern und neu planen' : 'Trainingsplan erstellen' }),
        t.profile ? el('button', { type: 'button', className: 'quiet', textContent: 'Abbrechen', onclick: () => { draft = null; note = ''; render(); } }) : null), status);
    form.onsubmit = e => {
      e.preventDefault();
      if (p.end <= p.start) return say('Das Trainingsende muss nach dem Trainingsstart liegen.');
      if (p.seasonStart && p.seasonEnd && p.seasonEnd < p.seasonStart) return say('Das Saisonende muss nach dem Saisonstart liegen.');
      if (!p.minutes.some(m => m > 0)) return say('Gib für mindestens einen Wochentag Zeit an.');
      submit({ profile: p }, () => { draft = null; week = null; scrollTo(0, 0); });
    };
    return el('section', { className: 'wide' }, el('h2', { textContent: t.profile ? 'Deine Angaben' : 'Dein Trainingsplan beginnt hier' }),
      el('p', { textContent: 'Aus deinen Angaben und deinen Garmin-Werten entsteht ein Plan für fünf Wochen. Du kannst alles später ändern.' }), form);
  }

  // ---------- Wochenbericht ----------
  function reportForm(of) {
    if (report?.week !== of) report = { week: of };
    const r = report, scale = (n, low, high) => Array.from({ length: n }, (_, i) => [i + 1, `${i + 1}${i === 0 ? ` (${low})` : i === n - 1 ? ` (${high})` : ''}`]);
    const form = el('form', { className: 'ask' }, el('div', { className: 'cols' },
      choice(r, 'feeling', 'Wie hast du dich gefühlt?', scale(5, 'schlecht', 'sehr gut')), choice(r, 'effort', 'Wie anstrengend war die Woche?', scale(10, 'sehr leicht', 'maximal')), choice(r, 'motivation', 'Wie motiviert bist du?', scale(5, 'gar nicht', 'sehr'))),
      spoken(r, 'text', 'Wie lief das Training?', 'Was ging gut, was nicht, was hast du ausgelassen?', 3, true),
      spoken(r, 'pain', 'Schmerzen oder Krankheit', 'Leer lassen, wenn alles gut ist.'),
      spoken(r, 'next', 'Was steht nächste Woche an?', 'Zum Beispiel Reisen, wenig Zeit oder ein Rennen.'),
      el('div', { className: 'weeknav' }, el('button', { className: 'send', disabled: busy, textContent: 'Bericht senden' })), status);
    form.onsubmit = e => { e.preventDefault(); submit({ report: r }, () => { report = null; }); };
    return el('section', { className: 'wide', id: 'bericht' }, el('h2', { textContent: `Wie war deine Woche vom ${short(of)} bis ${short(addDays(of, 6))}?` }),
      el('p', { textContent: of === monday(today()) ? 'Dein Bericht fliesst in den neuen Plan ein, der in der Nacht auf Montag entsteht.' : 'Nach dem Senden wird dein Plan mit diesem Bericht neu erstellt.' }), form);
  }

  // ---------- Plan ----------
  function schedule(plan) {
    const first = monday(today()), last = plan.weeks.at(-1).start, oldest = addDays(first, -28);
    week = week && week >= oldest && week <= last ? week : first;
    const sessions = [...(t.past || []), ...plan.weeks.flatMap(w => w.sessions)], w = plan.weeks.find(x => x.start === week);
    const go = (textContent, to) => el('button', { textContent, disabled: to < oldest || to > last, onclick: () => { week = to; render(); } });
    const rows = range(week, addDays(week, 6)).map(d => {
      const planned = sessions.filter(s => s.date === d), done = data.activities.filter(a => a.start.slice(0, 10) === d);
      const box = el('li', { className: d === today() ? 'today' : '' }, el('b', { textContent: day(d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }) }));
      const list = el('div');
      for (const s of planned) {
        const item = el('div', { className: 'session' }, el('strong', { textContent: s.title }), el('span', { textContent: `${s.sport}, ${time(s.minutes)}, ${s.intensity}` }), el('p', { textContent: s.details }));
        item.style.borderColor = COLOR[s.intensity]; list.append(item);
      }
      for (const a of done) list.append(el('p', { className: 'done', textContent: `✓ ${a.name || 'Aktivität'}, ${time(Math.round((a.dur || 0) / 60))}` }));
      if (!planned.length && !done.length) list.append(el('p', { className: 'free', textContent: w ? 'Frei' : 'Nichts geplant' }));
      box.append(list); return box;
    });
    const total = sessions.filter(s => s.date >= week && s.date <= addDays(week, 6)).reduce((n, s) => n + s.minutes, 0);
    const number = plan.weeks.indexOf(w) + 1;
    return el('section', { className: 'wide' }, el('h2', { textContent: `${number ? `Woche ${number} von 5: ` : ''}${short(week)} bis ${short(addDays(week, 6))}` }),
      el('p', { textContent: [w?.focus, total ? `${time(total)} geplant` : null].filter(Boolean).join('. ') }),
      el('div', { className: 'weeknav' }, go('Vorherige', addDays(week, -7)), go('Diese Woche', first), go('Nächste', addDays(week, 7))), el('ol', { className: 'days' }, ...rows));
  }

  const out = [], open = reportWeek(t, today());
  if (!t.profile || draft) {
    if (!draft) draft = { start: today() };
    if (t.problem && !t.profile) out.push(el('section', { className: 'wide notice' }, el('p', { textContent: t.problem })));
    return [...out, questions()];
  }
  const edit = el('button', { textContent: 'Angaben bearbeiten', onclick: () => { draft = structuredClone(t.profile); note = ''; render(); scrollTo(0, 0); } });
  if (t.problem) out.push(el('section', { className: 'wide notice' }, el('p', { textContent: t.problem })));
  if (open) out.push(reportForm(open));
  if (!t.plan) return [...out, el('section', { className: 'wide' }, el('h2', { textContent: 'Deine Angaben sind gespeichert' }), el('p', { textContent: t.problem ? 'Sobald das behoben ist, entsteht dein Plan beim nächsten Aktualisieren.' : 'Dein Plan entsteht beim nächsten Aktualisieren.' }), el('div', { className: 'weeknav' }, edit))];
  const plan = t.plan, block = (title, ...texts) => texts.some(Boolean) ? el('section', {}, el('h2', { textContent: title }), ...texts.filter(Boolean).map(textContent => el('p', { className: 'read', textContent }))) : null;
  out.push(el('section', { className: 'wide' }, el('h2', { textContent: 'Dein Weg zum Ziel' }), el('p', { className: 'read', textContent: plan.summary }),
    el('p', { textContent: `Erstellt am ${new Date(plan.created).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' })}, Ziel am ${full(t.profile.end)}. Der nächste Plan entsteht in der Nacht auf Montag.` }), el('div', { className: 'weeknav' }, edit)),
    schedule(plan), block('Dein aktueller Stand', plan.assessment), block('Was sich geändert hat', plan.changes),
    el('section', {}, el('h2', { textContent: 'Phasen' }), el('ol', { className: 'phases' }, ...plan.phases.map(p => el('li', { className: p.start <= today() && p.end >= today() ? 'now' : '' }, el('strong', { textContent: p.name }), el('span', { textContent: `${short(p.start)} bis ${short(p.end)}` }), el('p', { textContent: p.focus }))))),
    el('section', {}, el('h2', { textContent: 'Empfehlungen' }), el('ul', { className: 'phases' }, ...plan.tips.map(x => el('li', {}, el('strong', { textContent: x.topic }), el('p', { textContent: x.text }))))),
    el('section', { className: 'wide' }, el('p', { textContent: (data.test ? 'Beispielplan im Testkonto, nicht von Claude. Er' : 'Der Plan stammt von einer KI und') + ' ersetzt keinen ärztlichen Rat. Bei Schmerzen oder Krankheit pausiere und lass es abklären.' })));
  return out.filter(Boolean);
}

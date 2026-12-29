// Diktieren: schreibt schon während des Sprechens mit. Antwortet der Onlinedienst des Browsers nicht,
// folgt die Erkennung auf dem Gerät. Bleibt auch die stumm, wird das gesagt statt verschwiegen.
let current = null;

// Android meldet fertige Sätze teils mehrfach und jeweils länger, deshalb zählt dann nur der letzte.
export function join(results) {
  const parts = [];
  for (const r of results) {
    const text = r[0].transcript.trim(), last = parts.at(-1);
    if (!text) continue;
    if (last && text.toLowerCase().startsWith(last.toLowerCase())) parts[parts.length - 1] = text; else parts.push(text);
  }
  return parts.join(' ').replaceAll('ß', 'ss');
}

const HELP = 'Klicke ins Textfeld und drücke Windows-Taste + H, am Handy das Mikrofon auf der Tastatur.';
const MIC = {
  'not-allowed': 'Das Mikrofon ist für diese Seite nicht freigegeben. Erlaube es links neben der Adresse.',
  'audio-capture': 'Kein Mikrofon gefunden. Prüfe, welches Mikrofon im Browser ausgewählt ist.',
};

// ui: text(neu) schreibt, say(Hinweis) meldet, on(läuft) schaltet den Knopf, alive() prüft, ob das Feld noch da ist.
export function dictation(Speech, ui, wait = 8000) {
  let rec = null, wanted = false, local = false, timer, quick = 0, silent = 0, wrote = false;
  const quiet = () => clearTimeout(timer);
  const later = (fn, times = 1) => { quiet(); timer = setTimeout(fn, wait * times); };
  const drop = () => { quiet(); const old = rec; rec = null; if (old) { old.onresult = old.onerror = old.onend = old.onspeechstart = null; try { old.abort(); } catch { /* schon beendet */ } } };

  function finish(message = '') {
    wanted = false; drop();
    if (current === api) current = null;
    ui.on(false); ui.say(message);
  }
  async function onDevice() {
    const want = { langs: ['de-DE'], processLocally: true };
    try {
      let state = await Speech.available(want);
      if (state === 'downloadable' || state === 'downloading') {
        if (wanted) ui.say('Dein Browser lädt einmalig das deutsche Sprachpaket …');
        let clock;
        const limit = new Promise(done => { clock = setTimeout(done, 90000, false); });
        try { state = await Promise.race([Speech.install(want), limit]) ? 'available' : ''; } finally { clearTimeout(clock); }
      }
      return state === 'available';
    } catch { return false; }
  }
  async function next(code) {
    drop();
    if (!local && wanted && typeof Speech.available === 'function') {
      if (await onDevice()) { if (wanted) { local = true; quick = 0; listen(); } return; }
    }
    if (wanted) finish(`Dein Browser hört zu, liefert aber keinen Text (${code}). ${HELP}`);
  }
  function listen() {
    if (!wanted) return;
    if (!ui.alive()) return finish();
    const mine = rec = new Speech(), began = Date.now();
    let got = false, failed = false;
    ui.begin();
    mine.lang = 'de-DE'; mine.continuous = true; mine.interimResults = true;
    if (local) mine.processLocally = true;
    mine.onspeechstart = () => { if (!got && wanted) later(() => next('keine Antwort')); };
    mine.onresult = e => {
      const text = join(e.results);
      if (!text) return;
      quiet(); got = wrote = true; quick = silent = 0;
      ui.text(text); if (wanted) ui.say('Ich schreibe mit …');
    };
    mine.onerror = e => {
      if (e.error === 'aborted') return;
      if (e.error === 'no-speech') { silent++; return; }
      failed = true;
      if (!wanted) return;
      if (MIC[e.error]) finish(MIC[e.error]); else next(e.error);
    };
    mine.onend = () => {
      if (rec !== mine || failed) return;
      if (!wanted) return finish(wrote ? '' : `Es kam kein Text an. ${HELP}`);
      // Browser beenden nach einer Pause von selbst: weiter zuhören, bis jemand auf Stopp drückt.
      quick = !got && Date.now() - began < 1000 ? quick + 1 : 0;
      if (quick > 2) return next('bricht sofort ab');
      if (silent > 2) return finish('Ich höre nichts. Prüfe, welches Mikrofon im Browser ausgewählt ist und ob es stumm ist.');
      quiet(); rec = null; timer = setTimeout(listen, 200);
    };
    ui.say(silent ? 'Ich höre nichts. Prüfe, welches Mikrofon im Browser ausgewählt ist.' : local ? 'Ich höre zu, Erkennung auf deinem Gerät …' : 'Ich höre zu …');
    later(() => next('keine Antwort'), 2);
    try { mine.start(); } catch { next('Start nicht möglich'); }
  }
  const api = {
    start() { current?.cancel(); current = api; wanted = true; wrote = false; quick = silent = 0; ui.on(true); listen(); },
    // Der letzte Satz kommt oft erst nach dem Stopp, deshalb kurz darauf warten.
    stop() { wanted = false; if (!rec) return finish(); const mine = rec; quiet(); ui.say('Einen Moment …'); timer = setTimeout(() => { if (rec === mine) mine.onend?.(); }, 3000); try { mine.stop(); } catch { finish(); } },
    cancel() { finish(); },
    get running() { return wanted; },
  };
  return api;
}

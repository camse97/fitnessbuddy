"""Holt die Garmin-Daten jeder Person und schreibt sie nach site/data.enc.json.

Jede Person wird mit ihrem eigenen Passwort verschlüsselt. Platz 1 nutzt
GARMIN_PERSONAL_API_KEY und DASHBOARD_PASSWORD, die Plätze 2 bis 6 nutzen
PERSON_<n>_GARMIN_KEY, PERSON_<n>_PASSWORD und wahlweise PERSON_<n>_NAME.
Das Protokoll eines öffentlichen Repositorys ist öffentlich. Deshalb gibt dieses
Skript nur Platznummern und Statuscodes aus, nie Namen, Messwerte oder Antworttexte.
"""

import base64
import datetime as dt
import json
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

import plan
import weather

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site" / "data.enc.json"
STATE = ROOT / "state"  # Zweig "plaene": Angaben, Berichte und Pläne, je Person verschlüsselt
HISTORY_DAYS = 365 + 60  # 60 Tage Vorlauf, damit die Fitnesskurve über ein ganzes Jahr stimmt
PAGE = 99
ITERATIONS = 600_000
MIN_PASSWORD = 16
SLOTS = range(1, 7)
# Fest, damit ein Gerät angemeldet bleiben kann. Ein Salt ist nicht geheim.
SALT = bytes.fromhex("e2881db966d39f520e6c0c3fc1c7813d")


def dig(record, *path):
    for key in path:
        record = record.get(key) if isinstance(record, dict) else None
    return record


def windows(start, end, size):
    while start <= end:
        last = min(start + dt.timedelta(days=size - 1), end)
        yield start, last
        start = last + dt.timedelta(days=1)


def activity(a):
    return {
        "id": a.get("activityId"),
        "name": a.get("activityName"),
        "type": dig(a, "activityType", "typeKey"),
        "start": a.get("startTimeLocal"),
        "dur": a.get("movingDuration") or a.get("duration"),
        "dist": a.get("distance"),
        "elev": a.get("elevationGain"),
        "hr": a.get("averageHR"),
        "load": a.get("activityTrainingLoad"),
        "z": [a.get(f"hrTimeInZone_{i}") or 0 for i in range(1, 6)],
    }


def day(d):
    return {
        "d": d.get("calendarDate"),
        "rhr": dig(d, "heartRate", "restingValue"),
        "stress": dig(d, "stress", "avgLevel"),
        "bb": dig(d, "bodyBattery", "maxValue"),
        "steps": dig(d, "movement", "steps", "value"),
        "goal": dig(d, "movement", "steps", "goal"),
        "kcal": dig(d, "calories", "burnedTotal"),
        "active": dig(d, "calories", "burnedActive"),
    }


def night(s):
    return {
        "d": s.get("calendarDate"),
        "total": s.get("sleepTimeSeconds"),
        "deep": s.get("deepSleepSeconds"),
        "rem": s.get("remSleepSeconds"),
        "light": s.get("lightSleepSeconds"),
        "score": dig(s, "sleepScores", "overall", "value"),
    }


def hrv(h):
    return {
        "d": h.get("calendarDate"),
        "avg": h.get("lastNightAvg"),
        "low": dig(h, "baseline", "balancedLow"),
        "high": dig(h, "baseline", "balancedUpper"),
    }


def vo2(v):
    value = v.get("generic") or v.get("cycling") or {}
    return {
        "d": value.get("calendarDate"),
        "v": value.get("vo2MaxPreciseValue") or value.get("vo2MaxValue"),
    }


def with_retry(read, sleep=time.sleep):
    """429 und 5xx sind vorübergehend, alles andere nicht."""
    for wait in (5, 30, 90, None):
        try:
            return read()
        except Exception as exc:
            status = getattr(exc, "status_code", None)
            if wait is None or status is None or (status != 429 and status < 500):
                raise
            sleep(wait)


def search(client, **params):
    params = {"limit": PAGE, "sortBy": "startLocal", "sortOrder": "desc", **params}
    return with_retry(
        lambda: client.get("/activitylist-service/activities/search/activities", params=params)
    ) or []


def fetch_activities(client, start, end):
    """Blättert bis zur ersten leeren Seite, weil Garmin Seiten kürzen kann.

    Die neueste Seite ohne Datumsfilter dient als Gegenprobe: Was nur dort
    auftaucht, hätte der Datumsfilter verschluckt.
    """
    found, offset = {}, 0
    while page := search(client, start=offset, startDate=start.isoformat(), endDate=end.isoformat()):
        if all(a["activityId"] in found for a in page):
            break
        found |= {a["activityId"]: a for a in page}
        offset += len(page)
    newest = {
        a["activityId"]: a
        for a in search(client, start=0)
        if (a.get("startTimeLocal") or "") >= start.isoformat()
    }
    return [activity(a) for a in (newest | found).values() if a.get("startTimeLocal")]


def collect(client, today):
    start = today - dt.timedelta(days=HISTORY_DAYS - 1)

    def ranged(read, size, pick=lambda page: page):
        rows = []
        for first, last in windows(start, today, size):
            rows += pick(with_retry(lambda: read(first, last))) or []
        return rows

    # Ohne Aktivitäten ist das Dashboard sinnlos: Fehler hier brechen den Lauf ab.
    data = {"activities": fetch_activities(client, start, today), "missing": []}
    optional = {
        "days": lambda: map(day, ranged(client.get_daily_summaries, 365, lambda p: dig(p, "data"))),
        "sleep": lambda: map(night, ranged(client.get_daily_sleep_summaries, 31)),
        "hrv": lambda: map(hrv, ranged(client.get_daily_hrv_summaries, 366, lambda p: dig(p, "hrvSummaries"))),
        "vo2": lambda: map(vo2, ranged(client.get_daily_vo2_max, 366)),
    }
    for name, read in optional.items():
        try:
            data[name] = sorted((r for r in read() if r["d"]), key=lambda r: r["d"])
        except Exception as exc:
            print(f"{name}: nicht verfügbar ({getattr(exc, 'status_code', type(exc).__name__)})")
            data[name] = []
            data["missing"].append(name)
    return data


def derive(password):
    return PBKDF2HMAC(hashes.SHA256(), 32, SALT, ITERATIONS).derive(password.encode())


def seal(data, key):
    nonce = os.urandom(12)
    sealed = AESGCM(key).encrypt(nonce, json.dumps(data, separators=(",", ":")).encode(), None)
    return {"iv": base64.b64encode(nonce).decode(), "data": base64.b64encode(sealed).decode()}


def unseal(box, key):
    """Inhalt oder None, wenn der Block nicht zu diesem Schlüssel gehört."""
    try:
        return json.loads(AESGCM(key).decrypt(base64.b64decode(box["iv"]), base64.b64decode(box["data"]), None))
    except (InvalidTag, ValueError, KeyError, TypeError):
        return None


def encrypt(data, password):
    return {"v": 1, "iter": ITERATIONS, "salt": base64.b64encode(SALT).decode()} | seal(data, derive(password))


def read_people(env):
    """Belegte Plätze mit Schlüssel, Passwort und Name; dazu verständliche Fehler."""
    people, problems = {}, {}
    for slot in SLOTS:
        names = ("GARMIN_PERSONAL_API_KEY", "DASHBOARD_PASSWORD") if slot == 1 else (f"PERSON_{slot}_GARMIN_KEY", f"PERSON_{slot}_PASSWORD")
        api_key, password = env.get(names[0], "").strip(), env.get(names[1], "")
        if not api_key and not password:
            continue
        if not api_key:
            problems[slot] = "Der Garmin-Schlüssel fehlt oder das Secret heisst anders."
        elif len(password) < MIN_PASSWORD:
            problems[slot] = f"Das Passwort fehlt oder hat weniger als {MIN_PASSWORD} Zeichen."
        elif password in [p["password"] for p in people.values()]:
            problems[slot] = "Dieses Passwort nutzt schon jemand anderes. Jede Person braucht ein eigenes."
        else:
            people[slot] = {"key": api_key, "password": password, "name": env.get(f"PERSON_{slot}_NAME", "").strip()}
    return people, problems


def fetch_garmin(api_key):
    from garmin_personal_api import GarminPersonalApiClient, PersonalApiAuthenticator

    with PersonalApiAuthenticator() as auth:
        token = with_retry(lambda: auth.obtain_token(api_key))
    with GarminPersonalApiClient(token.access_token) as client:
        return collect(client, dt.date.today())


def previous_boxes(env):
    """Zuletzt veröffentlichte, verschlüsselte Stände, falls ein Abruf scheitert."""
    owner, _, repo = env.get("GITHUB_REPOSITORY", "").partition("/")
    if not repo:
        return {}
    try:
        with urllib.request.urlopen(f"https://{owner}.github.io/{repo}/data.enc.json", timeout=30) as res:
            old = json.load(res)
        return {1: {k: v for k, v in old.items() if k != "others"}} | {b["slot"]: b for b in old.get("others", [])}
    except (OSError, ValueError):
        return {}


def load_state(slot, key):
    try:
        return unseal(json.loads((STATE / f"{slot}.json").read_text()), key) or {}
    except (OSError, ValueError):
        return {}


def save_state(slot, state, key):
    STATE.mkdir(exist_ok=True)
    (STATE / f"{slot}.json").write_text(json.dumps(seal(state, key)))


def add_weather(slot, state, data, sky):
    """Prognose für die Postleitzahl aus den Angaben. Ohne sie läuft alles weiter wie bisher."""
    if not (code := (state.get("profile") or {}).get("zip")):
        return
    try:
        data["weather"] = sky(code) or {"zip": code, "days": []}
    except Exception as exc:
        print(f"::warning::Person {slot}: Wetter nicht verfügbar ({type(exc).__name__})")


def training(slot, key, data, sent, api_key, ask, sky=weather.forecast):
    """Übernimmt eine Sendung aus dem Browser, plant bei Bedarf neu und liefert den Stand fürs Dashboard."""
    state, today = load_state(slot, key), dt.date.today()
    before, problem = json.dumps(state), None
    try:
        if sent:
            plan.apply_update(state, sent)
            save_state(slot, state, key)  # Eingaben überstehen auch einen Absturz beim Planen
        data.pop("weather", None)
        add_weather(slot, state, data, sky)
        if plan.due(state, today):
            plan.make(state, data, today, api_key, ask)
            print(f"Person {slot}: neuer Trainingsplan")
    except plan.PlanError as exc:
        problem = str(exc)
        print(f"Person {slot}: kein neuer Trainingsplan")
    except Exception as exc:  # Ein Fehler beim Planen darf das Dashboard nie aufhalten.
        problem = "Der Plan konnte nicht erstellt werden. Der nächste Lauf versucht es erneut."
        print(f"::warning::Person {slot}: Trainingsplan fehlgeschlagen ({type(exc).__name__})")
    if json.dumps(state) != before:
        save_state(slot, state, key)
    shown = {k: state[k] for k in ("seen", "prefs", "profile", "reports", "plan", "past", "since", "targets", "peakRace") if k in state}
    return shown | ({"problem": problem} if problem else {})


def build(env, fetch=fetch_garmin, previous=previous_boxes, ask=plan.ask_claude):
    people, problems = read_people(env)
    boxes, ready = {}, {}
    old = None
    for slot, person in people.items():
        person["aes"] = derive(person["password"])
        try:
            data = fetch(person["key"])
            data["generated"] = dt.datetime.now(dt.UTC).isoformat(timespec="seconds")
        except Exception as exc:
            status = getattr(exc, "status_code", None)
            hint = " Der Garmin-Schlüssel ist vermutlich abgelaufen." if status in (400, 401, 403) else ""
            problems[slot] = f"Garmin-Abruf fehlgeschlagen ({status or type(exc).__name__}).{hint}"
            old = previous(env) if old is None else old
            data = unseal(old.get(slot), person["aes"])  # letzter Stand, damit Plan und Bericht trotzdem gehen
        if data:
            ready[slot] = data
    # Die Sendung verrät nicht, von wem sie ist: Nur der passende Schlüssel öffnet sie.
    iv, _, sealed = env.get("UPDATE", "").strip().partition(".")
    sent = {slot: unseal({"iv": iv, "data": sealed}, people[slot]["aes"]) for slot in ready} if sealed else {}
    if sealed and not any(sent.values()):
        print("::warning::Eine Sendung passt zu keinem Passwort und wurde verworfen.")
    api_key = env.get("ANTHROPIC_API_KEY", "").strip()
    with ThreadPoolExecutor() as pool:
        jobs = {slot: pool.submit(training, slot, people[slot]["aes"], data, sent.get(slot), api_key, ask) for slot, data in ready.items()}
    for slot, data in ready.items():
        data["training"] = jobs[slot].result()
        data.pop("refresh", None)
        # Darf nur Abläufe dieses Repositorys steuern und wird erst mit einem Passwort lesbar.
        if token := env.get("DASHBOARD_REFRESH_TOKEN", "").strip():
            data["refresh"] = {"repo": env.get("GITHUB_REPOSITORY"), "token": token}
        if slot != 1:
            data["guest"] = True
            data["name"] = people[slot]["name"]
        boxes[slot] = encrypt(data, people[slot]["password"])
    if lost := problems.keys() - boxes.keys():
        old = previous(env) if old is None else old
        boxes |= {slot: old[slot] for slot in lost if slot in old}
    return boxes, problems


def test_box(env):
    """Marke fürs Testkonto. Sie enthält nichts Geheimes, weil das Testpasswort kurz sein darf."""
    password = env.get("TEST_PASSWORD", "").strip()
    if not password:
        return []
    if password in [p["password"] for p in read_people(env)[0].values()]:
        print("::warning::Testkonto: Dieses Passwort nutzt schon jemand anderes.")
        return []
    print("Testkonto: aktuell")
    return [{"slot": "test"} | seal({"test": True}, derive(password))]


def main():
    boxes, problems = build(os.environ)
    for slot in sorted(boxes.keys() | problems.keys()):
        print(f"::warning::Person {slot}: {problems[slot]}" if slot in problems else f"Person {slot}: aktuell")
    if not boxes and not problems:
        print("Noch keine Secrets hinterlegt: Die Seite zeigt Beispieldaten.")
        return
    if 1 not in boxes:
        sys.exit("Für Person 1 gibt es keine Daten. Die bisherige Seite bleibt online.")
    others = [{"slot": slot, "iv": box["iv"], "data": box["data"]} for slot, box in sorted(boxes.items()) if slot != 1]
    others += test_box(os.environ)
    OUT.write_text(json.dumps(boxes[1] | {"others": others}))
    if output := os.environ.get("GITHUB_OUTPUT"):
        with open(output, "a") as file:
            file.write(f"problems={len(problems) or ''}\n")


if __name__ == "__main__":
    main()

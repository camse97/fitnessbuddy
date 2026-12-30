"""Wetterprognose von MeteoSchweiz (Open Data, Quelle: MeteoSchweiz) für eine Postleitzahl.

Geladen werden immer die Dateien mit allen Orten. MeteoSchweiz erfährt deshalb nicht, wo jemand trainiert.
Format: https://opendatadocs.meteoswiss.ch/e-forecast-data/e4-local-forecast-data
"""

import csv
import datetime as dt
import functools
import io
import json
import sys
import threading
import urllib.request
from zoneinfo import ZoneInfo

NAME = "ch.meteoschweiz.ogd-local-forecasting"
ITEMS = f"https://data.geo.admin.ch/api/stac/v1/collections/{NAME}/items/"
POINTS = f"https://data.geo.admin.ch/{NAME}/ogd-local-forecasting_meta_point.csv"
FIELDS = {"jp2000d0": "code", "tre200px": "max", "tre200pn": "min", "rka150p0": "rain"}
ZURICH = ZoneInfo("Europe/Zurich")
SYMBOLS = {
    "sonne": {1: "sonnig", 2: "ziemlich sonnig", 26: "hohe Wolken"},
    "wolken": {3: "teilweise sonnig", 4: "wechselnd bewölkt", 5: "bedeckt", 35: "bedeckt und trocken"},
    "nebel": {27: "Hochnebel", 28: "Nebel"},
    "regen": {6: "einzelne Regenschauer", 9: "einige Regenschauer", 14: "schwacher Regen", 17: "zeitweise Regen", 20: "anhaltender Regen", 29: "einzelne Regenschauer", 32: "einige Regenschauer", 33: "häufige Regenschauer"},
    "schnee": {7: "einzelne Regen- oder Schneeschauer", 8: "einzelne Schneeschauer", 10: "einige Regen- oder Schneeschauer", 11: "einige Schneeschauer", 15: "schwacher Schnee oder Regen", 16: "schwacher Schneefall",
               18: "zeitweise Schnee oder Regen", 19: "zeitweise Schneefall", 21: "anhaltender Regen oder Schnee", 22: "anhaltender Schneefall", 30: "leichter Schneefall", 31: "Schnee- oder Regenschauer", 34: "häufige Schneeschauer"},
    "gewitter": {12: "leicht gewitterhaft", 13: "gewitterhaft", 23: "leicht gewitterhaft", 24: "gewitterhaft", 25: "stark gewitterhaft", 36: "gewitterhaft", 37: "Gewitter und Schneeschauer", 38: "Gewitter und Regenschauer",
                 39: "Gewitter und Schneeschauer", 40: "leicht gewitterhaft", 41: "leicht gewitterhaft", 42: "Gewitter und Schneeschauer"},
}
LOCK = threading.Lock()


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "fitness-dashboard"})
    for last in (False, True):
        try:
            with urllib.request.urlopen(request, timeout=60) as res:
                return res.read()
        except OSError:
            if last:
                raise


def rows(url):
    return csv.DictReader(io.StringIO(get(url).decode("latin-1")), delimiter=";")


def newest_run():
    """Dateien des neusten Laufs, der alle Werte enthält. Je Tag gibt es einen Eintrag mit allen Läufen."""
    today = dt.datetime.now(dt.UTC).date()
    for day in (today, today - dt.timedelta(days=1)):
        try:
            assets = json.loads(get(f"{ITEMS}{day:%Y%m%d}-ch"))["assets"]
        except (OSError, ValueError, KeyError):
            continue
        runs = {}
        for name, asset in assets.items():
            parts = name.split(".")  # vnut12.lssw.JJJJMMTTHHMM.<Wert>.csv
            if len(parts) == 5 and parts[3] in FIELDS:
                runs.setdefault(parts[2], {})[parts[3]] = asset["href"]
        if complete := [r for r, files in runs.items() if len(files) == len(FIELDS)]:
            return max(complete), runs[max(complete)]
    raise LookupError("keine vollständige Prognose")


@functools.cache
def tables():
    """Einmal je Lauf: Ortsnamen und Tageswerte aller Postleitzahlen."""
    places = {int(r["point_id"]): r["point_name"] for r in rows(POINTS) if r["point_type_id"] == "2"}
    run, files = newest_run()
    values = {}
    for name, field in FIELDS.items():
        for r in rows(files[name]):
            if r["point_type_id"] == "2" and r[name] not in ("", None):
                # Der Tag beginnt um Mitternacht Ortszeit, angegeben ist er in UTC.
                day = dt.datetime.strptime(r["Date"], "%Y%m%d%H%M").replace(tzinfo=dt.UTC).astimezone(ZURICH).date().isoformat()
                values.setdefault(int(r["point_id"]), {}).setdefault(day, {})[field] = float(r[name])
    return places, run, values


def rate(kind, high, rain):
    """Wie gut sich der Tag für Training draussen eignet."""
    if kind == "gewitter" or rain >= 4 or high < -8:
        return "schlecht"
    return "gut" if kind in ("sonne", "wolken", "nebel") and rain <= .5 and high >= -2 else "mittel"


def forecast(zip_code, today=None):
    """Prognose für bis zu neun Tage oder None, wenn MeteoSchweiz die Postleitzahl nicht kennt."""
    with LOCK:
        places, run, values = tables()
    # Sammelnummern wie 3000 oder 8000 fehlen bei MeteoSchweiz, dann gilt die nächste Nummer derselben Stadt.
    known = [p for p in places if p in values and 0 <= p // 100 - zip_code <= 20 and (p // 100 == zip_code or zip_code % 100 == 0)]
    if not known:
        return None
    point = min(known)
    today, days = (today or dt.datetime.now(ZURICH).date()).isoformat(), []
    for d, v in sorted(values[point].items()):
        if d < today or len(v) < len(FIELDS):
            continue
        kind, words = next(((k, names[int(v["code"]) % 100]) for k, names in SYMBOLS.items() if int(v["code"]) % 100 in names), ("wolken", "bewölkt"))
        days.append({"d": d, "kind": kind, "text": words, "max": round(v["max"]), "min": round(v["min"]), "rain": round(v["rain"], 1), "rate": rate(kind, v["max"], v["rain"])})
    return {"zip": zip_code, "place": places[point], "run": dt.datetime.strptime(run, "%Y%m%d%H%M").replace(tzinfo=dt.UTC).isoformat(), "days": days}


if __name__ == "__main__":  # Probe: python scripts/weather.py 3000
    result = forecast(int(sys.argv[1]))
    if not result:
        places, run, values = tables()
        near = [p for p in sorted(places) if abs(p // 100 - int(sys.argv[1])) < 60][:8]
        sys.exit(f"Kein Ort. Lauf {run}, {len(places)} Orte, {len(values)} mit Werten, in der Nähe {near}, Beispiel {next(iter(values.items()), None)}")
    print(result["place"], result["run"])
    for x in result["days"]:
        print(x)

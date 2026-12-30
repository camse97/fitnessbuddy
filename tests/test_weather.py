import datetime as dt
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import plan
import sync
import weather

RUN = f"{dt.datetime.now(dt.UTC):%Y%m%d}"
VALUES = {"jp2000d0": (1, 20), "tre200px": (5.4, 3), "tre200pn": (-2.2, 1), "rka150p0": (0, 9.31)}


def fake(url):
    if "meta_point" in url:
        return "point_id;point_type_id;postal_code;point_name\n300000;2;3000;Bern\n300000;1;;Station\n800101;2;8001;Zürich\n".encode("latin-1")
    if "/items/" in url:
        names = [f"vnut12.lssw.{RUN}{h}.{p}.csv" for h in ("0700", "0800") for p in VALUES] + [f"vnut12.lssw.{RUN}0900.tre200px.csv"]
        return json.dumps({"assets": {n: {"href": "https://x/" + n} for n in names}}).encode()
    name = url.split(".")[-2]
    lines = [f"point_id;point_type_id;Date;{name}", f"300000;1;202612292300;{99}"]
    for p in (300000, 800101):
        lines += [f"{p};2;202612292300;{VALUES[name][0]}", f"{p};2;202612302300;{VALUES[name][1]}"]
    return "\n".join(lines).encode("latin-1")


class WeatherTest(unittest.TestCase):
    def setUp(self):
        weather.tables.cache_clear()
        self.addCleanup(weather.tables.cache_clear)
        patch = mock.patch.object(weather, "get", side_effect=fake)
        self.get = patch.start()
        self.addCleanup(patch.stop)

    def test_days_are_local_and_rated(self):
        got = weather.forecast(3000, dt.date(2026, 12, 30))
        self.assertEqual((got["place"], got["run"][11:16]), ("Bern", "08:00"))
        self.assertEqual(got["days"][0], {"d": "2026-12-30", "kind": "sonne", "text": "sonnig", "max": 5, "min": -2, "rain": 0.0, "rate": "gut"})
        self.assertEqual([x["rate"] for x in got["days"]], ["gut", "schlecht"])
        self.assertEqual(weather.forecast(8001, dt.date(2026, 12, 31))["place"], "Zürich")
        self.assertEqual(weather.forecast(8000, dt.date(2026, 12, 31))["place"], "Zürich")
        self.assertIsNone(weather.forecast(8002))
        self.assertIsNone(weather.forecast(9999))
        self.assertFalse(any("3000" in str(c.args[0]).split("lssw")[0] for c in self.get.call_args_list))  # der Ort verlässt den Ablauf nicht

    def test_reaches_the_plan_and_never_blocks(self):
        state, data = {"profile": {"zip": 3000}}, {}
        sync.add_weather(1, state, data, lambda z: weather.forecast(z, dt.date(2026, 12, 30)))
        full = {}
        plan.apply_update(full, {"at": 1, "profile": {"zip": "3000", "start": "2026-12-01", "minutes": [60] * 7, "goal": "x", "sport": "y"}})
        self.assertEqual(full["profile"]["zip"], 3000)
        self.assertEqual(json.loads(plan.question(full, data, dt.date(2026, 12, 30)))["wetter"][1]["eignung_draussen"], "schlecht")
        lost = {}
        sync.add_weather(1, state, lost, mock.Mock(side_effect=OSError))
        self.assertEqual(lost, {})


if __name__ == "__main__":
    unittest.main()

import base64
import datetime as dt
import json
import sys
import unittest
from pathlib import Path

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import sync

TODAY = dt.date(2026, 12, 29)


class HttpError(Exception):
    def __init__(self, status_code):
        self.status_code = status_code


class FakeClient:
    """Antwortet in der Form der offiziellen Garmin-Referenz."""

    def __init__(self, count=120):
        self.count = count
        self.sleep_windows = []

    def get(self, path, *, params):
        start = params["start"]
        if "startDate" not in params:
            start, self.unfiltered = -2, True  # zwei neuere Einheiten nur ohne Filter
        limit = min(params["limit"], 40)  # Garmin liefert weniger als verlangt
        return [
            {"activityId": i, "activityName": "Lauf", "activityType": {"typeKey": "running"},
             "startTimeLocal": "2026-12-20 08:00:00", "duration": 3600.0, "distance": 10000.0,
             "averageHR": 140, "activityTrainingLoad": 90.5, "hrTimeInZone_2": 3000,
             "startLatitude": 47.1}
            for i in range(start, min(start + limit, self.count))
        ]

    def get_daily_summaries(self, a, b):
        if not a <= dt.date(2026, 12, 28) <= b:
            return {"data": []}
        return {"data": [{"calendarDate": "2026-12-28", "heartRate": {"restingValue": 48},
                          "movement": {"steps": {"value": 8200, "goal": 9000}},
                          "calories": {"burnedTotal": 2500, "burnedActive": 600}}]}

    def get_daily_sleep_summaries(self, a, b):
        self.sleep_windows.append((a, b))
        return [{"calendarDate": b.isoformat(), "sleepTimeSeconds": 27000,
                 "sleepScores": {"overall": {"value": 81}}}]

    def get_daily_hrv_summaries(self, a, b):
        raise HttpError(404)

    def get_daily_vo2_max(self, a, b):
        if not a <= dt.date(2026, 12, 28) <= b:
            return None
        return [{"generic": {"calendarDate": "2026-12-28", "vo2MaxPreciseValue": 51.3}}, {"generic": None}]


class SyncTest(unittest.TestCase):
    def test_collects_all_pages_and_tolerates_missing_metrics(self):
        client = FakeClient()
        data = sync.collect(client, TODAY)
        self.assertEqual(len(data["activities"]), 122)
        self.assertEqual(data["activities"][0]["z"], [0, 3000, 0, 0, 0])
        self.assertEqual(data["missing"], ["hrv"])
        self.assertEqual(data["days"][0]["rhr"], 48)
        self.assertEqual([data["days"][0][k] for k in ("steps", "goal", "kcal", "active")], [8200, 9000, 2500, 600])
        self.assertEqual(data["sleep"][-1]["score"], 81)
        self.assertEqual(data["vo2"], [{"d": "2026-12-28", "v": 51.3}])
        self.assertTrue(all((b - a).days <= 30 for a, b in client.sleep_windows))
        self.assertEqual(client.sleep_windows[-1][1], TODAY)

    def test_location_is_dropped(self):
        self.assertNotIn("47.1", json.dumps(sync.collect(FakeClient(), TODAY)))

    def test_activity_errors_abort(self):
        client = FakeClient()
        client.get = lambda *_, **__: (_ for _ in ()).throw(HttpError(401))
        with self.assertRaises(HttpError):
            sync.collect(client, TODAY)

    def test_retries_only_temporary_errors(self):
        calls = []

        def read(status):
            calls.append(status)
            if len(calls) < 3:
                raise HttpError(status)
            return "ok"

        self.assertEqual(sync.with_retry(lambda: read(429), sleep=lambda _: None), "ok")
        calls.clear()
        with self.assertRaises(HttpError):
            sync.with_retry(lambda: read(403), sleep=lambda _: None)
        self.assertEqual(len(calls), 1)

    def test_encryption(self):
        box = sync.encrypt({"rhr": 48}, "ein langes passwort")
        raw = {k: base64.b64decode(box[k]) for k in ("salt", "iv", "data")}

        def read(password):
            key = PBKDF2HMAC(hashes.SHA256(), 32, raw["salt"], box["iter"]).derive(password)
            return AESGCM(key).decrypt(raw["iv"], raw["data"], None)

        self.assertEqual(json.loads(read(b"ein langes passwort")), {"rhr": 48})
        with self.assertRaises(InvalidTag):
            read(b"falsch")


if __name__ == "__main__":
    unittest.main()

import copy
import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import plan
import sync

TODAY = dt.date(2026, 12, 29)  # Dienstag
PROFILE = {"sport": "Mountainbike", "goal": "Rennen", "start": "2026-12-01", "seasonStart": "2027-04-01", "seasonEnd": "2027-09-30", "minutes": [60, 90, 0, 60, 0, 240, 120],
           "races": [{"what": "Rennen B", "date": "2027-06-01"}, {"what": "Ferien", "date": "2027-02-01"}, {"what": "ohne Datum", "date": ""}]}
DATA = {"activities": [{"start": f"2026-12-{d:02} 08:00:00", "type": "cycling", "name": "Geheimer Ort", "dur": 3600, "load": 50, "z": [0, 3600, 0, 0, 0]} for d in range(1, 29)],
        "days": [{"d": "2026-12-28", "rhr": 48}], "hrv": [], "sleep": [{"d": "2026-12-28", "total": 27000, "score": 80}], "vo2": []}


def answer(today=TODAY, minutes=60, races=2):
    first = plan.monday(today)
    weeks = [{"start": (first + dt.timedelta(weeks=i)).isoformat(), "focus": "x", "sessions": [
        {"date": (first + dt.timedelta(weeks=i, days=5)).isoformat(), "sport": "Rad", "title": "Lang", "minutes": minutes, "intensity": "Locker", "details": "x"}]} for i in range(plan.WEEKS)]
    return {"summary": "", "assessment": "", "changes": "", "phases": [], "tips": [], "weeks": weeks,
            "forecasts": [{"nr": i, "target": 70 - i, "fitness": 60, "text": "x"} for i in range(1, races + 1)],
            "outlook": [{"start": w, "sports": [{"sport": "Gravel", "minutes": 300}]} for w in plan.outlook_weeks(PROFILE, today)]}


def fresh():
    state = {}
    plan.apply_update(state, {"at": 10, "profile": PROFILE})
    return state


class PlanTest(unittest.TestCase):
    def test_update_is_checked_and_applied_once(self):
        state = fresh()
        self.assertEqual([r["what"] for r in state["profile"]["races"]], ["Ferien", "Rennen B"])
        self.assertFalse(plan.apply_update(state, {"at": 10, "profile": PROFILE | {"goal": "alt"}}))
        self.assertEqual(state["profile"]["goal"], "Rennen")
        for bad in ({"goal": ""}, {"seasonEnd": "2026-01-01"}, {"start": "morgen"}, {"minutes": [0] * 7}):
            with self.assertRaises(plan.PlanError):
                plan.apply_update({}, {"at": 1, "profile": PROFILE | bad})

    def test_replans_on_new_week_profile_or_late_report(self):
        state = fresh()
        self.assertFalse(plan.due({}, TODAY))
        self.assertTrue(plan.due(state, TODAY))
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: answer())
        self.assertFalse(plan.due(state, TODAY))
        self.assertFalse(plan.due(state, dt.date(2027, 1, 3)))
        self.assertTrue(plan.due(state, dt.date(2027, 1, 4)))
        this_week = copy.deepcopy(state)
        plan.apply_update(this_week, {"at": 20, "report": {"week": "2026-12-28", "feeling": 4}})
        self.assertFalse(plan.due(this_week, dt.date(2027, 1, 3)))  # fliesst nachts ein
        plan.apply_update(state, {"at": 20, "report": {"week": "2026-12-21", "feeling": 9}})
        self.assertEqual(state["reports"][0]["feeling"], 5)
        self.assertTrue(plan.due(state, TODAY))
        plan.apply_update(this_week, {"at": 30, "profile": PROFILE})
        self.assertTrue(plan.due(this_week, TODAY))

    def test_invalid_plan_is_retried_with_reason_then_rejected(self):
        asked = []

        def ask(_, content):
            asked.append(content)
            return answer(minutes=999 if len(asked) == 1 else 60)

        state = fresh()
        plan.make(state, DATA, TODAY, "k", ask=ask)
        self.assertEqual(len(asked), 2)
        self.assertIn("Unplausible Dauer", asked[1])
        for wrong in (lambda a: a["weeks"].pop(), lambda a: a["weeks"][0]["sessions"][0].update(minutes=250),
                      lambda a: a["weeks"][0]["sessions"][0].update(date="2026-12-30"), lambda a: a["weeks"][0]["sessions"][0].update(date="2026-12-28")):
            bad = answer()
            wrong(bad)
            state = fresh()
            with self.assertRaises(plan.PlanError):
                plan.make(state, DATA, TODAY, "k", ask=lambda *_, bad=bad: bad)
            self.assertNotIn("plan", state)

    def test_older_profile_still_works(self):
        state = {"profile": PROFILE | {"end": "2026-01-01", "races": "Rennen im Juni", "build": 12, "hold": None}, "profileAt": 1}
        self.assertEqual(json.loads(plan.question(state, DATA, TODAY))["wettkaempfe"], "Rennen im Juni")
        self.assertNotIn("aufbauphase", plan.question(state, DATA, TODAY))
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: answer(races=0))
        self.assertEqual(json.loads(plan.question(fresh(), DATA, TODAY))["wettkaempfe_mit_prognose"][0], {"nr": 1, "was": "Ferien", "von": "2027-02-01", "bis": "2027-02-01"})

    def test_goal_and_forecast_are_separate_and_every_race_needs_one(self):
        state = fresh()
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: answer())
        later = answer()
        later["forecasts"][0]["fitness"] = 45
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: later)
        self.assertEqual(state["targets"]["Ferien|2027-02-01"], 69)
        self.assertEqual(state["plan"]["forecasts"][0], {"key": "Ferien|2027-02-01", "target": 69, "fitness": 45, "text": "x"})
        with self.assertRaises(plan.PlanError):
            plan.make(state, DATA, TODAY, "k", ask=lambda *_: answer(races=1))

    def test_events_can_last_several_days(self):
        rows = [{"what": "Swiss Epic", "date": "2027-08-17", "end": "2027-08-21"}, {"what": "Prüfung", "date": "2027-02-01", "end": "2027-01-01"}, "kaputt"]
        self.assertEqual(plan.clean_events(rows), [{"what": "Prüfung", "date": "2027-02-01"}, {"what": "Swiss Epic", "date": "2027-08-17", "end": "2027-08-21"}])

    def test_outlook_covers_the_season_and_is_trimmed(self):
        weeks = plan.outlook_weeks(PROFILE, TODAY)
        self.assertEqual((weeks[0], weeks[-1]), ("2027-02-08", "2027-09-27"))
        self.assertEqual(plan.outlook_weeks({"races": [{"what": "x", "date": "2027-02-20", "end": "2027-02-23"}]}, TODAY)[-1], "2027-02-22")
        state, big = fresh(), answer()
        big["outlook"][0]["sports"] = [{"sport": "Gravel", "minutes": 1000}, {"sport": "Gym", "minutes": 140}]
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: big)
        self.assertEqual(sum(s["minutes"] for s in state["plan"]["outlook"][0]["sports"]), sum(PROFILE["minutes"]))
        short = answer()
        short["outlook"].pop()
        with self.assertRaises(plan.PlanError):
            plan.make(fresh(), DATA, TODAY, "k", ask=lambda *_: short)

    def test_one_race_carries_the_wished_peak(self):
        state = fresh()
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: answer())
        for f in state["plan"]["forecasts"]:
            del f["target"]
        self.assertFalse(plan.due(state, TODAY))
        state["profile"]["peak"] = 148
        self.assertTrue(plan.due(state, TODAY))
        with self.assertRaises(plan.PlanError):
            plan.make(state, DATA, TODAY, "k", ask=lambda *_: answer())
        good = answer()
        good["forecasts"][-1]["target"] = 148
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: good)
        self.assertFalse(plan.due(state, TODAY))
        self.assertEqual(state["targets"][state["peakRace"]], 148)
        after = dt.date.fromisoformat(state["peakRace"].split("|")[1]) + dt.timedelta(days=1)
        self.assertIsNone(plan.peak_wanted(state, after))

    def test_monday_replans_with_what_was_done(self):
        state, seen = fresh(), []
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: answer())
        planned = [s for w in state["plan"]["weeks"] for s in w["sessions"]]
        following = plan.monday(TODAY) + dt.timedelta(days=7)
        self.assertFalse(plan.due(state, following - dt.timedelta(days=1)))
        self.assertTrue(plan.due(state, following))
        sunday = following - dt.timedelta(days=1)
        data = {"activities": [{"start": f"{sunday} 18:00:00", "dur": 5400, "load": 80}]}
        plan.make(state, data, following, "k", ask=lambda _, content: seen.append(json.loads(content)) or answer(following))
        want = sum(s["minutes"] for s in planned if s["date"] < following.isoformat())
        self.assertEqual(seen[0]["geplant_und_gemacht"], [{"woche_ab": plan.monday(TODAY).isoformat(), "geplant": want, "gemacht": 90}])
        self.assertEqual(state["plan"]["from"], following.isoformat())

    def test_hours_needed_for_a_goal(self):
        acts = [{"start": f"{TODAY - dt.timedelta(days=i)} 08:00:00", "dur": 3600, "load": 50} for i in range(100)]
        state = {"profile": {"races": [{"what": "x", "date": (TODAY + dt.timedelta(days=200)).isoformat()}]}}
        self.assertAlmostEqual(plan.weekly_hours(state, {"activities": acts}, TODAY, 50)[1], 7, delta=.1)
        self.assertGreater(plan.weekly_hours(state, {"activities": acts}, TODAY, 100)[1], 14)

    def test_new_ambition_resets_targets(self):
        state = fresh()
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: answer())
        plan.apply_update(state, {"at": 20, "profile": PROFILE | {"goal": "anders"}})
        self.assertIn("targets", state)
        plan.apply_update(state, {"at": 30, "profile": PROFILE | {"peak": 85, "hours": "7.4", "priority": 9}})
        self.assertNotIn("targets", state)
        self.assertEqual([state["profile"][k] for k in ("peak", "hours", "priority")], [85, 7.5, 5])
        self.assertEqual(json.loads(plan.question(state, DATA, TODAY))["ambition"]["gewuenschte_spitzenfitness"], 85)

    def test_prefs_are_limited_and_do_not_trigger_a_plan(self):
        state, rows = {}, [{"sport": f"S{i}", "times": 999, "days": 365} for i in range(7)] + [{"sport": "", "times": 1}]
        self.assertTrue(plan.apply_update(state, {"at": 9, "prefs": {"sports": rows}}))
        self.assertEqual(state["prefs"]["sports"][0], {"sport": "S0", "times": 400, "days": 365})
        self.assertEqual(len(state["prefs"]["sports"]), 5)
        self.assertFalse(plan.due(state, TODAY))
        self.assertTrue(plan.apply_update(state, {"at": 8, "profile": PROFILE}))  # andere Art, eigene Reihenfolge
        self.assertIn("S0", plan.question(state, DATA, TODAY))
        self.assertIn("400-mal pro Jahr", plan.question(state, DATA, TODAY))
        self.assertTrue(plan.apply_update(state, {"at": 10, "prefs": {"sports": []}}))  # alle entfernt
        self.assertEqual(state["prefs"]["sports"], [])

    def test_daily_limit_and_missing_key(self):
        state = fresh()
        with self.assertRaisesRegex(plan.PlanError, "Claude-Schlüssel"):
            plan.make(state, DATA, TODAY, "")
        state["calls"] = {"d": TODAY.isoformat(), "n": plan.DAILY_LIMIT}
        with self.assertRaisesRegex(plan.PlanError, "Höchstzahl"):
            plan.make(state, DATA, TODAY, "k", ask=lambda *_: self.fail("kein Aufruf erwartet"))

    def test_new_week_keeps_past_sessions(self):
        state = fresh()
        plan.make(state, DATA, TODAY, "k", ask=lambda *_: answer())
        later = dt.date(2027, 1, 4)
        plan.make(state, DATA, later, "k", ask=lambda *_: answer(later))
        self.assertEqual([s["date"] for s in state["past"]], ["2027-01-02"])
        self.assertEqual(state["plan"]["from"], "2027-01-04")
        self.assertEqual(state["since"], TODAY.isoformat())

    def test_question_has_values_but_no_activity_names(self):
        content = plan.question(fresh(), DATA, TODAY)
        self.assertNotIn("Geheimer Ort", content)
        q = json.loads(content)
        self.assertEqual(q["verfuegbare_minuten"]["Samstag"], 240)
        self.assertEqual(q["garmin"]["erholung_letzte_28_tage"], [{"datum": "2026-12-28", "ruhepuls": 48, "schlafwert": 80, "schlaf_stunden": 7.5}])
        self.assertEqual(q["garmin"]["wochen"][-1]["minuten"], {"cycling": 60})

    def test_each_person_has_own_encrypted_state(self):
        env = {"GARMIN_PERSONAL_API_KEY": "k1", "DASHBOARD_PASSWORD": "a" * 16, "PERSON_2_GARMIN_KEY": "k2", "PERSON_2_PASSWORD": "b" * 16, "ANTHROPIC_API_KEY": "x"}
        today = dt.date.today()
        profile = PROFILE | {"start": today.isoformat(), "end": (today + dt.timedelta(days=100)).isoformat(), "minutes": [600] * 7}
        key = sync.derive("b" * 16)
        box = sync.seal({"at": 5, "profile": profile}, key)
        good = answer(today)
        good["weeks"][0]["sessions"] = []
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(sync, "STATE", Path(folder)):
            fetch = lambda _: copy.deepcopy(DATA)
            boxes, _ = sync.build(env | {"UPDATE": f"{box['iv']}.{box['data']}"}, fetch=fetch, previous=lambda _: {}, ask=lambda *_: good)
            one, two = sync.unseal(boxes[1], sync.derive("a" * 16)), sync.unseal(boxes[2], key)
            self.assertNotIn("profile", one["training"])
            self.assertEqual(two["training"]["profile"]["sport"], "Mountainbike")
            self.assertEqual(len(two["training"]["plan"]["weeks"]), plan.WEEKS)
            self.assertEqual([f.name for f in Path(folder).iterdir()], ["2.json"])
            self.assertNotIn("Mountainbike", (Path(folder) / "2.json").read_text())
            # Ein weiterer Lauf ohne Änderung fragt Claude nicht erneut und schreibt nichts.
            before = (Path(folder) / "2.json").read_text()
            boxes, _ = sync.build(env, fetch=fetch, previous=lambda _: {}, ask=lambda *_: self.fail("kein Aufruf erwartet"))
            self.assertEqual((Path(folder) / "2.json").read_text(), before)

            def broken(_):
                raise OSError

            # Garmin fällt aus: Der letzte Stand dient weiter, Berichte kommen trotzdem an.
            report = sync.seal({"at": 6, "report": {"week": today.isoformat(), "feeling": 3}}, key)
            again, problems = sync.build(env | {"UPDATE": f"{report['iv']}.{report['data']}"}, fetch=broken, previous=lambda _: boxes, ask=lambda *_: good)
            self.assertEqual(sorted(problems), [1, 2])
            self.assertEqual(sync.unseal(again[2], key)["training"]["reports"][0]["feeling"], 3)


if __name__ == "__main__":
    unittest.main()

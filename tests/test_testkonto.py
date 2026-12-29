import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import sync


class TestAccount(unittest.TestCase):
    def test_box_holds_only_the_marker(self):
        [box] = sync.test_box({"TEST_PASSWORD": "kurz1 ", "DASHBOARD_REFRESH_TOKEN": "geheim"})
        self.assertEqual(sync.unseal(box, sync.derive("kurz1")), {"test": True})
        self.assertIsNone(sync.unseal(box, sync.derive("falsch")))

    def test_missing_or_shared_password_gives_no_box(self):
        self.assertEqual(sync.test_box({}), [])
        long = "ein-langes-passwort-1"
        self.assertEqual(sync.test_box({"TEST_PASSWORD": long, "GARMIN_PERSONAL_API_KEY": "k", "DASHBOARD_PASSWORD": long}), [])


if __name__ == "__main__":
    unittest.main()

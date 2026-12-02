import copy
import json
import unittest
from pathlib import Path
from teacher_pilot import prepare, run
FIXTURE = json.loads((Path(__file__).parent / "example.synthetic.json").read_text())
class PilotTest(unittest.TestCase):
    def test_end_to_end(self):
        d = run(copy.deepcopy(FIXTURE))
        self.assertEqual(d["plan"]["orderedTaskIds"], ["base"])
        self.assertEqual(d["teacherTasks"][0]["taskId"], "base")
    def test_rejects_unreviewed_and_missing(self):
        d = copy.deepcopy(FIXTURE)
        d["reviewedTasks"][0]["reviewStatus"] = "pending"
        with self.assertRaises(ValueError): prepare(d)
        d = copy.deepcopy(FIXTURE)
        d["reviewedTasks"].pop()
        with self.assertRaises(ValueError): prepare(d)
    def test_synthetic_not_real(self):
        d = copy.deepcopy(FIXTURE)
        d["mode"] = "teacher_reviewed"
        with self.assertRaises(ValueError): prepare(d)
    def test_no_personal_field(self):
        d = copy.deepcopy(FIXTURE)
        d["studentName"] = "example"
        with self.assertRaises(ValueError): prepare(d)
if __name__ == "__main__":
    unittest.main()

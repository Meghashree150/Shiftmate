import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app


class SchedulingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_patch = patch.object(app, 'DB', Path(self.temp.name) / 'test.db')
        self.db_patch.start()
        app.initialize()

    def tearDown(self):
        self.db_patch.stop()
        self.temp.cleanup()

    def test_seed_is_created_once(self):
        app.initialize()
        with app.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM staff').fetchone()[0], 5)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM shifts').fetchone()[0], 13)

    def test_staff_fields_are_required(self):
        with self.assertRaises(ValueError):
            app.validated_staff({'name': '', 'role': 'Lead'})

    def test_overlapping_and_adjacent_shifts(self):
        with app.connect() as db:
            shift = dict(db.execute('SELECT * FROM shifts WHERE staff_id=1 LIMIT 1').fetchone())
            with self.assertRaisesRegex(ValueError, 'overlapping'):
                app.validated_shift(db, shift)
            self.assertEqual(app.validated_shift(db, shift, shift['id'])[0], 1)
            shift['start'] = shift['end']
            shift['end'] = '23:00'
            self.assertEqual(app.validated_shift(db, shift)[2], shift['start'])

    def test_end_must_follow_start(self):
        with app.connect() as db:
            with self.assertRaisesRegex(ValueError, 'End time'):
                app.validated_shift(db, {'staff_id': 1, 'day': '2030-01-01',
                                         'start': '17:00', 'end': '09:00'})

    def test_deleting_staff_removes_shifts(self):
        with app.connect() as db:
            db.execute('DELETE FROM staff WHERE id=1')
            self.assertEqual(db.execute('SELECT COUNT(*) FROM shifts WHERE staff_id=1').fetchone()[0], 0)


if __name__ == '__main__':
    unittest.main()

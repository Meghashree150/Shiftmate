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

    def test_availability_and_leave(self):
        from datetime import date, timedelta
        day = date.today() + timedelta(days=14)
        with app.connect() as db:
            db.execute("INSERT INTO staff(name,role,color,hourly_rate) VALUES ('Example','Lead','mint',20)")
            staff_id = db.execute("SELECT last_insert_rowid()").fetchone()[0]
            app.save_availability(db, {'staff_id': staff_id, 'days': [
                {'weekday': day.weekday(), 'start': '09:00', 'end': '17:00'}]})
            shift = {'staff_id': staff_id, 'day': day.isoformat(), 'start': '08:00', 'end': '12:00'}
            with self.assertRaisesRegex(ValueError, 'availability'):
                app.validated_shift(db, shift)
            shift['start'] = '09:00'
            self.assertEqual(app.validated_shift(db, shift)[0], staff_id)
            app.create_leave(db, {'staff_id': staff_id, 'first_day': day.isoformat(),
                                  'last_day': day.isoformat(), 'reason': 'Example'})
            request_id = db.execute('SELECT id FROM leave_requests WHERE staff_id=?', (staff_id,)).fetchone()[0]
            app.decide_leave(db, request_id, 'approved')
            with self.assertRaisesRegex(ValueError, 'approved leave'):
                app.validated_shift(db, shift)
            self.assertGreaterEqual(db.execute('SELECT COUNT(*) FROM notifications').fetchone()[0], 3)

    def test_leave_cannot_be_approved_over_shift(self):
        with app.connect() as db:
            shift = db.execute('SELECT staff_id,day FROM shifts LIMIT 1').fetchone()
            app.create_leave(db, {'staff_id': shift['staff_id'], 'first_day': shift['day'],
                                  'last_day': shift['day']})
            request_id = db.execute('SELECT id FROM leave_requests LIMIT 1').fetchone()[0]
            with self.assertRaisesRegex(ValueError, 'Scheduled shifts'):
                app.decide_leave(db, request_id, 'approved')
            app.decide_leave(db, request_id, 'declined')

    def test_pending_leave_can_be_edited(self):
        with app.connect() as db:
            app.create_leave(db, {'staff_id': 1, 'first_day': '2030-01-01',
                                  'last_day': '2030-01-02'})
            request_id = db.execute('SELECT id FROM leave_requests LIMIT 1').fetchone()[0]
            app.create_leave(db, {'staff_id': 1, 'first_day': '2030-01-02',
                                  'last_day': '2030-01-03', 'reason': 'Updated'}, request_id)
            row = db.execute('SELECT * FROM leave_requests WHERE id=?', (request_id,)).fetchone()
            self.assertEqual(row['reason'], 'Updated')
            app.decide_leave(db, request_id, 'declined')
            with self.assertRaisesRegex(ValueError, 'pending'):
                app.create_leave(db, {'staff_id': 1, 'first_day': '2030-01-04',
                                      'last_day': '2030-01-05'}, request_id)


if __name__ == '__main__':
    unittest.main()

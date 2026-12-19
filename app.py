"""ShiftMate local scheduling application. Run with Python 3.10 or newer."""
from datetime import date, datetime, timedelta
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import json
import mimetypes
import sqlite3
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent

DB = Path(os.environ.get(
    "SHIFTMATE_DB",
    str(ROOT / "shiftmate.db")
))

STATIC = ROOT / "static"



@contextmanager
def connect():
    db = sqlite3.connect(DB)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys = ON')
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize():
    DB.parent.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.executescript('''
            CREATE TABLE IF NOT EXISTS staff (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL, role TEXT NOT NULL, color TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS shifts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
                day TEXT NOT NULL, start TEXT NOT NULL, "end" TEXT NOT NULL,
                location TEXT NOT NULL DEFAULT 'Main site'
            );
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
            CREATE TABLE IF NOT EXISTS availability (
                staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
                weekday INTEGER NOT NULL, start TEXT NOT NULL, "end" TEXT NOT NULL,
                PRIMARY KEY (staff_id, weekday)
            );
            CREATE TABLE IF NOT EXISTS availability_settings (
                staff_id INTEGER PRIMARY KEY REFERENCES staff(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS leave_requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
                first_day TEXT NOT NULL, last_day TEXT NOT NULL, reason TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending'
            );
            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL,
                created TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0
            );
        ''')
        if 'hourly_rate' not in {r['name'] for r in db.execute('PRAGMA table_info(staff)')}:
            db.execute('ALTER TABLE staff ADD COLUMN hourly_rate REAL')
        if db.execute("SELECT 1 FROM settings WHERE key='seeded'").fetchone():
            return
        people = [('Meghashree', 'Team lead', 'mint'), ('Sam Rivera', 'Barista', 'peach'),
                  ('Jordan Lee', 'Barista', 'lavender'), ('Taylor Brooks', 'Supervisor', 'blue'),
                  ('Casey Patel', 'Barista', 'rose')]
        db.executemany('INSERT INTO staff(name,role,color) VALUES (?,?,?)', people)
        monday = date.today() - timedelta(days=date.today().weekday())
        examples = [(1,0,'08:00','16:00'),(2,0,'09:00','15:00'),(3,1,'08:00','14:00'),
                    (4,1,'10:00','18:00'),(1,2,'08:00','16:00'),(5,2,'12:00','18:00'),
                    (2,3,'09:00','15:00'),(4,3,'10:00','18:00'),(3,4,'08:00','14:00'),
                    (1,4,'10:00','18:00'),(5,5,'09:00','15:00'),(2,5,'12:00','18:00'),
                    (4,6,'09:00','17:00')]
        db.executemany('INSERT INTO shifts(staff_id,day,start,"end") VALUES (?,?,?,?)',
                       [(s,(monday+timedelta(days=d)).isoformat(),a,b) for s,d,a,b in examples])
        db.execute("INSERT INTO settings VALUES ('seeded','1')")


def validated_staff(data):
    name = str(data.get('name', '')).strip()
    role = str(data.get('role', '')).strip()
    color = data.get('color', 'mint')
    if not name or len(name) > 80 or not role or len(role) > 60:
        raise ValueError('Enter a name and role within the character limits.')
    if color not in ('mint', 'peach', 'lavender', 'blue', 'rose'):
        raise ValueError('Choose a valid color.')
    rate = data.get('hourly_rate')
    if rate in (None, ''):
        rate = None
    else:
        try:
            rate = float(rate)
        except (TypeError, ValueError):
            raise ValueError('Enter a valid hourly rate.') from None
        if not 0 <= rate <= 100000:
            raise ValueError('Hourly rate must be between 0 and 100000.')
    return name, role, color, rate


def notify(db, message):
    db.execute('INSERT INTO notifications(message,created) VALUES (?,?)',
               (message, datetime.now().isoformat(timespec='seconds')))


def staff_name(db, staff_id):
    row = db.execute('SELECT name FROM staff WHERE id=?', (staff_id,)).fetchone()
    if not row:
        raise ValueError('Staff member not found.')
    return row['name']


def fits_availability(ranges, day, start, end):
    if not ranges:
        return False
    weekday = date.fromisoformat(day).weekday()
    return any(r['weekday'] == weekday and r['start'] <= start and end <= r['end'] for r in ranges)


def save_availability(db, data):
    staff_id = int(data.get('staff_id', 0))
    name = staff_name(db, staff_id)
    days = data.get('days')
    if not isinstance(days, list) or len(days) > 7:
        raise ValueError('Choose up to seven available days.')
    ranges, seen = [], set()
    for entry in days:
        if not isinstance(entry, dict):
            raise ValueError('Invalid availability.')
        weekday = int(entry.get('weekday', -1))
        try:
            start = datetime.strptime(entry.get('start', ''), '%H:%M').strftime('%H:%M')
            end = datetime.strptime(entry.get('end', ''), '%H:%M').strftime('%H:%M')
        except (TypeError, ValueError):
            raise ValueError('Enter valid availability times.') from None
        if weekday not in range(7) or weekday in seen or start >= end:
            raise ValueError('Choose one valid time range per day.')
        seen.add(weekday)
        ranges.append({'weekday': weekday, 'start': start, 'end': end})
    unrestricted = data.get('unrestricted') is True
    if unrestricted and ranges:
        raise ValueError('Clear selected days before setting unrestricted availability.')
    for shift in db.execute('SELECT day,start,"end" FROM shifts WHERE staff_id=? AND day>=?',
                            (staff_id, date.today().isoformat())):
        if not unrestricted and (not ranges or not fits_availability(ranges, shift['day'], shift['start'], shift['end'])):
            raise ValueError('Availability conflicts with an upcoming shift. Edit the shift first.')
    db.execute('DELETE FROM availability WHERE staff_id=?', (staff_id,))
    db.execute('DELETE FROM availability_settings WHERE staff_id=?', (staff_id,))
    if not unrestricted:
        db.execute('INSERT INTO availability_settings(staff_id) VALUES (?)', (staff_id,))
    db.executemany('INSERT INTO availability(staff_id,weekday,start,"end") VALUES (?,?,?,?)',
                   [(staff_id,r['weekday'],r['start'],r['end']) for r in ranges])
    notify(db, f'{name} updated weekly availability.')


def create_leave(db, data, request_id=0):
    if request_id:
        existing = db.execute('SELECT status FROM leave_requests WHERE id=?', (request_id,)).fetchone()
        if not existing or existing['status'] != 'pending':
            raise ValueError('Only pending requests can be edited.')
    staff_id = int(data.get('staff_id', 0))
    name = staff_name(db, staff_id)
    try:
        first = date.fromisoformat(data.get('first_day', '')).isoformat()
        last = date.fromisoformat(data.get('last_day', '')).isoformat()
    except (TypeError, ValueError):
        raise ValueError('Choose valid leave dates.') from None
    reason = str(data.get('reason', '')).strip()
    if first > last or len(reason) > 200:
        raise ValueError('Check the date range and reason length.')
    if db.execute("SELECT 1 FROM leave_requests WHERE staff_id=? AND status IN ('pending','approved') AND first_day<=? AND last_day>=? AND id<>?",
                  (staff_id,last,first,request_id)).fetchone():
        raise ValueError('A leave request already covers these dates.')
    if request_id:
        db.execute('UPDATE leave_requests SET staff_id=?,first_day=?,last_day=?,reason=? WHERE id=?',
                   (staff_id,first,last,reason,request_id))
    else:
        db.execute('INSERT INTO leave_requests(staff_id,first_day,last_day,reason) VALUES (?,?,?,?)',
                   (staff_id,first,last,reason))
    notify(db, f'{name} {"updated" if request_id else "requested"} leave from {first} to {last}.')


def decide_leave(db, request_id, status):
    if status not in ('approved', 'declined'):
        raise ValueError('Choose approved or declined.')
    row = db.execute('SELECT * FROM leave_requests WHERE id=?', (request_id,)).fetchone()
    if not row or row['status'] != 'pending':
        raise ValueError('Only pending requests can be reviewed.')
    if status == 'approved' and db.execute(
        'SELECT 1 FROM shifts WHERE staff_id=? AND day BETWEEN ? AND ?',
        (row['staff_id'],row['first_day'],row['last_day'])).fetchone():
        raise ValueError('Scheduled shifts overlap this leave. Reassign or remove them first.')
    db.execute('UPDATE leave_requests SET status=? WHERE id=?', (status,request_id))
    notify(db, f"{staff_name(db, row['staff_id'])}’s leave request was {status}.")


def validated_shift(db, data, shift_id=0):
    try:
        staff_id = int(data.get('staff_id', 0))
        day = date.fromisoformat(data.get('day', '')).isoformat()
        start = datetime.strptime(data.get('start', ''), '%H:%M').strftime('%H:%M')
        end = datetime.strptime(data.get('end', ''), '%H:%M').strftime('%H:%M')
    except (TypeError, ValueError):
        raise ValueError('Choose a staff member, date and valid times.') from None
    if not db.execute('SELECT 1 FROM staff WHERE id=?', (staff_id,)).fetchone():
        raise ValueError('Staff member not found.')
    if start >= end:
        raise ValueError('End time must be after start time on the same day.')
    if db.execute('SELECT 1 FROM availability_settings WHERE staff_id=?', (staff_id,)).fetchone():
        ranges = db.execute('SELECT weekday,start,"end" FROM availability WHERE staff_id=?', (staff_id,)).fetchall()
        if not fits_availability(ranges, day, start, end):
            raise ValueError('This shift is outside the staff member’s weekly availability.')
    if db.execute("SELECT 1 FROM leave_requests WHERE staff_id=? AND status='approved' AND first_day<=? AND last_day>=?",
                  (staff_id, day, day)).fetchone():
        raise ValueError('This staff member has approved leave on that date.')
    location = str(data.get('location', 'Main site')).strip() or 'Main site'
    if len(location) > 80:
        raise ValueError('Location must be 80 characters or fewer.')
    if db.execute('SELECT 1 FROM shifts WHERE staff_id=? AND day=? AND start<? AND "end">? AND id<>?',
                  (staff_id, day, end, start, shift_id)).fetchone():
        raise ValueError('This staff member already has an overlapping shift.')
    return staff_id, day, start, end, location


class Handler(BaseHTTPRequestHandler):
    def respond(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/api/state':
            with connect() as db:
                return self.respond(200, {'version': 2, 'staff': [dict(r) for r in db.execute('SELECT * FROM staff ORDER BY name')],
                    'shifts': [dict(r) for r in db.execute('SELECT * FROM shifts ORDER BY day,start')],
                    'availability': [dict(r) for r in db.execute('SELECT * FROM availability')],
                    'configured': [r['staff_id'] for r in db.execute('SELECT * FROM availability_settings')],
                    'leaves': [dict(r) for r in db.execute('SELECT * FROM leave_requests ORDER BY first_day DESC')],
                    'notifications': [dict(r) for r in db.execute('SELECT * FROM notifications ORDER BY id DESC LIMIT 100')]})
        files = {'/': 'index.html', '/app.js': 'app.js', '/features.js': 'features.js', '/style.css': 'style.css'}
        if path not in files:
            return self.respond(404, {'error': 'Page not found.'})
        file = STATIC / files[path]
        body = file.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', (mimetypes.guess_type(file.name)[0] or 'text/plain') + '; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def change(self):
        parts = urlparse(self.path).path.strip('/').split('/')
        if len(parts) >= 2 and parts[0] == 'api' and parts[1] in ('availability', 'leave', 'notifications'):
            return self.extended_change(parts)
        if len(parts) not in (2, 3) or parts[0] != 'api' or parts[1] not in ('staff', 'shifts'):
            return self.respond(404, {'error': 'Endpoint not found.'})
        kind = parts[1]
        try:
            item_id = int(parts[2]) if len(parts) == 3 else 0
            if (self.command == 'POST' and item_id) or (self.command != 'POST' and not item_id):
                return self.respond(405, {'error': 'Method not allowed.'})
            data = {}
            if self.command != 'DELETE':
                size = int(self.headers.get('Content-Length', '0'))
                if not 0 < size <= 16384:
                    raise ValueError('Invalid request size.')
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    raise ValueError('Invalid request.')
            with connect() as db:
                if item_id and not db.execute(f'SELECT 1 FROM {kind} WHERE id=?', (item_id,)).fetchone():
                    return self.respond(404, {'error': 'Item not found.'})
                if self.command == 'DELETE':
                    if kind == 'shifts':
                        notify(db, 'A shift was deleted.')
                    db.execute(f'DELETE FROM {kind} WHERE id=?', (item_id,))
                elif kind == 'staff':
                    values = validated_staff(data)
                    if item_id:
                        db.execute('UPDATE staff SET name=?,role=?,color=?,hourly_rate=? WHERE id=?', (*values,item_id))
                    else:
                        db.execute('INSERT INTO staff(name,role,color,hourly_rate) VALUES (?,?,?,?)', values)
                else:
                    values = validated_shift(db, data, item_id)
                    if item_id:
                        db.execute('UPDATE shifts SET staff_id=?,day=?,start=?,"end"=?,location=? WHERE id=?', (*values,item_id))
                    else:
                        db.execute('INSERT INTO shifts(staff_id,day,start,"end",location) VALUES (?,?,?,?,?)', values)
                    notify(db, f"Shift {'updated' if item_id else 'added'} for {staff_name(db, values[0])} on {values[1]}.")
            self.respond(200, {'ok': True})
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            self.respond(400, {'error': str(exc)})

    def extended_change(self, parts):
        if self.command != 'POST':
            return self.respond(405, {'error': 'Method not allowed.'})
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 16384:
                raise ValueError('Invalid request size.')
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError('Invalid request.')
            with connect() as db:
                if parts == ['api', 'availability']:
                    save_availability(db, data)
                elif parts == ['api', 'leave']:
                    create_leave(db, data)
                elif len(parts) == 4 and parts[1] == 'leave' and parts[3] == 'edit':
                    create_leave(db, data, int(parts[2]))
                elif len(parts) == 3 and parts[1] == 'leave':
                    decide_leave(db, int(parts[2]), data.get('status'))
                elif parts == ['api', 'notifications', 'read']:
                    db.execute('UPDATE notifications SET is_read=1')
                else:
                    return self.respond(404, {'error': 'Endpoint not found.'})
            self.respond(200, {'ok': True})
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            self.respond(400, {'error': str(exc)})

    do_POST = change
    do_PUT = change
    do_DELETE = change


if __name__ == '__main__':
    initialize()

    server = ThreadingHTTPServer(
        (
            "0.0.0.0" if "PORT" in os.environ else "127.0.0.1",
            int(os.environ.get("PORT", "8000"))
        ),
        Handler
    )

    print("ShiftMate is running")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShiftMate stopped.")
    finally:
        server.server_close()

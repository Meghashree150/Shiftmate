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
        ''')
        if db.execute("SELECT 1 FROM settings WHERE key='seeded'").fetchone():
            return
        people = [('Alex Morgan', 'Team lead', 'mint'), ('Sam Rivera', 'Barista', 'peach'),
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
    return name, role, color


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
                return self.respond(200, {'staff': [dict(r) for r in db.execute('SELECT * FROM staff ORDER BY name')],
                                          'shifts': [dict(r) for r in db.execute('SELECT * FROM shifts ORDER BY day,start')]})
        files = {'/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css'}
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
                    db.execute(f'DELETE FROM {kind} WHERE id=?', (item_id,))
                elif kind == 'staff':
                    values = validated_staff(data)
                    if item_id:
                        db.execute('UPDATE staff SET name=?,role=?,color=? WHERE id=?', (*values,item_id))
                    else:
                        db.execute('INSERT INTO staff(name,role,color) VALUES (?,?,?)', values)
                else:
                    values = validated_shift(db, data, item_id)
                    if item_id:
                        db.execute('UPDATE shifts SET staff_id=?,day=?,start=?,"end"=?,location=? WHERE id=?', (*values,item_id))
                    else:
                        db.execute('INSERT INTO shifts(staff_id,day,start,"end",location) VALUES (?,?,?,?,?)', values)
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

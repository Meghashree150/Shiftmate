# ShiftMate

ShiftMate is a local staff scheduling web application built with Python, SQLite, HTML, CSS, and JavaScript. It includes a weekly calendar, team management, shift editing, and weekly totals.

## Run on Windows

Install Python 3.10 or newer, then open PowerShell in this folder and run

    py -3 app.py

Open http://127.0.0.1:8000 in your browser. Press Ctrl+C in the terminal to stop the app. If your Python installation uses the `python` command, run `python app.py` instead.

No additional Python packages are required.

## Using ShiftMate

- **Overview** shows weekly totals and the current week's shifts.
- **Schedule** lets you move between weeks, add shifts, and edit existing shifts.
- **Team** lets you add and edit staff members and their roles.
- Select a shift card to edit or delete it. Select **+ Add** under a day to schedule that date.
- Shift times must fall within the same day. A staff member cannot have overlapping shifts.
- Deleting a team member also deletes their scheduled shifts.

The first launch creates sample staff and shifts for the current week. Data is saved in `shiftmate.db` beside the app and remains after restarting. To start fresh, stop the app and remove that database file. This permanently removes its data.

## Project files

- `app.py` contains the Python server, database setup, and scheduling rules.
- `static/index.html` contains the page structure.
- `static/style.css` contains the responsive layout and styling.
- `static/app.js` contains the calendar and interactive forms.
- `test_app.py` contains tests for the scheduling rules.

## Run the tests

    py -3 -m unittest -v

The tests use a temporary database. ShiftMate is intended for local, single-user demonstrations. It does not include user accounts or shared online hosting.

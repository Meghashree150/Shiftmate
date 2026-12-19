# ShiftMate

ShiftMate is a staff scheduling demonstration built with Python, SQLite, HTML, CSS and JavaScript.

## Run locally

Install Python 3.10 or newer. Open this folder in VS Code and run

    py -3 app.py

Open http://127.0.0.1:8000. Stop the server with Ctrl+C.
No additional Python packages are required for this server.

Run tests with

    py -3 -m unittest -v

Tests use a temporary database. The app creates or upgrades its database on startup. Existing staff and shifts are retained.

## Features

- **Welcome screen** asks for a username and role to personalize the browser session. It does not create an account or verify identity.

- **Overview and Schedule** show weekly shifts and allow editing.
- **Team** lets you enter a name, role and optional hourly rate.
- **Monthly calendar** shows shifts by month. Select a shift to edit it or + Add to create one.
- **Availability** stores one recurring time range per weekday for each person. Select No restrictions for unrestricted scheduling. Changes must fit upcoming shifts.
- **Leave requests** supports pending, approved and declined requests. Approval requires that no shifts overlap the requested dates. Approved leave prevents new shifts on those dates.
- **Reports** totals scheduled hours and estimated wages by month. Enter hourly rates in Team. Estimates use the currency you enter and exclude taxes and overtime.
- **Notifications** shows recent shift, availability and leave activity plus shifts starting in the next 24 hours. Activity read status is shared in this local workspace.

## Example with Meghashree

1. Open Team and add or edit Meghashree as a Team lead. Set an illustrative hourly rate such as 20.
2. Open Availability, select Meghashree and choose working days and times.
3. Add a shift within those hours using Schedule or Monthly calendar.
4. Request leave under Leave requests. If a shift overlaps, reassign or remove it before approving.
5. Open Reports to see the monthly hours and wage estimate. Open Notifications to see the activity.

New databases include Meghashree as a sample team member. Existing databases retain their names and data. The example role and rate are illustrative.

## Hosting

For a hosted demonstration, set the start command to `python app.py`. The server uses the host's PORT variable when provided. Set SHIFTMATE_DB to a file on an attached persistent disk if one is available. Without persistent storage, hosted data may be lost on restart or redeploy.

This is a single-workspace demonstration without user accounts. Use fictional data when hosting publicly. A production deployment needs a production application server and user access controls.

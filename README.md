# Volunteer Check-In

Local volunteer check-in software. Import a volunteer roster from a CSV or Excel file, then check volunteers in and out from a browser.

Everything runs on one Windows machine. The installer sets up a background Windows service (the server and its SQLite database) and a desktop shortcut that opens the app in the default browser.

## Layout

| Path | What |
| --- | --- |
| `server/` | Rust backend (axum + SQLite via sqlx). Serves the JSON API under `/api` and the built frontend. |
| `server/migrations/` | Database schema, applied automatically at startup. |
| `web/` | React + TypeScript frontend (Vite, Tailwind CSS, shadcn/ui). Add components with `npx shadcn@latest add <name>` in `web/`. |
| `installer/setup.iss` | Inno Setup script for the Windows installer. |
| `scripts/build.ps1` | Builds everything and produces the installer in `dist/`. |

## Prerequisites

- [Rust](https://rustup.rs) (stable)
- [Node.js](https://nodejs.org) 22+
- [Inno Setup 6](https://jrsoftware.org/isdl.php), only needed to build the installer

## Development

Run the server and the Vite dev server in two terminals:

```powershell
cd server; cargo run          # API on http://127.0.0.1:8420, database in server\data\
cd web; npm install; npm run dev   # UI on http://localhost:5173, proxies /api to the server
```

Run the tests with `cargo test` in `server/`, and the type check and lint with `npm run build` and `npm run lint` in `web/`.

## Building the installer

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build.ps1
```

This builds the frontend and then the server in release mode. The frontend is embedded in the server, so the result is a single `volunteer-check-in.exe`. The script then compiles `dist\VolunteerCheckIn-Setup-<version>.exe`, taking the version from `server/Cargo.toml`.

The installer:

- installs `volunteer-check-in.exe` to `C:\Program Files\Volunteer Check-In`
- registers it as the `VolunteerCheckIn` Windows service, which starts automatically and restarts if it crashes
- adds desktop and Start menu shortcuts that open `http://localhost:8420/`

Uninstalling removes the service and shortcuts but **keeps the data** in `%ProgramData%\VolunteerCheckIn`, so a reinstall picks up where it left off.

## Configuration

The server reads these environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VCI_PORT` | `8420` | HTTP port. If you change it, also change `AppPort` in `installer/setup.iss`. |
| `VCI_BIND` | `127.0.0.1` | Bind address. Use `0.0.0.0` to let other devices on the network (for example tablets at a check-in table) reach the app. |
| `VCI_DATA_DIR` | `%ProgramData%\VolunteerCheckIn` (release), `.\data` (debug) | Location of the SQLite database and `server.log`. |

## Accounts

On first start, when no users exist, the server creates two accounts:

| Username | Password | Role |
| --- | --- | --- |
| `volunteer` | `volunteer` | Check-in screen, for volunteers running the check-in table |
| `admin` | `Admin123!` | Settings: importing the event roster |

Usernames are not case-sensitive and passwords are. Passwords are stored as Argon2id hashes. Signing in sets an HttpOnly session cookie that lasts 7 days.

## Roster import

Upload a `.csv`, `.xlsx`, `.xls`, `.xlsm` or `.ods` file. Only the first sheet of a workbook is read. The first non-empty row must be a header row. Column names ignore case, spaces and punctuation:

| Field | Accepted headers |
| --- | --- |
| First name | First Name, First, Given Name, Preferred Name |
| Last name | Last Name, Last, Surname, Family Name |
| Full name, used instead of first + last | Name, Full Name, Volunteer Name. Accepts `Last, First` or `First Last`. |
| Email | Email, Email Address, E-mail |
| Phone | Phone, Phone Number, Mobile, Cell |
| Role | Role, Position, Team, Assignment |
| Notes | Notes, Comments |

Other columns are ignored. Re-importing updates existing volunteers instead of duplicating them. A row matches an existing volunteer by email, or by exact name when the row has no email. Rows without a name are skipped and listed in the import summary. An import either fully succeeds or makes no changes.

## API

| Method | Path | |
| --- | --- | --- |
| GET | `/api/health` | Status and version (no sign-in needed) |
| POST | `/api/auth/login` | `{"username", "password"}`. Sets the session cookie. |
| POST | `/api/auth/logout` | Ends the session |
| GET | `/api/auth/me` | Signed-in user (401 if signed out) |
| GET | `/api/volunteers?q=` | List volunteers, optionally searched by name, email or phone. Any signed-in user. |
| POST | `/api/volunteers/{id}/check-in` | Check in (409 if already in). Any signed-in user. |
| POST | `/api/volunteers/{id}/check-out` | Check out (409 if not in). Any signed-in user. |
| POST | `/api/import` | Multipart upload, with the file in a field named `file`. Admin only. |

## License

Proprietary, all rights reserved. See [LICENSE](LICENSE).

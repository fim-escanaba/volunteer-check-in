# MIESC Volunteer Check-In

Local volunteer check-in software. Import a volunteer roster from a CSV or Excel file, then check volunteers in and out from a browser.

Everything runs on one Windows machine. The installer sets up a background Windows service (the server and its SQLite database) and a desktop shortcut that opens the app in the default browser.

## Layout

| Path | What |
| --- | --- |
| `server/` | Rust backend (axum + SQLite via sqlx). Serves the JSON API under `/api` and the built frontend. |
| `server/migrations/` | Database schema, applied automatically at startup. Never edit a migration that has been released; add a new one. |
| `web/` | React + TypeScript frontend (Vite, Tailwind CSS, shadcn/ui). Add components with `npx shadcn@latest add <name>` in `web/`. |
| `installer/setup.iss` | Inno Setup script for the Windows installer. |
| `scripts/build.ps1` | Builds everything and produces the installer in `dist/`. |
| `scripts/make-icons.py` | Draws the app icon and writes the favicons and `server/app.ico` (the .exe, installer and shortcut icon). Rerun after changing the design. |
| `.github/workflows/release.yml` | Builds the installer and publishes a GitHub release when a `v*` tag is pushed. |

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

This builds the frontend and then the server in release mode. The frontend is embedded in the server, so the result is a single `miesc-volunteer-check-in.exe`. The script then compiles `dist\MIESCVolunteerCheckIn-Setup-<version>.exe`, taking the version from `server/Cargo.toml`.

The installer:

- installs `miesc-volunteer-check-in.exe` to `C:\Program Files\FIM District Escanaba Event\MIESC Volunteer Check-In`
- registers it as the `MIESCVolunteerCheckIn` Windows service, which starts automatically and restarts if it crashes
- adds desktop and Start menu shortcuts that open `http://localhost:8420/`
- asks for **network access** in a dropdown:
  - **This computer only** (default): the server listens on `127.0.0.1`.
  - **This computer and other computers on the local network**: the installer sets `VCI_BIND=0.0.0.0` in the service's environment (`HKLM\SYSTEM\CurrentControlSet\Services\MIESCVolunteerCheckIn\Environment`). It also adds an inbound Windows Firewall rule named "MIESC Volunteer Check-In", which allows TCP 8420 to the app from the local subnet only, on every network profile. Other computers open `http://<computer name>:8420/`, or the computer's IP address. Change the default passwords first.

  The choice is remembered on upgrade. Run setup again to change it. Switching back to this computer only removes the firewall rule. For an unattended install, pass `/NETWORK=lan` or `/NETWORK=local`, for example `MIESCVolunteerCheckIn-Setup-0.1.0.exe /SILENT /NETWORK=lan`.

The database and `server.log` are kept in a `data` folder inside the install folder. The installer limits that folder to SYSTEM (the service) and Administrators, because it holds volunteers' personal details. If an install of 0.1.0 left data in `%ProgramData%\MIESCVolunteerCheckIn`, the installer moves it there.

Uninstalling removes the service, shortcuts and firewall rule but **keeps the data** folder, so a reinstall picks up where it left off. To remove everything, delete `C:\Program Files\FIM District Escanaba Event\MIESC Volunteer Check-In` after uninstalling.

## Releasing

Releases are built by GitHub Actions ([.github/workflows/release.yml](.github/workflows/release.yml)) on a Windows runner, using the same `scripts\build.ps1`:

1. Bump `version` in `server/Cargo.toml`, and run `cargo check` in `server/` so `Cargo.lock` picks it up. Commit.
2. Tag the commit with the same version and push both:

   ```powershell
   git tag -a v0.2.0 -m "v0.2.0"
   git push origin main v0.2.0
   ```

The workflow runs the tests, builds the installer and creates the `v0.2.0` release with `MIESCVolunteerCheckIn-Setup-0.2.0.exe` attached. The release notes list the commits since the last release, and you can edit them on GitHub afterwards. If the tag doesn't match the version in `Cargo.toml`, the workflow fails before building, and no release is created.

To test a build without releasing, run the **Release** workflow by hand from the Actions tab. The installer is attached to the run as an artifact.

## Configuration

The server reads these environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VCI_PORT` | `8420` | HTTP port. If you change it, also change `AppPort` in `installer/setup.iss`. |
| `VCI_BIND` | `127.0.0.1` | Bind address. Use `0.0.0.0` to let other devices on the network (for example tablets at a check-in table) reach the app. |
| `VCI_DATA_DIR` | `data` next to the program (release), `.\data` (debug) | Location of the SQLite database and `server.log`. |

## Accounts

On first start, when no users exist, the server creates two accounts:

| Username | Password | Role |
| --- | --- | --- |
| `volunteer` | `volunteer` | Check-in screen, for volunteers running the check-in table |
| `admin` | `Admin123!` | Everything volunteers see, plus Users and Settings: managing accounts, importing the event roster, role abbreviations and radio allocation |

Admins manage accounts on the **Users** page: add volunteer or admin accounts, change any account's password, and delete accounts. Passwords must be at least 8 characters. Changing a password signs that user out on every other device. An admin can't delete the account they're signed in with, so there is always at least one admin. Accounts still on a default password are flagged there; change both before the event.

Usernames are not case-sensitive and passwords are. Passwords are stored as Argon2id hashes. Signing in sets an HttpOnly session cookie that lasts 7 days.

## Volunteer List

An admin uploads the volunteer list on the **Settings > Volunteer List** page. It can be the FIRST "Attendance & Event Planning" export as `.xlsx` or `.csv` (`.xls`, `.xlsm` and `.ods` also work). Every upload is kept in the upload history with its time and uploader, and the newest upload is the **active** list. The **Check-In** page shows only volunteers on the active list.

- **Header row:** the importer finds it automatically, so the report preamble and PII warning above it are skipped. It's the first row with a last-name column plus a first-name column, or a single "Name" column. Only the first sheet of a workbook is read.
- **Columns read:** Preferred First Name (falls back to Legal First Name), Last Name, Personal Pronouns, Role or Roles Assigned, Shirt Size, Day, Email, Phone, Notes and Years of Service. Matching ignores case, spaces and punctuation, and common aliases work. Every other column is ignored and never stored. That includes dietary restrictions, accommodations, youth protection status, and so on.
- **Repeated rows:** the export has one row per volunteer per scheduled day. Rows for the same person are merged into one volunteer with all of their days, and all of their roles if they differ by day. Rows count as the same person when they share an email, or share a name when there's no email.
- **Years of Service:** shown on the Check-In page when the export has the column. The older export format has it, and the "Roles Assigned" export doesn't. An upload without it keeps the numbers from an earlier upload.
- **Notes:** notes are edited on the Check-In page and belong to the volunteer. A later upload of the same people keeps them. Volunteers are matched across uploads the same way rows are merged.
- **Problems:** rows with no name are skipped, and unrecognized days are reported, but the person is still imported. Both are listed after the upload. An upload either fully succeeds or leaves the active list unchanged.

## Day check-ins

The Scheduled Days column on the Check-In page has a **W / TH / F / S** box for each event day. Days the volunteer isn't scheduled are greyed out. Scheduled days are red until someone at the check-in table clicks them, and then they turn green for that day. Clicking a green day undoes the check-in. Each check-in records who made it and when.

## Hat reminders

When a list is uploaded, volunteers whose role is Control System Advisor, Robot Inspector or FIRST Technical Advisor Assistant get "Ask if they need a CSA hat." (or RI / FTAA) added to the top of their notes. Someone with two hat roles gets one line, such as "Ask if they need a CSA or RI hat." It's added once per volunteer, so deleting it after asking keeps it gone on later uploads. The roles are listed in [server/src/hats.rs](server/src/hats.rs).

## Radios

The Radio column on the Check-In page shows a green **YES** for volunteers whose role gets a radio, and a red **NO** for everyone else. Hovering over YES shows the channel. By default these roles get a radio: the ones on the MIESC Radio Allocation & Channel Assignment sheet, plus Event Manager, Pit Administration and Queuer.

| Channel | Roles |
| --- | --- |
| 1 | Event Coordinator, Event Manager, Volunteer Coordinator, Event Assistant/Co-Coordinator, Pit Administration Supervisor, Pit Administration, Judge Advisor Assistant, A/V Attendant, First Aid/EMT |
| 2 | Pit Queuing, Queuer, Lead Queuer |
| 3 | FTA, FTAA, Scorekeeper, CSA, Lead Robot Inspector |

The roles and the other names they may have in the export are listed in [server/src/radio.rs](server/src/radio.rs). Matching is exact, like COI roles, so "Robot Inspector" doesn't get a radio just because "Lead Robot Inspector" does.

An admin changes this on **Settings > Radio Allocation**, which lists every role on the active list and every role that gets a radio by default, with a Yes/No switch and the channel for each. Changes are stored in the database on top of the defaults, and any role can be reset to its default.

## Name badges

The **Name Badge Generator** page (volunteer and admin accounts) makes badges on Avery 5163 labels (4" x 2", 10 per sheet): the volunteer's first name and last initial in capitals (CODY W.), role and pronouns, then "<current year> FIM Escanaba District Event *Presented By*" and the title sponsor's logo. The **Title sponsor logo** card picks the logo: the built-in Michigan Tech one ([web/src/assets/mtu-logo.png](web/src/assets/mtu-logo.png)) or an uploaded one. Only the admin account can upload or delete logos; anyone can choose which one is used. Uploads (PNG, JPEG, SVG or WebP) are converted to a print-sized PNG in the browser and stored in the database; the choice is shared by every computer. The event line is set in `eventLine` in badgePdf.ts. Long role names are shortened on badges (Safety Manager becomes Safety Mgr.). An admin edits these on **Settings > Role Abbreviations**, which lists every role on the active list and every role with a built-in abbreviation ([server/src/abbreviations.rs](server/src/abbreviations.rs)); a role written "A / B" applies to volunteers holding both. Pick volunteers, add **Custom badges** for anyone not on the list (the role can be picked from the list's roles or typed in, and is abbreviated the same way), and pick the label to start on (to finish a partly used sheet); the badges open as a PDF in a new tab to print. The PDF is made in the browser ([web/src/lib/badgePdf.ts](web/src/lib/badgePdf.ts)), with the label positions measured from Avery's template ([web/src/lib/avery5163.ts](web/src/lib/avery5163.ts)).

Print at **Actual size**, not Fit to page. **Print alignment test** prints the label outlines on plain paper to hold against a label sheet; if a printer is off, the move right/down settings shift everything and are remembered on that computer.

After making badges, **Mark as printed** records them (shared by every computer); **Hide printed** takes them off the list. A badge's printed mark is cleared when a newly uploaded list changes the name, pronouns or role on it, so it shows up to print again; the × on a printed mark clears it by hand.

## Notes page

The **Notes** tab is available to both accounts. It's a shared log for the event: write in the blank area and add the note, and each note is stamped automatically with the date, time and account that wrote it. An optional **Name** field above the writing area records who wrote the note, since several people share each account; the browser remembers the last name entered. Notes are listed newest first and can be deleted.

## Conflict of interest (COI) forms

Volunteers whose role needs a COI form get a button in the **Conflict of Interest** column, the last column of the Check-In table. It reads a red **Needed** until someone marks the form received, and then it turns into a green **Received**. Volunteers without a COI role have nothing in the column. The status belongs to the volunteer and is kept across list uploads. The roles are listed in [server/src/coi.rs](server/src/coi.rs). A volunteer holding several roles needs a COI if any one of them is on the list. Matching ignores case and spacing but is otherwise exact, so "Queuer" doesn't count as "Lead Queuer".

## API

| Method | Path | |
| --- | --- | --- |
| GET | `/api/health` | Status and version (no sign-in needed) |
| POST | `/api/auth/login` | `{"username", "password"}`. Sets the session cookie. |
| POST | `/api/auth/logout` | Ends the session |
| GET | `/api/auth/me` | Signed-in user (401 if signed out) |
| GET | `/api/volunteers` | The active list and its volunteers. Any signed-in user. |
| PUT | `/api/volunteers/{id}/notes` | `{"notes"}`. Any signed-in user. |
| PUT | `/api/volunteers/{id}/coi` | `{"confirmed": true/false}`. Marks the COI form received or needed. Only for COI roles. Any signed-in user. |
| PUT | `/api/volunteers/{id}/days/{day}/check-in` | `{"checked_in": true/false}`. Checks the volunteer in for one scheduled day (`wed`, `thu`, ...) or undoes it. Any signed-in user. |
| GET | `/api/notes` | Notes page entries, newest first. Any signed-in user. |
| POST | `/api/notes` | `{"body", "author_name"}` (name optional, up to 100 characters). Adds a note stamped with the current time and user. Any signed-in user. |
| DELETE | `/api/notes/{id}` | Deletes a note. Any signed-in user. |
| GET | `/api/users` | All accounts, with `default_password` set on any still using its default password. Admin only. |
| POST | `/api/users` | `{"username", "password", "role"}`. Adds an account (409 if the username is taken). Admin only. |
| PUT | `/api/users/{id}/password` | `{"password"}`. Sets the password and ends that user's other sessions. Admin only. |
| DELETE | `/api/users/{id}` | Deletes an account (not your own). Admin only. |
| GET | `/api/volunteer-lists` | Upload history, newest first. Admin only. |
| POST | `/api/volunteer-lists` | Multipart upload, with the file in a field named `file`. The upload becomes the active list. Admin only. |

## License

Proprietary, all rights reserved. See [LICENSE](LICENSE).

# Development

## Layout

| Path | What |
| --- | --- |
| `server/` | Rust backend (axum and SQLite via sqlx). Serves the JSON API under `/api` and the built frontend. |
| `server/src/` | Grouped by feature, one folder each: `app/` (config, database, errors, HTTP server, Windows service, embedded frontend), `accounts/` (sign-in and users), `volunteers/` (list import, check-in, COI and hat reminders), `roles/` (badge abbreviations and radios), `badges/` (sponsor logos) and `notes/`. `api.rs` puts each feature's routes under `/api`. New code goes in the folder for its feature. |
| `server/migrations/` | Database schema, applied automatically at startup. Never edit a released migration; add a new one. |
| `web/` | React and TypeScript frontend (Vite, Tailwind CSS, shadcn/ui). Add shadcn components with `npx shadcn@latest add <name>` in `web/`. |
| `installer/setup.iss` | Inno Setup script for the Windows installer. |
| `scripts/build.ps1` | Builds everything and produces the installer in `dist/`. |
| `scripts/make-icons.py` | Draws the app icon and writes the favicons and `server/app.ico`. |
| `docs/` | These docs, and the [Volunteer Guide](volunteer-guide/). |
| `.github/workflows/release.yml` | Builds the installer and publishes a GitHub release when a `v*` tag is pushed. See [Releasing](releasing.md). |

## Prerequisites

- [Rust](https://rustup.rs) (stable)
- [Node.js](https://nodejs.org) 22 or later
- [Inno Setup 6](https://jrsoftware.org/isdl.php), only to build the installer

## Running it locally

Run the server and the Vite dev server in two terminals:

```powershell
cd server; cargo run                 # API on http://127.0.0.1:8420, database in server\data\
cd web; npm install; npm run dev     # app on http://localhost:5173, sends /api to the server
```

Sign in with the [built-in accounts](accounts.md#built-in-accounts). In development the server reads the frontend from `web/dist` rather than embedding it, so use the Vite dev server on port 5173.

## Tests and checks

- `cargo test` in `server/` runs the server tests.
- `npm run build` in `web/` type-checks and builds the frontend.
- `npm run lint` in `web/` runs oxlint.

## Building the installer

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build.ps1
```

This builds the frontend, runs the server tests, and builds the server in release mode with the frontend embedded, so the app is a single `miesc-volunteer-check-in.exe`. It then builds `dist\MIESCVolunteerCheckIn-Setup-<version>.exe`, with the version from `server/Cargo.toml`. Add `-SkipInstaller` to stop after the server.

## The app icon

The icon (a clipboard with a check mark) is drawn by `scripts/make-icons.py`, which writes `web/public/favicon.svg`, `favicon.ico`, `apple-touch-icon.png` and `server/app.ico`. The server's build script embeds `app.ico` in the .exe, and the installer uses it for setup and the shortcuts. After changing the design, run `python scripts/make-icons.py` (needs Pillow) and commit the files it writes.

## The Volunteer Guide

[docs/volunteer-guide/](volunteer-guide/) holds the guide's source, `index.html`, with its screenshots, and the PDF made from it. To update the PDF after editing the page, print it from Chrome or Edge to PDF with **Margins: Default**, **Headers and footers** off and **Background graphics** on, or run this from the repository folder (Chrome needs full paths):

```powershell
$guide = "$PWD\docs\volunteer-guide"
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless --no-pdf-header-footer `
  "--print-to-pdf=$guide\Volunteer-Guide.pdf" "$guide\index.html"
```

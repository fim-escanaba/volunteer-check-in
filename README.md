# MIESC Volunteer Check-In

Volunteer check-in for the FIM Escanaba District Event. Import the volunteer list, check volunteers in at the event, and print their name badges, all from a browser.

Everything runs on one Windows computer. The installer sets up a background service and a desktop shortcut that opens the app.

- **Install it:** download the installer from [Releases](../../releases) and see [Installing](docs/installing.md).
- **Use it:** the [Volunteer Guide (PDF)](docs/volunteer-guide/Volunteer-Guide.pdf) covers the volunteer side in a few pages. The [docs](docs/README.md) cover everything.
- **Work on it:** see [Development](docs/development.md):

  ```powershell
  cd server; cargo run                 # API on http://127.0.0.1:8420
  cd web; npm install; npm run dev     # app on http://localhost:5173
  ```

## License

Proprietary, all rights reserved. See [LICENSE](LICENSE).

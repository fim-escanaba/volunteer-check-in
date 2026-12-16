# Installing

Download `MIESCVolunteerCheckIn-Setup-<version>.exe` from the repository's Releases page and run it as an administrator. To upgrade, run a newer installer over the old one: all data is kept.

## What the installer does

- Installs the app to `C:\Program Files\FIM District Escanaba Event\MIESC Volunteer Check-In`.
- Registers it as the `MIESCVolunteerCheckIn` Windows service, which starts with Windows and restarts itself if it crashes.
- Adds desktop and Start menu shortcuts that open `http://localhost:8420/` in the default browser.
- Asks which computers can open the app. See below.

After installing, sign in and change the default passwords. See [Accounts](accounts.md).

## Network access

The installer asks which computers can open the app:

- **This computer only** (the default): only this computer's browser can open it.
- **This computer and other computers on the local network**: other computers and tablets on the same network can open `http://<computer name>:8420/`, or the computer's IP address instead of its name. The installer adds a Windows Firewall rule named "MIESC Volunteer Check-In" that lets in port 8420 from the local network only.

The choice is remembered on upgrade. Run the installer again to change it; switching back to this computer only removes the firewall rule.

For an unattended install, add `/NETWORK=lan` or `/NETWORK=local`, for example:

```powershell
MIESCVolunteerCheckIn-Setup-0.4.0.exe /SILENT /NETWORK=lan
```

Technically, network access sets `VCI_BIND=0.0.0.0` in the service's environment, in `HKLM\SYSTEM\CurrentControlSet\Services\MIESCVolunteerCheckIn\Environment`.

## Where data is kept

The database and `server.log` are in the `data` folder inside the install folder. Only Windows itself (the service) and administrators can open that folder, because it holds volunteers' personal details. Version 0.1.0 kept data in `%ProgramData%\MIESCVolunteerCheckIn`; the installer moves it if it's there.

## Uninstalling

Uninstalling removes the service, shortcuts and firewall rule, but **keeps the data folder**, so reinstalling picks up where it left off. To remove everything, also delete `C:\Program Files\FIM District Escanaba Event\MIESC Volunteer Check-In` afterwards.

## Configuration

The server reads these environment variables. The installer sets `VCI_BIND` for network access; the rest normally stay as they are.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VCI_PORT` | `8420` | Port the app listens on. If you change it, also change `AppPort` in `installer/setup.iss`. |
| `VCI_BIND` | `127.0.0.1` | Address to listen on. `0.0.0.0` lets other computers on the network in. |
| `VCI_DATA_DIR` | `data` next to the program; `.\data` in development | Where the database and `server.log` are kept. |

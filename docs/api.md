# API

The server's JSON API, under `/api`. Every endpoint except `health` and `auth/login` needs a signed-in session (the cookie set by `auth/login`), and returns 401 without one. **Admin** endpoints return 403 for volunteer accounts. Errors come back as `{"error": "message"}`.

## Status and sign-in

| Method | Path | |
| --- | --- | --- |
| GET | `/api/health` | Status and version. No sign-in needed. |
| POST | `/api/auth/login` | `{"username", "password"}`. Sets the session cookie. |
| POST | `/api/auth/logout` | Ends the session. |
| GET | `/api/auth/me` | The signed-in user (401 if signed out). |

## Volunteers

| Method | Path | |
| --- | --- | --- |
| GET | `/api/volunteers` | The active list and its volunteers, with their check-ins, COI status, radio channel, latest radio checkout and badge printed time. |
| PUT | `/api/volunteers/{id}/notes` | `{"notes"}`. |
| PUT | `/api/volunteers/{id}/coi` | `{"confirmed": true/false}`. Marks the COI form received or needed. Only for COI roles. |
| PUT | `/api/volunteers/{id}/days/{day}/check-in` | `{"checked_in": true/false}`. Checks the volunteer in for one scheduled day (`wed`, `thu`, ...) or undoes it. |
| POST | `/api/volunteers/{id}/radio-checkout` | `{"radio_number"}`. Checks a radio out to the volunteer. 409 if they already have one out, or the radio is out to someone else. |
| PUT | `/api/volunteers/{id}/radio-checkout/return` | Marks the volunteer's radio returned. |
| PUT | `/api/volunteers/badge-printed` | `{"ids": [...], "printed": true/false}`. Marks name badges printed or not. Returns those volunteers; unknown ids are skipped. |

## Volunteer lists (admin)

| Method | Path | |
| --- | --- | --- |
| GET | `/api/volunteer-lists` | Upload history, newest first. |
| POST | `/api/volunteer-lists` | Multipart upload, with the file in a field named `file`. Becomes the active list. Returns what was created, updated and skipped. |

## Notes

| Method | Path | |
| --- | --- | --- |
| GET | `/api/notes` | Notes page entries, newest first. |
| POST | `/api/notes` | `{"body", "author_name"}`. The name is optional, up to 100 characters. Stamped with the current time and account. |
| DELETE | `/api/notes/{id}` | Deletes a note. |

## Name badges

| Method | Path | |
| --- | --- | --- |
| GET | `/api/sponsor-logos` | Uploaded title sponsor logos, oldest first; at most one has `selected`. None selected means the built-in logo. |
| POST | `/api/sponsor-logos` | **Admin.** Multipart upload with `file` (PNG or JPEG) and `name`. The new logo becomes the selected one. |
| PUT | `/api/sponsor-logos/selected` | `{"id": n}` to use a logo, or `{"id": null}` for the built-in one. Returns every logo. |
| DELETE | `/api/sponsor-logos/{id}` | **Admin.** Deletes a logo. |
| GET | `/api/sponsor-logos/{id}/image` | The logo image. |
| GET | `/api/role-abbreviations` | Every role on the active list or with an abbreviation: `role`, `abbreviation` (empty to print in full), `default_abbreviation`, `customized` and `volunteer_count`. |
| PUT | `/api/role-abbreviations` | **Admin.** `{"role", "abbreviation"}`. `""` prints the role in full; `null` goes back to the default. |

## Radios (admin)

| Method | Path | |
| --- | --- | --- |
| GET | `/api/radio-roles` | Every role on the active list or with radio settings: `role`, `channel` (null for no radio), `default_channel`, `customized` and `volunteer_count`. |
| PUT | `/api/radio-roles` | `{"role", "channel"}` gives a role a radio on a channel (1–99), or none with `null`. `{"role", "reset": true}` goes back to the default. |

## Accounts (admin)

| Method | Path | |
| --- | --- | --- |
| GET | `/api/users` | All accounts, with `default_password` set on any still using its default password. |
| POST | `/api/users` | `{"username", "password", "role"}`. Adds an account (409 if the username is taken). |
| PUT | `/api/users/{id}/password` | `{"password"}`. Sets the password and ends that account's other sessions. |
| DELETE | `/api/users/{id}` | Deletes an account (not your own). |

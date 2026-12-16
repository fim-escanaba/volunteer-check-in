# Volunteer List

An admin uploads the volunteer list on **Settings > Volunteer List**. The newest upload is the **active** list: the Check-In and Name Badge Generator pages show only the volunteers on it. Every upload is kept in the upload history, with its time and who uploaded it.

## What to upload

The FIRST "Attendance & Event Planning" export, as `.xlsx` or `.csv`. `.xls`, `.xlsm` and `.ods` also work. Drag the file onto the page or choose it.

## How it's read

- **Header row:** found automatically, so the report's preamble and privacy warning above it are skipped. It's the first row with a last-name column plus a first-name column, or a single "Name" column. Only the first sheet of a workbook is read.
- **Columns used:** Preferred First Name (or Legal First Name if there's no preferred name), Last Name, Personal Pronouns, Role or Roles Assigned, Shirt Size, Day, Email, Phone, Notes and Years of Service. Column names are matched ignoring case, spaces and punctuation, and common alternatives work. **Every other column is ignored and never stored**, including dietary restrictions, accommodations and youth protection status.
- **One volunteer per person:** the export has a row per volunteer per scheduled day. Rows for the same person are merged into one volunteer with all their days, and all their roles if they differ by day. Rows are the same person when they share an email, or share a name when there's no email.
- **Years of Service:** shown on Check-In when the export has the column. The older export format has it, and the "Roles Assigned" export doesn't. An upload without it keeps the numbers from an earlier upload.

## Uploading again

Upload a new export whenever the volunteer list changes. Volunteers are matched to the earlier upload the same way rows are merged, so their notes, check-ins, COI forms and printed badges carry over. A volunteer missing from the new list stops showing, and comes back with everything intact if a later list includes them again.

A printed badge is marked unprinted again if the new list changes the name, pronouns or role on it.

## Problems

Rows with no name are skipped. Days the app doesn't recognize are reported, but the volunteer is still imported. Both are listed after the upload.

An upload either succeeds completely or leaves the active list as it was.

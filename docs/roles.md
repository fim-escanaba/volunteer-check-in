# Roles

A volunteer's role, from the volunteer list, decides whether they get a radio, how their role prints on their badge, whether they need a COI form, and whether they're reminded about a hat. A volunteer can hold several roles, separated by commas in the list.

Role names are matched exactly, ignoring case and spacing, so "Robot Inspector" isn't treated as "Lead Robot Inspector".

## Radios

By default, these roles get a radio: the ones on the MIESC Radio Allocation & Channel Assignment sheet, plus Event Manager, Pit Administration and Queuer.

| Channel | Roles |
| --- | --- |
| 1 | Event Coordinator, Event Manager, Volunteer Coordinator, Event Assistant/Co-Coordinator, Pit Administration Supervisor, Pit Administration, Judge Advisor Assistant, A/V Attendant, First Aid/EMT |
| 2 | Pit Queuing, Queuer, Lead Queuer |
| 3 | FTA, FTAA, Scorekeeper, CSA, Lead Robot Inspector |

A volunteer with several radio roles gets the lowest channel.

**To change it**, an admin opens **Settings > Radio Allocation**. It lists every role on the volunteer list and every role that gets a radio by default, with how many volunteers hold each.

- Switch a role between **YES** and **NO**. Turning a role on uses its default channel, or channel 1.
- With YES, set the **Channel**. It saves when you leave the box or press Enter.
- Changed roles are tagged **Changed**. The reset button next to the tag puts back the default.

Changes show on the Check-In page's Radio column right away. A role spelled differently in the export (such as "Pit Administration" and "Pit Administration Supervisor") is its own row.

The defaults, with the other names each role may have in the export, are in [server/src/roles/radio.rs](../server/src/roles/radio.rs).

## Badge abbreviations

Long role names are shortened on name badges. The defaults:

| Role | Prints as |
| --- | --- |
| Event Manager and Volunteer Coordinator (both) | Event/Volunteer Coordinator |
| Event Manager | Event Coordinator |
| FIRST Technical Advisor Assistant | FTAA |
| Pit Administration Supervisor | Pit Admin Supervisor |
| Event Operations Assistant | Event Operations Asst. |
| Volunteer Room Assistant | Volunteer Room Asst. |
| Control System Advisor | Control System Advsr. |
| Safety Manager | Safety Mgr. |

Every other role prints in full. A volunteer with several roles gets each one abbreviated, separated by commas, unless there's an abbreviation for the combination.

**To change them**, an admin opens **Settings > Role Abbreviations**. It lists every role on the volunteer list and every role with a default abbreviation, with how many volunteers hold each.

- Type what a role prints as. It saves when you leave the box or press Enter. Leave it blank to print the full role.
- A role written **"A / B"** is for volunteers who hold both A and B.
- Changed roles are tagged **Changed**. The reset button next to the tag puts back the default.

The defaults are in [server/src/roles/abbreviations.rs](../server/src/roles/abbreviations.rs).

## Conflict of interest (COI) forms

These roles need a COI form: Field Supervisor, FIRST Impact Award Judge, FIRST Leadership Award Judge, FIRST Technical Advisor, FIRST Technical Advisor Assistant, Head Referee, Inspection Manager, Judge, Judge Advisor, Judge Advisor Assistant, Lead Queuer, Lead Robot Inspector, Referee, Robot Inspector and Scorekeeper.

A volunteer needs a form if any of their roles does. The list is in [server/src/volunteers/coi.rs](../server/src/volunteers/coi.rs).

## Hat reminders

When a list is uploaded, volunteers whose role is Control System Advisor, Robot Inspector or FIRST Technical Advisor Assistant get "Ask if they need a CSA hat." (or RI or FTAA) added to the top of their notes. Someone with two of these roles gets one line, such as "Ask if they need a CSA or RI hat."

It's added once per volunteer, so deleting it after asking keeps it gone on later uploads. The roles are in [server/src/volunteers/hats.rs](../server/src/volunteers/hats.rs).

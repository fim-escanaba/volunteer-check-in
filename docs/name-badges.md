# Name Badge Generator

Prints volunteer name badges on **Avery 5163** labels (4" × 2", 10 per sheet). Volunteer and admin accounts both have this page.

## What's on a badge

From top to bottom, centered:

- The first name and last initial, in capitals: **CODY W.** Long names shrink to fit.
- The volunteer's role, shortened where it has an abbreviation (Safety Manager prints as "Safety Mgr."). See [Roles](roles.md#badge-abbreviations).
- Their pronouns.
- "*year* FIM Escanaba District Event *Presented By*", with the current year.
- The title sponsor's logo.

## Printing badges

1. Tick the volunteers to print. **Search volunteers** narrows the list, and **Select all** ticks everyone shown. The list is A–Z by first name, the same order the badges print in.
2. Under **Start on label**, pick the first label to print on. Label 1 is the top left of the sheet. To use up a sheet that's partly used, pick its first unused label.
3. Click **Make badges**. The badges open as a PDF in a new tab.
4. Print from that tab at **Actual size** (100%), not **Fit to page**, or the badges won't line up with the labels.
5. Back on the page, **Did they print?** asks you to **Mark as printed**. Choose **Not yet** if something went wrong, and nothing is marked.

After marking, the next print starts on the next unused label of the same sheet.

## Printed badges

Printed volunteers show a green **Printed** tag with the date and time. Every computer sees the same marks.

- **Hide printed** takes printed volunteers off the list, so it only shows who still needs a badge. Each computer remembers whether it's on.
- The **×** on a Printed tag clears the mark, for a reprint.
- When a new volunteer list changes someone's name, pronouns or role, their mark is cleared, because their old badge is now wrong.

## Custom badges

For anyone not on the volunteer list, such as a walk-up volunteer:

1. Click **Custom badge**.
2. Enter a first name (required), last name, role and pronouns. **Role** suggests every role on the list as you type, or you can type a new one. It's abbreviated like any other. The preview shows exactly what will print.
3. Click **Add badge**. It joins the list at the top, tagged **Custom**.

Custom badges print with any selected volunteers. To print just one, click **Clear**, add it, pick its label and click **Make 1 badge**. Custom badges aren't saved: once marked as printed, or if the page is reloaded, they're gone.

## Title sponsor logo

The **Title sponsor logo** card shows the logos available. Click one to use it on every badge. The choice is shared by every computer. The Michigan Tech logo is built in.

Only the admin account can **Upload logo** or delete one. PNG, JPEG, SVG and WebP all work, and logos on a white or clear background print best. A logo of any shape fits the same space on the badge.

## Lining up with the labels

Printers vary slightly. To check yours:

1. Click **Print alignment test** and print the sheet on plain paper, at Actual size.
2. Hold it against a sheet of labels in front of a light. Each box should sit exactly on a label.
3. If it's off, enter how far to move everything in **Move right** and **Move down** (in inches; negative moves left or up), and print the test again.

The correction is saved on that computer and applies to every badge it prints.

## For developers

The PDF is built in the browser with [pdf-lib](https://pdf-lib.js.org): [web/src/lib/badgePdf.ts](../web/src/lib/badgePdf.ts). Label positions were measured from Avery's template: [web/src/lib/avery5163.ts](../web/src/lib/avery5163.ts). Badges use the PDF's built-in Helvetica, so letters outside Western European alphabets lose their accents or print as "?".

//! Parsing of uploaded volunteer lists (CSV / XLSX / XLS / ODS).
//!
//! Built for the FIRST volunteer "Attendance & Event Planning" export, which
//! starts with a report preamble and has one row per volunteer per scheduled
//! day, but any sheet with a recognizable header row works.
//!
//! - The header row is the first row with name columns ("Last Name" plus a
//!   first-name column, or a single "Name" column); everything above it is
//!   skipped.
//! - Columns are matched by name ignoring case, spaces and punctuation, with
//!   common aliases. Columns the app doesn't use (dietary needs, youth
//!   protection status, ...) are never read, so that personal data stays out
//!   of the database.
//! - Rows for the same person (same email, or same name when there is no
//!   email) are merged, combining their scheduled days and roles.

use std::collections::{BTreeSet, HashMap};
use std::io::Cursor;

use calamine::{Data, Reader};
use serde::Serialize;

/// Days of the week, stored and sent to the frontend as lowercase three-letter codes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Weekday {
    Mon,
    Tue,
    Wed,
    Thu,
    Fri,
    Sat,
    Sun,
}

impl Weekday {
    pub fn code(self) -> &'static str {
        match self {
            Weekday::Mon => "mon",
            Weekday::Tue => "tue",
            Weekday::Wed => "wed",
            Weekday::Thu => "thu",
            Weekday::Fri => "fri",
            Weekday::Sat => "sat",
            Weekday::Sun => "sun",
        }
    }

    /// Accepts "Sat", "Saturday", "SA", "Thurs", "TH", ...
    pub fn parse(value: &str) -> Option<Self> {
        let v: String = value
            .chars()
            .filter(|c| c.is_alphabetic())
            .flat_map(char::to_lowercase)
            .collect();
        let day = |full: &str, min: usize| v.len() >= min && full.starts_with(&v);
        Some(if day("monday", 2) {
            Weekday::Mon
        } else if day("tuesday", 2) || v == "tues" {
            Weekday::Tue
        } else if day("wednesday", 2) {
            Weekday::Wed
        } else if day("thursday", 2) || v == "thurs" {
            Weekday::Thu
        } else if day("friday", 1) {
            Weekday::Fri
        } else if day("saturday", 2) {
            Weekday::Sat
        } else if day("sunday", 2) {
            Weekday::Sun
        } else {
            return None;
        })
    }
}

/// One volunteer, after merging all of their rows.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct VolunteerRow {
    pub first_name: String,
    pub last_name: String,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub pronouns: Option<String>,
    pub role: Option<String>,
    pub shirt_size: Option<String>,
    pub notes: Option<String>,
    pub years_of_service: Option<i64>,
    pub days: BTreeSet<Weekday>,
}

impl VolunteerRow {
    pub fn days_csv(&self) -> String {
        self.days
            .iter()
            .map(|d| d.code())
            .collect::<Vec<_>>()
            .join(",")
    }
}

#[derive(Debug, Serialize)]
pub struct RowError {
    /// 1-based row number as the user sees it in their spreadsheet.
    pub row: usize,
    pub message: String,
}

#[derive(Debug, Default)]
pub struct ParsedFile {
    pub volunteers: Vec<VolunteerRow>,
    /// Rows that were skipped, or imported with a problem worth mentioning.
    pub errors: Vec<RowError>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Field {
    PreferredFirstName,
    FirstName,
    LastName,
    FullName,
    Email,
    Phone,
    Pronouns,
    Role,
    ShirtSize,
    Notes,
    YearsOfService,
    Day,
}

fn normalize_header(h: &str) -> String {
    h.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn classify_header(h: &str) -> Option<Field> {
    Some(match normalize_header(h).as_str() {
        "preferredfirstname" | "preferredname" | "nickname" => Field::PreferredFirstName,
        "firstname" | "legalfirstname" | "first" | "givenname" | "fname" => Field::FirstName,
        "lastname" | "legallastname" | "last" | "surname" | "familyname" | "lname" => {
            Field::LastName
        }
        "name" | "fullname" | "volunteername" => Field::FullName,
        "email" | "emailaddress" | "mail" => Field::Email,
        "phone" | "phonenumber" | "mobile" | "cell" | "cellphone" | "telephone" => Field::Phone,
        "pronouns" | "personalpronouns" => Field::Pronouns,
        "role" | "roles" | "rolesassigned" | "assignedroles" | "position" | "assignment"
        | "job" => Field::Role,
        "shirtsize" | "tshirtsize" | "shirt" => Field::ShirtSize,
        "notes" | "note" | "comments" | "comment" => Field::Notes,
        "yearsofservice" | "yearsvolunteered" | "yearsvolunteering" | "years" => {
            Field::YearsOfService
        }
        "day" | "days" | "shiftday" | "scheduledday" | "scheduleddays" => Field::Day,
        _ => return None,
    })
}

/// True if a header row has enough to identify people by name.
fn is_header(columns: &[Option<Field>]) -> bool {
    let has = |f: Field| columns.contains(&Some(f));
    has(Field::FullName)
        || (has(Field::LastName) && (has(Field::FirstName) || has(Field::PreferredFirstName)))
}

pub fn parse(filename: &str, bytes: &[u8]) -> anyhow::Result<ParsedFile> {
    let ext = filename
        .rsplit_once('.')
        .map(|(_, e)| e.to_ascii_lowercase())
        .unwrap_or_default();
    let table = match ext.as_str() {
        "csv" => read_csv(bytes)?,
        "xlsx" | "xlsm" | "xls" | "xlsb" | "ods" => read_spreadsheet(bytes)?,
        _ => anyhow::bail!("unsupported file type '.{ext}'; upload a .csv or .xlsx file"),
    };
    volunteers_from_table(table)
}

fn read_csv(bytes: &[u8]) -> anyhow::Result<Vec<Vec<String>>> {
    // Excel often writes a UTF-8 BOM at the start of CSV exports.
    let bytes = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes);
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .from_reader(bytes);
    let mut table = Vec::new();
    for record in reader.byte_records() {
        // Tolerate non-UTF-8 bytes (e.g. Windows-1252 "™" in the preamble).
        table.push(
            record?
                .iter()
                .map(|f| String::from_utf8_lossy(f).into_owned())
                .collect(),
        );
    }
    Ok(table)
}

fn read_spreadsheet(bytes: &[u8]) -> anyhow::Result<Vec<Vec<String>>> {
    let mut workbook = calamine::open_workbook_auto_from_rs(Cursor::new(bytes.to_vec()))?;
    let range = workbook
        .worksheet_range_at(0)
        .ok_or_else(|| anyhow::anyhow!("the workbook has no sheets"))??;
    // Range rows start at the first used cell; pad so row numbers match the sheet.
    let (first_row, first_col) = range.start().unwrap_or((0, 0));
    let mut table = vec![Vec::new(); first_row as usize];
    for row in range.rows() {
        let mut cells = vec![String::new(); first_col as usize];
        cells.extend(row.iter().map(cell_to_string));
        table.push(cells);
    }
    Ok(table)
}

fn cell_to_string(cell: &Data) -> String {
    match cell {
        Data::Empty => String::new(),
        // Phone numbers typed into Excel come back as floats; drop the ".0".
        Data::Float(f) if f.fract() == 0.0 && f.abs() < 1e15 => format!("{}", *f as i64),
        other => other.to_string(),
    }
}

fn volunteers_from_table(table: Vec<Vec<String>>) -> anyhow::Result<ParsedFile> {
    let mut rows = table
        .into_iter()
        .enumerate()
        .filter(|(_, r)| r.iter().any(|c| !c.trim().is_empty()));

    let columns: Vec<Option<Field>> = rows
        .by_ref()
        .map(|(_, cells)| cells.iter().map(|h| classify_header(h)).collect::<Vec<_>>())
        .find(|columns| is_header(columns))
        .ok_or_else(|| {
            anyhow::anyhow!(
                "could not find the header row; the file needs a row with 'First Name' (or \
                 'Preferred First Name') and 'Last Name' columns, or a single 'Name' column"
            )
        })?;

    let mut parsed = ParsedFile::default();
    // Index into parsed.volunteers by person, for merging repeated rows.
    let mut people: HashMap<String, usize> = HashMap::new();

    for (index, cells) in rows {
        let row_number = index + 1;
        let mut v = VolunteerRow::default();
        let mut preferred = String::new();
        let mut full_name = String::new();
        for (field, value) in columns.iter().zip(cells.iter()) {
            let value = value.trim();
            if value.is_empty() {
                continue;
            }
            let owned = value.to_owned();
            match field {
                Some(Field::PreferredFirstName) => preferred = owned,
                Some(Field::FirstName) => v.first_name = owned,
                Some(Field::LastName) => v.last_name = owned,
                Some(Field::FullName) => full_name = owned,
                Some(Field::Email) => v.email = Some(owned.to_lowercase()),
                Some(Field::Phone) => v.phone = Some(owned),
                Some(Field::Pronouns) => v.pronouns = Some(owned),
                Some(Field::Role) => v.role = Some(owned),
                Some(Field::ShirtSize) => v.shirt_size = Some(owned),
                Some(Field::Notes) => v.notes = Some(owned),
                Some(Field::YearsOfService) => match parse_years(value) {
                    Some(years) => v.years_of_service = Some(years),
                    None => parsed.errors.push(RowError {
                        row: row_number,
                        message: format!(
                            "unrecognized years of service '{value}' (row still imported)"
                        ),
                    }),
                },
                Some(Field::Day) => {
                    for part in value.split([',', '/', ';', '&']) {
                        let part = part.trim();
                        if part.is_empty() {
                            continue;
                        }
                        match Weekday::parse(part) {
                            Some(day) => {
                                v.days.insert(day);
                            }
                            None => parsed.errors.push(RowError {
                                row: row_number,
                                message: format!("unrecognized day '{part}' (row still imported)"),
                            }),
                        }
                    }
                }
                None => {}
            }
        }
        if !preferred.is_empty() {
            v.first_name = preferred;
        }
        if v.first_name.is_empty() && v.last_name.is_empty() && !full_name.is_empty() {
            let (first, last) = split_full_name(&full_name);
            v.first_name = first;
            v.last_name = last;
        }
        if v.first_name.is_empty() && v.last_name.is_empty() {
            parsed.errors.push(RowError {
                row: row_number,
                message: "skipped: missing name".into(),
            });
            continue;
        }

        let key = match &v.email {
            Some(email) => format!("email:{email}"),
            None => format!(
                "name:{}|{}",
                v.first_name.to_lowercase(),
                v.last_name.to_lowercase()
            ),
        };
        match people.get(&key) {
            Some(&i) => merge(&mut parsed.volunteers[i], v),
            None => {
                people.insert(key, parsed.volunteers.len());
                parsed.volunteers.push(v);
            }
        }
    }
    Ok(parsed)
}

/// Folds another row for the same person into `into`.
fn merge(into: &mut VolunteerRow, from: VolunteerRow) {
    into.days.extend(from.days);
    // Someone can hold different roles on different days.
    if let Some(role) = from.role {
        match &mut into.role {
            Some(existing) if !existing.split(", ").any(|r| r == role) => {
                existing.push_str(", ");
                existing.push_str(&role);
            }
            Some(_) => {}
            None => into.role = Some(role),
        }
    }
    let fill = |a: &mut Option<String>, b: Option<String>| {
        if a.is_none() {
            *a = b;
        }
    };
    fill(&mut into.phone, from.phone);
    fill(&mut into.pronouns, from.pronouns);
    fill(&mut into.shirt_size, from.shirt_size);
    fill(&mut into.notes, from.notes);
    into.years_of_service = into.years_of_service.max(from.years_of_service);
}

/// A whole, non-negative number of years: "3", "3.0", " 12 ".
fn parse_years(value: &str) -> Option<i64> {
    let years: f64 = value.trim().parse().ok()?;
    (years >= 0.0 && years.fract() == 0.0 && years < 1000.0).then_some(years as i64)
}

/// "Last, First" or "First Middle Last".
fn split_full_name(name: &str) -> (String, String) {
    if let Some((last, first)) = name.split_once(',') {
        return (first.trim().to_owned(), last.trim().to_owned());
    }
    match name.trim().rsplit_once(' ') {
        Some((first, last)) => (first.trim().to_owned(), last.trim().to_owned()),
        None => (name.trim().to_owned(), String::new()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Weekday::*;

    /// Shaped like the FIRST "Attendance & Event Planning" export, with made-up people.
    const FIRST_EXPORT: &str = "\
Report: Attendance & Event Planning,,,,,,,,,,
Date: 12/13/2026,,,,,,,,,,
,,,,,,,,,,
Event: Example District Event - FRC,,,,,,,,,,
Volunteer Coordinator(s),,,,,,,,,,
Pat Example,Pat Example,,,,,,,,,
WARNING: This file contains personal data (L1 - PII).,,,,,,,,,,
,,,,,,,,,,
Minor,Preferred First Name,Legal First Name,Last Name,Personal Pronouns,Role,Shirt Size,Dietary Restrictions/Allergies,Day,Email,Phone
,Sam,Samuel,Rivera,he/him,Field Reset,L,Peanuts,Thu,sam@example.com,555-0101
,Sam,Samuel,Rivera,he/him,Queuer,L,Peanuts,Sat,SAM@example.com,555-0101
,,Alex,Chen,they/them,Volunteer Coordinator,M,,,alex@example.com,
,Jo,Joanne,Park,she/her,Field Reset,S,,Friday,,
,,,,,,,,,nobody@example.com,
,Lee,Lee,Moss,,Judge,XL,,Funday,lee@example.com,
";

    #[test]
    fn parses_first_export_shape() {
        let parsed = parse("export.csv", FIRST_EXPORT.as_bytes()).unwrap();
        let v = &parsed.volunteers;
        assert_eq!(v.len(), 4, "{v:#?}");

        // Two rows for Sam merged: preferred name, both days, both roles.
        assert_eq!(v[0].first_name, "Sam");
        assert_eq!(v[0].last_name, "Rivera");
        assert_eq!(v[0].email.as_deref(), Some("sam@example.com"));
        assert_eq!(v[0].days, BTreeSet::from([Thu, Sat]));
        assert_eq!(v[0].days_csv(), "thu,sat");
        assert_eq!(v[0].role.as_deref(), Some("Field Reset, Queuer"));
        assert_eq!(v[0].pronouns.as_deref(), Some("he/him"));
        assert_eq!(v[0].shirt_size.as_deref(), Some("L"));

        // No preferred name: falls back to legal first name; no days.
        assert_eq!(v[1].first_name, "Alex");
        assert!(v[1].days.is_empty());

        assert_eq!(v[2].first_name, "Jo");
        assert_eq!(v[2].days, BTreeSet::from([Fri]));

        // Unknown day is reported but the person is still imported.
        assert_eq!(v[3].first_name, "Lee");
        assert!(v[3].days.is_empty());

        let messages: Vec<_> = parsed
            .errors
            .iter()
            .map(|e| (e.row, e.message.as_str()))
            .collect();
        assert_eq!(
            messages,
            [
                (14, "skipped: missing name"),
                (15, "unrecognized day 'Funday' (row still imported)")
            ]
        );
    }

    #[test]
    fn reads_years_of_service() {
        let csv = "\
First Name,Last Name,Email,Day,Years of Service
Sam,Rivera,sam@example.com,Thu,3
Sam,Rivera,sam@example.com,Fri,4.0
Jo,Park,jo@example.com,Fri,
Lee,Moss,lee@example.com,Sat,lots
";
        let parsed = parse("list.csv", csv.as_bytes()).unwrap();
        let years: Vec<_> = parsed
            .volunteers
            .iter()
            .map(|v| v.years_of_service)
            .collect();
        // Merged rows keep the highest count; blank and unreadable values are None.
        assert_eq!(years, [Some(4), None, None]);
        assert_eq!(parsed.errors.len(), 1);
        assert_eq!(parsed.errors[0].row, 5);
    }

    /// Shaped like the V2 "Assigned Volunteers" export: legal name before
    /// preferred, "Roles Assigned", a Wednesday, a role row with no day, and
    /// extra personal columns that must be ignored.
    const V2_EXPORT: &str = "\
Report: Assigned Volunteers,,,,,,,,,,,
,,,,,,,,,,,
Minor,Legal First Name,Preferred First Name,Last Name,Personal Pronouns,Email,Phone,Roles Assigned,Day,Shirt Size,Emergency Contact,Emergency Contact Phone Number
,Samuel,Sam,Rivera,he/him,sam@example.com,5550101,Field Reset,Wed,L,Pat Rivera,5550199
,Samuel,Sam,Rivera,he/him,sam@example.com,5550101,Field Reset,Thu,L,Pat Rivera,5550199
,Alex,,Chen,they/them,alex@example.com,,Volunteer Coordinator,,M,,
,Alex,,Chen,they/them,alex@example.com,,Event Manager,Wed,M,,
,Alex,,Chen,they/them,alex@example.com,,Event Manager,Sat,M,,
";

    #[test]
    fn parses_v2_export_shape() {
        let parsed = parse("v2.csv", V2_EXPORT.as_bytes()).unwrap();
        assert!(parsed.errors.is_empty(), "{:?}", parsed.errors);
        let v = &parsed.volunteers;
        assert_eq!(v.len(), 2);
        assert_eq!(v[0].first_name, "Sam");
        assert_eq!(v[0].role.as_deref(), Some("Field Reset"));
        assert_eq!(v[0].days_csv(), "wed,thu");
        assert_eq!(v[1].first_name, "Alex");
        assert_eq!(
            v[1].role.as_deref(),
            Some("Volunteer Coordinator, Event Manager")
        );
        assert_eq!(v[1].days_csv(), "wed,sat");
    }

    #[test]
    fn parses_xlsx_with_preamble_and_numeric_phone() {
        let mut workbook = rust_xlsxwriter::Workbook::new();
        let sheet = workbook.add_worksheet();
        sheet
            .write_string(0, 0, "Report: Attendance & Event Planning")
            .unwrap();
        sheet
            .write_row(3, 0, ["Preferred First Name", "Last Name", "Day", "Phone"])
            .unwrap();
        sheet.write_row(4, 0, ["Grace", "Hopper", "Sat"]).unwrap();
        sheet.write_number(4, 3, 5550199.0).unwrap();
        sheet.write_row(5, 0, ["Grace", "Hopper", "Thu"]).unwrap();
        sheet.write_row(6, 0, ["", ""]).unwrap();
        sheet.write_row(7, 0, ["", "", "Fri"]).unwrap();
        let bytes = workbook.save_to_buffer().unwrap();

        let parsed = parse("Roster.XLSX", &bytes).unwrap();
        assert_eq!(parsed.volunteers.len(), 1);
        let grace = &parsed.volunteers[0];
        assert_eq!(grace.phone.as_deref(), Some("5550199"));
        assert_eq!(grace.days, BTreeSet::from([Thu, Sat]));
        // Row numbers match what the user sees in Excel.
        assert_eq!(parsed.errors[0].row, 8);
    }

    #[test]
    fn simple_csv_with_full_name_column() {
        let csv = "Name,Email\n\"Hopper, Grace\",\nAda King Lovelace,\n";
        let parsed = parse("r.csv", csv.as_bytes()).unwrap();
        assert_eq!(parsed.volunteers[0].first_name, "Grace");
        assert_eq!(parsed.volunteers[0].last_name, "Hopper");
        assert_eq!(parsed.volunteers[1].first_name, "Ada King");
        assert_eq!(parsed.volunteers[1].last_name, "Lovelace");
    }

    #[test]
    fn tolerates_bom_and_non_utf8() {
        let mut bytes =
            b"\xEF\xBB\xBFSeason: 2027 - GAME\x99\nFirst Name,Last Name\nAda,Lovelace\n".to_vec();
        bytes.extend_from_slice(b"Ren\xe9,Smith\n");
        let parsed = parse("r.csv", &bytes).unwrap();
        assert_eq!(parsed.volunteers.len(), 2);
        assert_eq!(parsed.volunteers[0].first_name, "Ada");
    }

    #[test]
    fn weekday_parsing() {
        for (s, d) in [
            ("Thu", Thu),
            ("THURSDAY", Thu),
            ("Th", Thu),
            ("Thurs", Thu),
            ("F", Fri),
            ("Fri", Fri),
            ("sat.", Sat),
            ("Saturday", Sat),
            ("Tues", Tue),
        ] {
            assert_eq!(Weekday::parse(s), Some(d), "{s}");
        }
        for s in ["T", "S", "Funday", "12/13/2026", ""] {
            assert_eq!(Weekday::parse(s), None, "{s}");
        }
    }

    #[test]
    fn rejects_files_without_a_header_row() {
        let err = parse("r.csv", b"Report\nEmail\nx@example.com\n").unwrap_err();
        assert!(err.to_string().contains("header row"));
    }

    #[test]
    fn rejects_unknown_extension() {
        assert!(parse("r.txt", b"Name\nAda\n").is_err());
    }
}

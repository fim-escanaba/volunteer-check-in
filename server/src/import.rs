//! Parsing of uploaded volunteer rosters (CSV / XLSX / XLS / ODS).
//!
//! The first non-empty row is treated as the header. Columns are matched by
//! name, loosely: case, spaces and punctuation are ignored, and common
//! aliases are accepted (e.g. "Given Name" -> first name, "Mobile" -> phone).

use std::io::Cursor;

use calamine::{Data, Reader};
use serde::Serialize;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct VolunteerRow {
    pub first_name: String,
    pub last_name: String,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub role: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct RowError {
    /// 1-based row number as the user sees it in their spreadsheet.
    pub row: usize,
    pub message: String,
}

#[derive(Debug, Default)]
pub struct ParsedFile {
    pub rows: Vec<VolunteerRow>,
    pub errors: Vec<RowError>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Field {
    FirstName,
    LastName,
    FullName,
    Email,
    Phone,
    Role,
    Notes,
}

fn normalize_header(h: &str) -> String {
    h.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn classify_header(h: &str) -> Option<Field> {
    Some(match normalize_header(h).as_str() {
        "firstname" | "first" | "givenname" | "fname" | "preferredname" => Field::FirstName,
        "lastname" | "last" | "surname" | "familyname" | "lname" => Field::LastName,
        "name" | "fullname" | "volunteername" | "volunteer" => Field::FullName,
        "email" | "emailaddress" | "mail" => Field::Email,
        "phone" | "phonenumber" | "mobile" | "cell" | "cellphone" | "telephone" => Field::Phone,
        "role" | "position" | "team" | "assignment" | "job" => Field::Role,
        "notes" | "note" | "comments" | "comment" => Field::Notes,
        _ => return None,
    })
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
    rows_from_table(table)
}

fn read_csv(bytes: &[u8]) -> anyhow::Result<Vec<Vec<String>>> {
    // Excel often writes a UTF-8 BOM at the start of CSV exports.
    let bytes = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes);
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .from_reader(bytes);
    let mut table = Vec::new();
    for record in reader.records() {
        table.push(record?.iter().map(str::to_owned).collect());
    }
    Ok(table)
}

fn read_spreadsheet(bytes: &[u8]) -> anyhow::Result<Vec<Vec<String>>> {
    let mut workbook = calamine::open_workbook_auto_from_rs(Cursor::new(bytes.to_vec()))?;
    let range = workbook
        .worksheet_range_at(0)
        .ok_or_else(|| anyhow::anyhow!("the workbook has no sheets"))??;
    Ok(range
        .rows()
        .map(|row| row.iter().map(cell_to_string).collect())
        .collect())
}

fn cell_to_string(cell: &Data) -> String {
    match cell {
        Data::Empty => String::new(),
        // Phone numbers typed into Excel come back as floats; drop the ".0".
        Data::Float(f) if f.fract() == 0.0 && f.abs() < 1e15 => format!("{}", *f as i64),
        other => other.to_string(),
    }
}

fn rows_from_table(table: Vec<Vec<String>>) -> anyhow::Result<ParsedFile> {
    let mut lines = table
        .into_iter()
        .enumerate()
        .filter(|(_, r)| r.iter().any(|c| !c.trim().is_empty()));

    let (_, header) = lines
        .next()
        .ok_or_else(|| anyhow::anyhow!("the file is empty"))?;
    let columns: Vec<Option<Field>> = header.iter().map(|h| classify_header(h)).collect();

    let has = |f: Field| columns.contains(&Some(f));
    if !(has(Field::FullName) || (has(Field::FirstName) && has(Field::LastName))) {
        anyhow::bail!(
            "could not find name columns; the header row needs either 'First Name' and \
             'Last Name' columns or a single 'Name' column"
        );
    }

    let mut parsed = ParsedFile::default();
    for (index, cells) in lines {
        let mut row = VolunteerRow::default();
        let mut full_name = String::new();
        for (field, value) in columns.iter().zip(cells.iter()) {
            let value = value.trim();
            if value.is_empty() {
                continue;
            }
            let value = value.to_owned();
            match field {
                Some(Field::FirstName) => row.first_name = value,
                Some(Field::LastName) => row.last_name = value,
                Some(Field::FullName) => full_name = value,
                Some(Field::Email) => row.email = Some(value.to_lowercase()),
                Some(Field::Phone) => row.phone = Some(value),
                Some(Field::Role) => row.role = Some(value),
                Some(Field::Notes) => row.notes = Some(value),
                None => {}
            }
        }
        if row.first_name.is_empty() && row.last_name.is_empty() && !full_name.is_empty() {
            let (first, last) = split_full_name(&full_name);
            row.first_name = first;
            row.last_name = last;
        }
        if row.first_name.is_empty() && row.last_name.is_empty() {
            parsed.errors.push(RowError {
                row: index + 1,
                message: "missing name".into(),
            });
            continue;
        }
        parsed.rows.push(row);
    }
    Ok(parsed)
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

    #[test]
    fn parses_csv_with_aliases_and_bom() {
        let csv = "\u{FEFF}Given Name,Surname,E-mail,Mobile,Team\n\
                   Ada,Lovelace,ADA@Example.com,555-0100,Pit\n\
                   ,,,,\n\
                   Grace,Hopper,,,Queue\n";
        let parsed = parse("roster.csv", csv.as_bytes()).unwrap();
        assert!(parsed.errors.is_empty());
        assert_eq!(parsed.rows.len(), 2);
        assert_eq!(parsed.rows[0].first_name, "Ada");
        assert_eq!(parsed.rows[0].email.as_deref(), Some("ada@example.com"));
        assert_eq!(parsed.rows[0].role.as_deref(), Some("Pit"));
        assert_eq!(parsed.rows[1].email, None);
    }

    #[test]
    fn splits_full_name_column() {
        let csv = "Name,Email\nHopper, Grace,\nAda King Lovelace,\n";
        // "Hopper, Grace" is split across two CSV cells here, so quote it.
        let csv = csv.replace("Hopper, Grace", "\"Hopper, Grace\"");
        let parsed = parse("r.csv", csv.as_bytes()).unwrap();
        assert_eq!(parsed.rows[0].first_name, "Grace");
        assert_eq!(parsed.rows[0].last_name, "Hopper");
        assert_eq!(parsed.rows[1].first_name, "Ada King");
        assert_eq!(parsed.rows[1].last_name, "Lovelace");
    }

    #[test]
    fn reports_rows_without_names() {
        let csv = "First Name,Last Name,Email\n,,lost@example.com\n";
        let parsed = parse("r.csv", csv.as_bytes()).unwrap();
        assert_eq!(parsed.rows.len(), 0);
        assert_eq!(parsed.errors[0].row, 2);
    }

    #[test]
    fn rejects_missing_name_columns() {
        assert!(parse("r.csv", b"Email\nx@example.com\n").is_err());
    }

    #[test]
    fn parses_xlsx_with_numeric_phone() {
        let mut workbook = rust_xlsxwriter::Workbook::new();
        let sheet = workbook.add_worksheet();
        sheet.write_row(0, 0, ["Name", "E-mail", "Mobile"]).unwrap();
        sheet
            .write_row(1, 0, ["Hopper, Grace", "Grace@Example.com"])
            .unwrap();
        sheet.write_number(1, 2, 5550199.0).unwrap();
        sheet.write_string(2, 0, "Alan Turing").unwrap();
        let bytes = workbook.save_to_buffer().unwrap();

        let parsed = parse("Roster.XLSX", &bytes).unwrap();
        assert!(parsed.errors.is_empty());
        assert_eq!(parsed.rows.len(), 2);
        assert_eq!(parsed.rows[0].first_name, "Grace");
        assert_eq!(parsed.rows[0].email.as_deref(), Some("grace@example.com"));
        assert_eq!(parsed.rows[0].phone.as_deref(), Some("5550199"));
        assert_eq!(parsed.rows[1].last_name, "Turing");
    }

    #[test]
    fn rejects_unknown_extension() {
        assert!(parse("r.txt", b"Name\nAda\n").is_err());
    }
}

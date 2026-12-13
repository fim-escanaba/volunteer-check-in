//! Roles that come with a hat, and the reminder note added for them.

/// (hat abbreviation, role names that get it). Matching ignores case, spacing
/// and punctuation, like the COI roles.
const HAT_ROLES: &[(&str, &[&str])] = &[
    (
        "CSA",
        &["Control System Advisor", "Control Systems Advisor", "CSA"],
    ),
    ("RI", &["Robot Inspector", "RI"]),
    (
        "FTAA",
        &[
            "FIRST Technical Advisor Assistant",
            "FIRST Technical Advisors Assistant",
            "FTAA",
        ],
    ),
];

fn normalize(role: &str) -> String {
    role.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// One "Ask if they need a … hat." line per hat the volunteer's roles
/// (comma-separated when they hold several) come with, joined by newlines.
/// None if no role comes with a hat.
pub fn hat_note(roles: Option<&str>) -> Option<String> {
    let roles: Vec<String> = roles?.split(',').map(normalize).collect();
    let lines: Vec<String> = HAT_ROLES
        .iter()
        .filter(|(_, names)| names.iter().any(|n| roles.contains(&normalize(n))))
        .map(|(hat, _)| format!("Ask if they need a {hat} hat."))
        .collect();
    (!lines.is_empty()).then(|| lines.join("\n"))
}

#[cfg(test)]
mod tests {
    use super::hat_note;

    #[test]
    fn hat_roles() {
        assert_eq!(
            hat_note(Some("Robot Inspector")).as_deref(),
            Some("Ask if they need a RI hat.")
        );
        assert_eq!(
            hat_note(Some("Control System Advisor")).as_deref(),
            Some("Ask if they need a CSA hat.")
        );
        assert_eq!(
            hat_note(Some("FIRST Technical Advisor Assistant")).as_deref(),
            Some("Ask if they need a FTAA hat.")
        );
        assert_eq!(
            hat_note(Some("Robot Inspector, Control System Advisor")).as_deref(),
            Some("Ask if they need a CSA hat.\nAsk if they need a RI hat.")
        );
    }

    #[test]
    fn other_roles_get_no_note() {
        assert_eq!(hat_note(None), None);
        assert_eq!(hat_note(Some("Lead Robot Inspector")), None);
        assert_eq!(hat_note(Some("FIRST Technical Advisor")), None);
        assert_eq!(hat_note(Some("Field Reset, Queuer")), None);
    }
}

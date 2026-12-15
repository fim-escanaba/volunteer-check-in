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

/// "Ask if they need a CSA hat." for a volunteer whose roles (comma-separated
/// when they hold several) come with a hat. Several hats share one line:
/// "Ask if they need a CSA or RI hat." None if no role comes with a hat.
pub fn hat_note(roles: Option<&str>) -> Option<String> {
    let roles: Vec<String> = roles?.split(',').map(normalize).collect();
    let hats: Vec<&str> = HAT_ROLES
        .iter()
        .filter(|(_, names)| names.iter().any(|n| roles.contains(&normalize(n))))
        .map(|(hat, _)| *hat)
        .collect();
    let list = match hats.as_slice() {
        [] => return None,
        [one] => (*one).to_owned(),
        [rest @ .., last] => format!("{} or {last}", rest.join(", ")),
    };
    Some(format!("Ask if they need a {list} hat."))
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
            Some("Ask if they need a CSA or RI hat.")
        );
        assert_eq!(
            hat_note(Some("FTAA, Robot Inspector, CSA")).as_deref(),
            Some("Ask if they need a CSA, RI or FTAA hat.")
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

//! Which volunteer roles need a conflict of interest (COI) form.

/// FRC volunteer positions that require a COI form.
pub const COI_ROLES: &[&str] = &[
    "Field Supervisor",
    "FIRST Impact Award Judge",
    "FIRST Leadership Award Judge",
    "FIRST Technical Advisor",
    "FIRST Technical Advisor Assistant",
    "Head Referee",
    "Inspection Manager",
    "Judge",
    "Judge Advisor",
    "Judge Advisor Assistant",
    "Lead Queuer",
    "Lead Robot Inspector",
    "Referee",
    "Robot Inspector",
    "Scorekeeper",
];

fn normalize(role: &str) -> String {
    role.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// True if any of the volunteer's roles (comma-separated when they hold
/// several) is a COI role. Matching ignores case, spacing and punctuation but
/// is otherwise exact, so "Queuer" does not match "Lead Queuer".
pub fn needs_coi(roles: Option<&str>) -> bool {
    roles.is_some_and(|roles| {
        roles.split(',').any(|role| {
            let role = normalize(role);
            !role.is_empty() && COI_ROLES.iter().any(|r| normalize(r) == role)
        })
    })
}

#[cfg(test)]
mod tests {
    use super::needs_coi;

    #[test]
    fn matches_coi_roles() {
        assert!(needs_coi(Some("Judge")));
        assert!(needs_coi(Some("robot inspector")));
        assert!(needs_coi(Some("FIRST  Impact Award Judge")));
        assert!(needs_coi(Some("Field Reset, Head Referee")));
    }

    #[test]
    fn ignores_other_roles() {
        assert!(!needs_coi(None));
        assert!(!needs_coi(Some("")));
        assert!(!needs_coi(Some("Queuer")));
        assert!(!needs_coi(Some("Field Reset, Pit Admin")));
        assert!(!needs_coi(Some("Volunteer Coordinator")));
        assert!(!needs_coi(Some("Judge Assistant")));
    }
}

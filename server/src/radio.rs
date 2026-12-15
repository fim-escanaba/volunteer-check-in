//! Which volunteer roles get a radio, and on which channel.

/// (channel, role names). From the MIESC Radio Allocation & Channel Assignment
/// sheet, plus Event Manager, Pit Administration and Queuer; only these roles
/// get a radio. Each role is listed with the names it may have in the
/// volunteer export. Matching ignores case, spacing and punctuation but is
/// otherwise exact, so "Robot Inspector" does not match "Lead Robot Inspector".
const RADIO_ROLES: &[(u8, &[&str])] = &[
    (1, &["Event Coordinator", "Event Manager"]),
    (1, &["Volunteer Coordinator"]),
    (
        1,
        &[
            "Event Assistant/Co-Coordinator",
            "Event Assistant",
            "Co-Coordinator",
            "Event Co-Coordinator",
        ],
    ),
    (
        1,
        &[
            "Pit Administration Supervisor",
            "Pit Admin Supervisor",
            "Pit Administration",
            "Pit Admin",
        ],
    ),
    (1, &["Judge Advisor Assistant"]),
    (
        1,
        &[
            "A/V Attendant",
            "Audio/Visual Attendant",
            "Audio Visual Attendant",
        ],
    ),
    (1, &["First Aid/EMT", "First Aid", "EMT"]),
    (2, &["Pit Queuing", "Pit Queuer", "Queuer"]),
    (2, &["Lead Queuer"]),
    (3, &["FIRST Technical Advisor", "FTA"]),
    (
        3,
        &[
            "FIRST Technical Advisor Assistant",
            "FIRST Technical Advisors Assistant",
            "FTAA",
        ],
    ),
    (3, &["Scorekeeper"]),
    (
        3,
        &["Control System Advisor", "Control Systems Advisor", "CSA"],
    ),
    (3, &["Lead Robot Inspector", "LRI"]),
];

fn normalize(role: &str) -> String {
    role.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// The radio channel for a volunteer whose roles (comma-separated when they
/// hold several) include a radio role, or None if they don't need a radio.
/// With several radio roles, the lowest channel wins.
pub fn radio_channel(roles: Option<&str>) -> Option<u8> {
    let roles: Vec<String> = roles?.split(',').map(normalize).collect();
    RADIO_ROLES
        .iter()
        .filter(|(_, names)| names.iter().any(|n| roles.contains(&normalize(n))))
        .map(|(channel, _)| *channel)
        .min()
}

#[cfg(test)]
mod tests {
    use super::radio_channel;

    #[test]
    fn radio_roles() {
        assert_eq!(radio_channel(Some("Volunteer Coordinator")), Some(1));
        assert_eq!(radio_channel(Some("Lead Queuer")), Some(2));
        assert_eq!(radio_channel(Some("Control System Advisor")), Some(3));
        assert_eq!(radio_channel(Some("FIRST Technical Advisor")), Some(3));
        assert_eq!(radio_channel(Some("A/V Attendant")), Some(1));
        assert_eq!(
            radio_channel(Some("Scorekeeper, Judge Advisor Assistant")),
            Some(1)
        );
        assert_eq!(radio_channel(Some("Queuer")), Some(2));
        assert_eq!(radio_channel(Some("Pit Administration")), Some(1));
        assert_eq!(radio_channel(Some("Event Manager")), Some(1));
    }

    #[test]
    fn other_roles_get_no_radio() {
        assert_eq!(radio_channel(None), None);
        assert_eq!(radio_channel(Some("Robot Inspector")), None);
        assert_eq!(radio_channel(Some("Judge Advisor")), None);
        assert_eq!(radio_channel(Some("Field Reset, Referee")), None);
    }
}

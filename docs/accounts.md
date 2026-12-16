# Accounts

The app has two kinds of account. Several people usually share one account at the check-in table.

| Account | Sees |
| --- | --- |
| **Volunteer** | Notes, Check-In and Name Badge Generator |
| **Admin** | Everything volunteers see, plus Users and Settings (Volunteer List, Role Abbreviations and Radio Allocation), and uploading sponsor logos |

## Built-in accounts

On first start, the app creates two accounts:

| Username | Password | Kind |
| --- | --- | --- |
| `volunteer` | `volunteer` | Volunteer |
| `admin` | `Admin123!` | Admin |

**Change both passwords before the event**, especially if other computers on the network can open the app. The Users page flags accounts still on their default password.

## Managing accounts

On the **Users** page, an admin can:

- add volunteer or admin accounts,
- change any account's password, which signs that account out everywhere else,
- delete accounts, except the one they're signed in with, so there's always at least one admin.

Passwords must be at least 8 characters. Usernames aren't case-sensitive, and passwords are.

## Signing in

A sign-in lasts 7 days on that browser, so a check-in computer stays signed in for the whole event. **Sign out** is at the bottom of the sidebar.

Passwords are stored as Argon2id hashes, and the session is an HttpOnly cookie.

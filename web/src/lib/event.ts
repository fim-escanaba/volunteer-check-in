/** Display name of the app, always for the current year, e.g. "2027 MIESC Volunteer Check-In". */
export function appName(now = new Date()): string {
  return `${now.getFullYear()} MIESC Volunteer Check-In`
}

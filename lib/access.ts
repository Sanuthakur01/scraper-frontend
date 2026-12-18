// Who may use the dashboard, and what each role may do (role-based access).
//
// People sign in with Clerk. Only users whose Clerk *public metadata* has one of ROLES may use the
// dashboard, e.g. { "role": "RESEARCH_TEAM" } (set by an admin in the Clerk dashboard: Users → the
// user → Metadata → Public). Anyone else who signs in sees "No access". Sign-ups are restricted in
// Clerk, so accounts are only created or invited there.

export const ROLES = ['SUPER_ADMIN', 'ADMIN', 'PLACEMENT_STAFF', 'RESEARCH_TEAM', 'STUDENT_MANAGEMENT', 'PRE_PLACEMENT_STAFF'] as const;
export type Role = (typeof ROLES)[number];

// Other spellings of a role that mean the same role (after case, spaces and hyphens are forgiven).
const ROLE_ALIASES = new Map<string, Role>([
  ['PREPLACEMENT_STAFF', 'PRE_PLACEMENT_STAFF'],
  ['PREEPLACEMENT_STAFF', 'PRE_PLACEMENT_STAFF'],
]);

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'Super admin',
  ADMIN: 'Admin',
  PLACEMENT_STAFF: 'Placement staff',
  RESEARCH_TEAM: 'Research team',
  STUDENT_MANAGEMENT: 'Student management',
  PRE_PLACEMENT_STAFF: 'Pre-placement staff',
};

// What a role may do:
// view allows Home. Other dashboard sections require their own permission.
//   edit-hr-details  - add or change a job's HR phone numbers, emails, students and notes
//   record-outcomes  - in the performance report: give an HR number or email to a student, and record how it went
//   view-ai-usage    - see how much each person uses IJF AI (admins)
//   add-jobs         - add a job opening the scraper missed, and remove one they added (admins: anyone's)
//   manage-interviews - the LMS's "Today's Interviews" (add and change the day's interviews; used by the LMS, not
//                      this dashboard: kept here so the two lists stay the same)
export type Permission = 'jobs-dashboard' | 'hot-feed' | 'performance' | 'all-sections' | 'view' | 'edit-hr-details' | 'record-outcomes' | 'view-ai-usage' | 'add-jobs' | 'manage-interviews';

export const PERMISSIONS: Record<Role, readonly Permission[]> = {
  SUPER_ADMIN: ['view', 'hot-feed', 'jobs-dashboard', 'performance', 'all-sections', 'edit-hr-details', 'record-outcomes', 'view-ai-usage', 'add-jobs', 'manage-interviews'],
  ADMIN: ['view', 'hot-feed', 'jobs-dashboard', 'performance', 'all-sections', 'edit-hr-details', 'record-outcomes', 'view-ai-usage', 'add-jobs', 'manage-interviews'],
  PLACEMENT_STAFF: ['view', 'hot-feed', 'jobs-dashboard', 'edit-hr-details', 'add-jobs', 'manage-interviews'],
  RESEARCH_TEAM: ['view', 'jobs-dashboard', 'performance', 'edit-hr-details', 'record-outcomes', 'add-jobs'],
  STUDENT_MANAGEMENT: ['view', 'hot-feed'],
  PRE_PLACEMENT_STAFF: ['view', 'hot-feed', 'manage-interviews'],
};

// The role written in a Clerk user's public metadata, as typed there (to show it on "No access").
export function rawRole(publicMetadata: unknown): string {
  if (!publicMetadata || typeof publicMetadata !== 'object') return '';
  const value = (publicMetadata as Record<string, unknown>).role;
  return typeof value === 'string' ? value.trim() : '';
}

// The user's role, or null when it is missing or not one of ROLES. Letter case, spaces and hyphens
// are forgiven: "research_team", "Research Team" and "RESEARCH-TEAM" all mean RESEARCH_TEAM; so are
// the other spellings in ROLE_ALIASES ("Preplacement staff" means PRE_PLACEMENT_STAFF).
export function roleFrom(publicMetadata: unknown): Role | null {
  const typed = rawRole(publicMetadata).toUpperCase().replace(/[\s-]+/g, '_');
  const role = ROLE_ALIASES.get(typed) ?? typed;
  return (ROLES as readonly string[]).includes(role) ? (role as Role) : null;
}

export const can = (role: Role | null, permission: Permission) => role !== null && PERMISSIONS[role].includes(permission);

export function canOpenPage(role: Role | null, path: string) {
  const page = path.replace(/\/+$/, '') || '/';
  if (page === '/') return can(role, 'view');
  if (page === '/dashboard') return can(role, 'jobs-dashboard');
  if (page === '/hot-feed') return can(role, 'hot-feed');
  if (page === '/performance') return can(role, 'performance');
  return can(role, 'all-sections');
}

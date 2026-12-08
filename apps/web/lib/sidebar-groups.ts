// The sidebar groups a user has closed, kept in this browser only for the current sign-in: every new login starts with all
// groups open (owner request 2026-12-04 "once close toggle next logout and next login display open toggle by default").

// Storage key for one sidebar (business-sidebar or console-sidebar).
export const closedSidebarGroupsKey = (sidebarId: string) => `hms.sidebar.closedGroups.${sidebarId}`;

// Forgets every closed group, so all groups are open again; called at log out and at sign-in.
export function forgetClosedSidebarGroups(): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith('hms.sidebar.closedGroups.')) window.localStorage.removeItem(key);
    }
  } catch {
    // Storage unavailable: nothing was remembered.
  }
}

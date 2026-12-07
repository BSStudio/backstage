export const NAV_LABELS = {
  "": "Kezdőlap",
  members: "Tagok",
  leadership: "Vezetőség",
  alumni: "Öregtagok",
  archived: "Archivált",
  "studio-leaders": "Stúdióvezetők",
  new: "Új tag",
  admin: "Admin",
  audit: "Audit napló",
  "sync-jobs": "Szinkronizáció",
  "google-group": "Google Group",
  "data-review": "Adategyeztetés",
  apps: "Alkalmazások",
  computers: "Számítógépek",
  "short-links": "Rövid linkek",
  "email-change": "Email cím",

  // Sidebar-specific contextual labels
  membersActive: "Aktív",
  adminApps: "Alkalmazások kezelése",
  adminShortLinks: "Rövid linkek kezelése",
} as const satisfies Record<string, string>;

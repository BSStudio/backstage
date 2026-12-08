import type { AuditAction } from "@/app/generated/prisma/client";

/** Hungarian labels for audit actions. */
export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  MEMBER_CREATED: "Létrehozás",
  MEMBER_UPDATED: "Módosítás",
  MEMBER_ARCHIVED: "Archiválás",
  MEMBER_REACTIVATED: "Újraaktiválás",
  STATUS_CHANGED: "Státusz módosítás",
  ROLE_ASSIGNED: "Pozíció hozzárendelés",
  ROLE_CHANGED: "Pozíció módosítás",
  ROLE_REMOVED: "Pozíció elvétel",
  AVATAR_UPLOADED: "Profilkép feltöltés",
  AVATAR_REMOVED: "Profilkép törlés",
  GOOGLE_GROUP_SYNCED: "Google Group beolvasás",
  WEBSITE_FULL_SYNC: "Teljes szinkronizálás",
  CARDDAV_TOKEN_CREATED: "CardDAV eszköz hozzáadás",
  CARDDAV_TOKEN_REVOKED: "CardDAV eszköz törlés",
  APP_LINK_CREATED: "Alkalmazás létrehozás",
  APP_LINK_UPDATED: "Alkalmazás módosítás",
  APP_LINK_DELETED: "Alkalmazás törlés",
  COMPUTER_CREATED: "Számítógép hozzáadás",
  COMPUTER_UPDATED: "Számítógép módosítás",
  COMPUTER_INSTALL_CODE_ISSUED: "Telepítőparancs kiadása",
  COMPUTER_DELETED: "Számítógép törlés",
  SHORT_LINK_CREATED: "Rövid link létrehozás",
  SHORT_LINK_UPDATED: "Rövid link módosítás",
  SHORT_LINK_DELETED: "Rövid link törlés",
  SHORT_LINK_FULL_SYNC: "Rövid linkek újrapublikálása",
  DATA_REVIEW_STARTED: "Adategyeztetés indítása",
  DATA_VALIDATED: "Adatok megerősítése",
};

/** Tailwind classes for audit action badges. */
export const AUDIT_ACTION_VARIANT: Record<AuditAction, string> = {
  MEMBER_CREATED: "bg-green-500/15 text-green-600 dark:text-green-400",
  MEMBER_UPDATED: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  MEMBER_ARCHIVED: "bg-red-500/15 text-red-600 dark:text-red-400",
  MEMBER_REACTIVATED:
    "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  STATUS_CHANGED: "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400",
  ROLE_ASSIGNED: "bg-purple-500/15 text-purple-600 dark:text-purple-400",
  ROLE_CHANGED: "bg-purple-500/15 text-purple-600 dark:text-purple-400",
  ROLE_REMOVED: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  AVATAR_UPLOADED: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
  AVATAR_REMOVED: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  GOOGLE_GROUP_SYNCED: "bg-gray-500/15 text-gray-600 dark:text-gray-400",
  WEBSITE_FULL_SYNC: "bg-gray-500/15 text-gray-600 dark:text-gray-400",
  CARDDAV_TOKEN_CREATED: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
  CARDDAV_TOKEN_REVOKED:
    "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  APP_LINK_CREATED: "bg-green-500/15 text-green-600 dark:text-green-400",
  APP_LINK_UPDATED: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  APP_LINK_DELETED: "bg-red-500/15 text-red-600 dark:text-red-400",
  COMPUTER_CREATED: "bg-green-500/15 text-green-600 dark:text-green-400",
  COMPUTER_UPDATED: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  COMPUTER_INSTALL_CODE_ISSUED:
    "bg-teal-500/15 text-teal-600 dark:text-teal-400",
  COMPUTER_DELETED: "bg-red-500/15 text-red-600 dark:text-red-400",
  SHORT_LINK_CREATED: "bg-green-500/15 text-green-600 dark:text-green-400",
  SHORT_LINK_UPDATED: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  SHORT_LINK_DELETED: "bg-red-500/15 text-red-600 dark:text-red-400",
  SHORT_LINK_FULL_SYNC: "bg-gray-500/15 text-gray-600 dark:text-gray-400",
  DATA_REVIEW_STARTED: "bg-gray-500/15 text-gray-600 dark:text-gray-400",
  DATA_VALIDATED: "bg-green-500/15 text-green-600 dark:text-green-400",
};

export type AuditDiffEntry =
  | { field: string; old: unknown; new: unknown }
  | { field: string; value: unknown };

/** Parse an audit log diff into structured entries. Returns null for non-diff objects. */
export function parseAuditDiff(
  diff: unknown,
): AuditDiffEntry[] | "created" | null {
  if (!diff || typeof diff !== "object") return null;
  const record = diff as Record<string, unknown>;
  // By shape, because a full sync's `created` is a count rather than a snapshot.
  if (typeof record.created === "object" && record.created !== null)
    return "created";
  return Object.entries(record).map(([field, val]) => {
    // A full sync states counts, and destructuring one would take the whole page down.
    if (!val || typeof val !== "object" || !("old" in val || "new" in val)) {
      return { field, value: val };
    }
    const { old: oldVal, new: newVal } = val as { old: unknown; new: unknown };
    return { field, old: oldVal, new: newVal };
  });
}

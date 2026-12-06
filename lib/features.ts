import {
  CalendarDays,
  LayoutGrid,
  type LucideIcon,
  Monitor,
  MonitorUp,
  ScrollText,
  Smartphone,
} from "lucide-react";
import { NAV_LABELS } from "@/lib/nav-labels";
import { canViewAdminArea } from "@/lib/permissions";
import type { UserRole } from "@/types";

/** The query that opens the guide, so any surface can link to it instead of sharing state. */
export const FEATURE_GUIDE_QUERY = "features";

export function featureGuideHref(
  pathname: string,
  search: string | URLSearchParams,
  open: boolean,
): string {
  const params = new URLSearchParams(search);
  if (open) params.set(FEATURE_GUIDE_QUERY, "1");
  else params.delete(FEATURE_GUIDE_QUERY);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export interface FeatureHighlight {
  key: string;
  icon: LucideIcon;
  title: string;
  description: string;
  href: string;
  linkLabel: string;
}

export interface FeatureContext {
  memberId: string;
  role: UserRole;
  /** False drops the `.rdp` download from `/computers`, leaving nothing to point at. */
  rdpConfigured: boolean;
  /** False drops the calendar from the dashboard. */
  calendarConfigured: boolean;
}

// None of these is on the page a member lands on. One this deployment lacks is left out, as
// `/computers` drops its `.rdp` button.
export function featureHighlights({
  memberId,
  role,
  rdpConfigured,
  calendarConfigured,
}: FeatureContext): FeatureHighlight[] {
  const highlights: FeatureHighlight[] = [
    {
      key: "carddav",
      icon: Smartphone,
      title: "Kontaktok a telefonodon",
      description:
        "A tagok elérhetőségei a telefonod névjegyei között, mindig naprakészen.",
      href: `/members/${memberId}`,
      linkLabel: "Profilom",
    },
    {
      key: "computers",
      icon: Monitor,
      title: "Szabad vágógépek",
      description:
        "Melyiknél ül valaki éppen, és melyik szabad, mielőtt lemész.",
      href: "/computers",
      linkLabel: NAV_LABELS.computers,
    },
  ];

  if (rdpConfigured) {
    highlights.push({
      key: "rdp",
      icon: MonitorUp,
      title: "Távoli belépés a vágógépre",
      description:
        "Egy .rdp fájl a nevedre kitöltve — a jelszót a belépésnél kéri, nem a fájlból.",
      href: "/computers",
      linkLabel: NAV_LABELS.computers,
    });
  }

  if (calendarConfigured) {
    highlights.push({
      key: "calendar",
      icon: CalendarDays,
      title: "A stúdió naptára",
      description:
        "Forgatások, események és foglalások, a kezdőlapon a következő hetekre.",
      href: "/",
      linkLabel: NAV_LABELS[""],
    });
  }

  highlights.push({
    key: "apps",
    icon: LayoutGrid,
    title: "Alkalmazások és linkek",
    description:
      "Minden, ami a stúdiós munkához kell: alkalmazások, megosztott mappák, hasznos oldalak.",
    href: "/apps",
    linkLabel: NAV_LABELS.apps,
  });

  if (canViewAdminArea(role)) {
    highlights.push({
      key: "admin",
      icon: ScrollText,
      title: "Admin felületek",
      description:
        "Audit napló, szinkronizáció, a levelezőlista egyeztetése, adategyeztetés, az alkalmazások és a rövid linkek kezelése.",
      href: "/admin/audit",
      linkLabel: NAV_LABELS.admin,
    });
  }

  return highlights;
}

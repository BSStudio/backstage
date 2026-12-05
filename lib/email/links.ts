import type { CatalogueEntry } from "./components";

// Hardcoded rather than read from the AppLink rows /apps renders: a letter should say the
// same thing to everyone, whatever an admin reordered or hid that week.
const STUDIO_LINKS: CatalogueEntry[] = [
  { icon: "🌐", name: "BSS Web", url: "https://bsstudio.hu" },
  { icon: "📝", name: "BSS Wiki", url: "https://wiki.bsstudio.hu" },
  { icon: "🔑", name: "Autentik", url: "https://login.bsstudio.hu" },
  { icon: "📋", name: "Planka", url: "https://planka.bsstudio.hu" },
  { icon: "✉️", name: "Felkérések", url: "https://felkeres.bsstudio.hu" },
  { icon: "💬", name: "Mattermost", url: "https://mattermost.bsstudio.hu" },
  { icon: "📺", name: "Adásweb", url: "https://adasweb.bsstudio.hu" },
];

export const MATTERMOST_URL = "https://mattermost.bsstudio.hu";
export const PEK_URL = "https://pek.sch.bme.hu";

// Each semester's sign-up poll lives elsewhere; leadership retargets this slug on
// /admin/short-links rather than the letter changing.
export const ONBOARDING_SIGNUP_URL = "https://bsstudio.hu/s/it-gyorstalpalo";

export function studioCatalogue(portalUrl: string): CatalogueEntry[] {
  return [...STUDIO_LINKS, { icon: "🎬", name: "Backstage", url: portalUrl }];
}

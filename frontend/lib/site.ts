// Project credits and links shown in the footer and on /about. Translatable text lives in /locales/*.json.
import type { TKey } from "@/lib/i18n";

export const site = {
  name: "SENTRIX",
  institutionKey: "site_institution" as TKey,
  descriptionKey: "site_description" as TKey,
  // built alone (see /about)
  author: { name: "Kanishkar S", initials: "KS", roleKey: "role_author" as TKey, id: "RA2411026050169" },
  faculty: {
    name: "Dr. Sudharshan",
    initials: "DS",
    titleKey: "faculty_title" as TKey,
    departmentKey: "faculty_department" as TKey,
  },
  // Set to the repository URL once it exists; until then the footer shows "GitHub (coming soon)".
  github: "",
  year: 2026,
};

// Edit this file to put your own project, team and faculty details on the landing page.
// Translatable text (institution, course, roles, titles) lives in /locales/*.json under the keys below.
import type { TKey } from "@/lib/i18n";

export const site = {
  name: "SENTRIX",
  institutionKey: "site_institution" as TKey,
  courseKey: "site_course" as TKey,
  descriptionKey: "site_description" as TKey,
  team: [
    { name: "Kanishkar S", roleKey: "role_ml" as TKey, id: "RA2411026050169" },
    { name: "Gurusaran", roleKey: "role_frontend" as TKey, id: "RA2411026050170" },
    { name: "Prabakaran S", roleKey: "role_data" as TKey, id: "RA2411026050151" },
  ],
  faculty: {
    name: "Dr. Sudharshan",
    titleKey: "faculty_title" as TKey,
    departmentKey: "faculty_department" as TKey,
  },
  // Set to the repository URL once it exists; the footer hides the GitHub link while this is empty.
  github: "",
};

import type { Credential, Tool } from "../../lib/types";

/* Plain data shared by the website and the admin (no React / i18n imports, so the admin bundle stays small). */

/** Used until the admin edits the list (settings.tools). Names only: no third-party logos are bundled. */
export const DEFAULT_TOOLS: Tool[] = [
  { name: "Adobe Photoshop", short: "Ps", category: "Design" },
  { name: "Adobe Illustrator", short: "Ai", category: "Design" },
  { name: "Adobe InDesign", short: "Id", category: "Design" },
  { name: "Adobe Premiere Pro", short: "Pr", category: "Video" },
  { name: "Adobe After Effects", short: "Ae", category: "Motion" },
  { name: "Adobe Lightroom", short: "Lr", category: "Photo" },
  { name: "Adobe Audition", short: "Au", category: "Audio" },
  { name: "Cinema 4D", short: "C4D", category: "3D" },
  { name: "Blender", short: "Bl", category: "3D" },
  { name: "3ds Max", short: "3ds", category: "3D" },
];

export const DEFAULT_CCM: Credential = {
  enabled: true,
  authority: "Centre Cinématographique Marocain (CCM)",
  city: "Rabat",
  number: "",
  year: "",
  document: "",
};

/** Short label for a tool tile: the configured one, or initials without the "Adobe" prefix. */
export function toolMonogram(tool: Tool) {
  if (tool.short) return tool.short.slice(0, 4);
  const words = tool.name.replace(/^adobe\s+/i, "").split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2);
  return words.map((w) => w[0]).join("").slice(0, 3);
}

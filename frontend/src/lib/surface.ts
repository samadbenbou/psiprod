/** Which application of the site an address opens. The path wins over the host name, so /calendar also works on mail.psiprod.com. */
export type Surface = "app" | "mail" | "calendar" | "booking" | "admin" | "doc" | "site";

export function surfaceOf(host: string, path: string): Surface {
  const first = path.split("/")[1] || "";
  const name = host.toLowerCase();
  if (first === "app") return "app";
  if (first === "calendar") return "calendar";
  if (first === "book" || first === "booking" || first === "rsvp") return "booking";
  if (first === "mail" || first === "webmail" || name.startsWith("mail.")) return "mail";
  if (name.startsWith("calendar.")) return "calendar";
  if (first === "admin") return "admin";
  if (first === "doc") return "doc";
  return "site";
}

export const surface = surfaceOf(window.location.hostname, window.location.pathname);

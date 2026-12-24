/**
 * Pages that take the whole screen on phones, with only a way back: the settings of Mail, Calendar and Tasks, and
 * "My account" of the admin. The top bar and the tab bar of the app are not shown there.
 */
export const isPhoneSettings = (path: string) => /^(\/(mail|webmail))?\/settings(\/|$)/.test(path) || /^\/admin\/account\/?$/.test(path);

let before: string | null = null;

/** Remembers the page on screen, for the way back from the settings. */
export function keepPage({ pathname, search }: { pathname: string; search: string }) {
  if (!isPhoneSettings(pathname)) before = pathname + search;
}

/** The page the settings were opened from. */
export const pageBefore = (otherwise: string) => before ?? otherwise;

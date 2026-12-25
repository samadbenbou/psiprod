/**
 * The PSIPROD mobile app (mobile/, Capacitor) opens /app: the admin, Mail and Calendar with a tab bar.
 * /app can also be added to the home screen of a phone from the browser.
 */
type Bridge = { isNativePlatform?: () => boolean };

/** Inside the installed iPhone / Android app. */
export const isNative = !!(window as unknown as { Capacitor?: Bridge }).Capacitor?.isNativePlatform?.();

const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** The page runs as an app: installed, added to the home screen, or opened at /app. */
export const inApp = isNative || standalone || window.location.pathname.split("/")[1] === "app";

/** Another website never opens in this window: it goes to the browser, which cannot come back here. True in the Mac app (mac/) too. */
export const opensOutside = inApp || navigator.userAgent.includes("PSIPROD-Mac");

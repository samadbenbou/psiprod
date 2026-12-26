import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { readThemePref } from "../admin/theme";
import { ApiError, api } from "../lib/api";
import { inApp } from "../lib/app-mode";
import { syncPush } from "../lib/push";
import { SIGNED_OUT, appSignIn, signOut } from "../lib/sign-in";
import { useSplash } from "../lib/splash";
import { swipeAway } from "../lib/swipe-away";
import { cn } from "../lib/utils";
import { LogoMark } from "../components/Logo";
import { I } from "./icons";
import { LangProvider, type Lang } from "./lang";
import { Login } from "./Login";
import { useMyPhotoChange } from "../lib/my-photo";
import { PhotosCtx } from "./photos";
import { useSuiteTheme, type Theme } from "./theme";

export type SuiteApp = "mail" | "calendar";
export type SuiteUser = { id: number; email: string; display_name: string; role?: string };
export type SuiteSettings = {
  layout: "row" | "column";
  language: Lang;
  theme: Theme;
  conversation_view: boolean;
  always_bcc: string;
  ai_tone: "professional" | "friendly" | "formal" | "concise";
  ai_instructions: string;
};
export type TwoFactor = { enabled: boolean; recovery_left: number };

type Suite = {
  app: SuiteApp;
  user: SuiteUser;
  settings: SuiteSettings;
  twoFactor: TwoFactor;
  setTwoFactor: (v: TwoFactor) => void;
  /** Saves preferences (and `display_name`) for this account. Throws ApiError. */
  saveSettings: (patch: Partial<SuiteSettings> & { display_name?: string }) => Promise<void>;
  /** Same as api(), and returns to the sign-in screen when the session has ended. */
  call: <T>(path: string, options?: { method?: string; json?: unknown }) => Promise<T>;
  toast: (text: string, tone?: "ok" | "err") => void;
  logout: () => Promise<void>;
};

const Ctx = createContext<Suite | null>(null);

export function useSuite() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSuite must be used inside <SuiteGate>");
  return v;
}

/** The mobile app has one language for the admin, Mail and Calendar. */
const LANG_KEY = inApp ? "psi_admin_lang" : "psi_webmail_lang";
function storedLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "en" || v === "fr" || v === "ar") return v;
  } catch {}
  return inApp ? "fr" : "en";
}

/** In the mobile app, language and theme are those of the phone's app, not the ones saved for the mailbox. */
function onDevice(saved: SuiteSettings, patch: Partial<SuiteSettings> = {}): SuiteSettings {
  if (!inApp) return saved;
  return { ...saved, language: patch.language ?? storedLang(), theme: patch.theme ?? readThemePref() };
}

type Account = { user: SuiteUser; settings: SuiteSettings; two_factor: TwoFactor; photos: Record<string, string> };

const NO_PHOTOS: Record<string, string> = {};

/** The signed-in account, kept in memory so that switching between Mail and Calendar shows no loading screen. */
let known: Account | null = null;
window.addEventListener(SIGNED_OUT, () => void (known = null));

/** Shared shell of Mail and Calendar: session, sign-in (with 2FA), language, theme and preferences. */
export function SuiteGate({ app, children }: { app: SuiteApp; children: ReactNode }) {
  const { theme, setTheme } = useSuiteTheme();
  const { pathname, search } = useLocation();
  const [account, setAccount] = useState<Account | null | undefined>(known ?? undefined);
  useEffect(() => {
    if (account !== undefined) known = account;
  }, [account]);
  const [expired, setExpired] = useState(false);
  const [lang, setLang] = useState<Lang>(storedLang);
  const [message, setMessage] = useState<{ id: number; tone: "ok" | "err"; text: string } | null>(null);
  const timer = useRef(0);

  const load = useCallback(
    async (user?: SuiteUser) => {
      try {
        const u = user ?? (await api<{ user: SuiteUser }>("mail/me")).user;
        const r = await api<Omit<Account, "user">>("mail/settings");
        const settings = onDevice(r.settings);
        setAccount({ user: u, ...r, settings });
        setLang(settings.language);
        setTheme(settings.theme);
      } catch (e) {
        // A network error keeps the account already shown.
        if (!known || (e instanceof ApiError && e.status === 401)) setAccount(null);
      }
    },
    [setTheme],
  );
  useEffect(() => void load(), [load]);
  // The colleagues and "me" with the new picture.
  useMyPhotoChange(() => void load());
  useSplash(account !== undefined);

  const signedIn = account?.user.id;
  useEffect(() => {
    if (signedIn) void syncPush().catch(() => {});
  }, [signedIn]);

  // The mail app writes its own title, with the unread count.
  useEffect(() => {
    if (app === "calendar") document.title = "PSIPROD Calendar";
  }, [app]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {}
  }, [lang]);

  const call = useCallback(async <T,>(path: string, options?: { method?: string; json?: unknown }): Promise<T> => {
    try {
      return await api<T>(path, options);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setExpired(true);
        setAccount(null);
      }
      throw e;
    }
  }, []);

  const toast = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    setMessage({ id: Date.now(), tone, text });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(null), 4000);
  }, []);

  const saveSettings = useCallback<Suite["saveSettings"]>(
    async (patch) => {
      const r = await call<{ settings: SuiteSettings; user: SuiteUser }>("mail/settings", { method: "PATCH", json: patch });
      const settings = onDevice(r.settings, patch);
      setAccount((a) => a && { ...a, user: r.user, settings });
      setLang(settings.language);
      setTheme(settings.theme);
    },
    [call, setTheme],
  );

  const value = useMemo<Suite | null>(
    () =>
      account
        ? {
            app,
            user: account.user,
            settings: account.settings,
            twoFactor: account.two_factor,
            setTwoFactor: (v) => setAccount((a) => a && { ...a, two_factor: v }),
            saveSettings,
            call,
            toast,
            logout: async () => {
              await signOut("mail").catch(() => {});
              setExpired(false);
              setAccount(null);
            },
          }
        : null,
    [account, app, saveSettings, call, toast],
  );

  if (account === undefined) {
    return (
      <div className="grid min-h-dvh place-items-center bg-canvas">
        <LogoMark className="h-12 w-12 animate-pulse" />
      </div>
    );
  }
  if (!value && inApp) return <Navigate to={appSignIn("mail", pathname + search)} replace />;
  return (
    <LangProvider value={lang}>
      {!value ? (
        <Login
          app={app}
          expired={expired}
          theme={theme}
          onTheme={setTheme}
          onLogin={(u) => {
            setExpired(false);
            return load(u);
          }}
        />
      ) : (
        <Ctx.Provider value={value}>
          <PhotosCtx.Provider value={account?.photos ?? NO_PHOTOS}>{children}</PhotosCtx.Provider>
          {message && (
            <div className="pointer-events-none fixed inset-x-0 top-3 z-[200] flex justify-center px-4">
              <div key={message.id} role="status" {...swipeAway(() => setMessage((m) => (m?.id === message.id ? null : m)), { tap: true })} className={cn("toast-in pointer-events-auto flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-white shadow-xl", message.tone === "ok" ? "bg-[#2f3036]" : "bg-[#c02626]")}>
                <I n={message.tone === "ok" ? "check" : "alert"} className="h-4 w-4 shrink-0" />
                {message.text}
              </div>
            </div>
          )}
        </Ctx.Provider>
      )}
    </LangProvider>
  );
}

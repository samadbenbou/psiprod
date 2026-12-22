import { useEffect, useState, type ReactNode } from "react";
import { LogoMark } from "../components/Logo";
import { LANG_LABELS, LangProvider, LOCALES, type Lang } from "../suite/lang";
import { DAY, fmt, hm, startOfDay, toWall, zoneName } from "./time";

const KEY = "psi_booking_lang";
const isLang = (v: unknown): v is Lang => v === "en" || v === "fr" || v === "ar";

/** Language of a visitor: the link (?lang=fr), then the last choice, then the browser. */
export function visitorLang(): Lang {
  const asked = new URLSearchParams(window.location.search).get("lang");
  if (isLang(asked)) return asked;
  try {
    const v = localStorage.getItem(KEY);
    if (isLang(v)) return v;
  } catch {}
  const b = navigator.languages.map((l) => l.slice(0, 2).toLowerCase()).find(isLang);
  return b ?? "en";
}

/** Pages opened by clients, without an account: booking link, own booking, answer to an invitation. */
export function PublicFrame({ children, preferred }: { children: ReactNode; preferred?: Lang }) {
  const [lang, setLang] = useState<Lang>(visitorLang);
  const [chosen, setChosen] = useState(false);
  useEffect(() => {
    if (preferred && !chosen) setLang(preferred);
  }, [preferred, chosen]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  useEffect(() => {
    const html = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => html.classList.toggle("admin-dark", media.matches);
    html.classList.add("webmail-mode");
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  return (
    <LangProvider value={lang}>
      <div className="flex min-h-dvh flex-col bg-canvas text-fg">
        <header className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <a href="https://psiprod.com" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <LogoMark className="h-8 w-8" />
            PSIPROD
          </a>
          <select
            aria-label="Language / Langue / اللغة"
            value={lang}
            onChange={(e) => {
              const v = e.target.value as Lang;
              setChosen(true);
              setLang(v);
              try {
                localStorage.setItem(KEY, v);
              } catch {}
            }}
            className="h-9 cursor-pointer rounded-full border border-fg/[0.14] bg-canvas px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {Object.entries(LANG_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </header>
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-12 sm:px-6">{children}</main>
      </div>
    </LangProvider>
  );
}

/** "Tuesday 5 January 2027, 10:00 – 10:30 (Casablanca)"; all-day events only have dates (end excluded). */
export function whenText(v: { start: string; end: string; all_day?: boolean }, tz: string, lang: Lang) {
  const day = (w: number) => fmt(w, LOCALES[lang], { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (v.all_day) {
    const a = Date.parse(`${v.start}T00:00:00Z`);
    const b = Date.parse(`${v.end}T00:00:00Z`) - DAY;
    return b > a ? `${day(a)} – ${day(b)}` : day(a);
  }
  const a = toWall(Date.parse(v.start), tz);
  const b = toWall(Date.parse(v.end), tz);
  const to = startOfDay(a) === startOfDay(b) ? hm(b) : `${day(b)}, ${hm(b)}`;
  return `${day(a)}, ${hm(a)} – ${to} (${zoneName(tz)})`;
}

import { useState, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { LogoMark } from "../components/Logo";
import { I } from "./icons";
import { LANG_LABELS, type Lang } from "./lang";
import { useSuite, type SuiteApp } from "./session";
import { useSuiteT } from "./strings";
import type { Theme } from "./theme";
import { Avatar, IconButton, Toggle, useDismiss } from "./ui";

export type SuiteView = SuiteApp | "contacts";
const HREF: Record<SuiteView, string> = { mail: "/mail", calendar: "/calendar", contacts: "/mail/contacts" };
const VIEWS: { id: SuiteView; label: string; icon: string }[] = [
  { id: "mail", label: "Mail", icon: "mail" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
  { id: "contacts", label: "Contacts", icon: "users" },
];

/**
 * Page frame of Mail and Calendar. `sidebar` and `header` are usually <SuiteSidebar> and <SuiteHeader>;
 * on phones the sidebar slides in from the menu button of the header.
 */
export function SuiteShell({ sidebar, header, children }: { sidebar: (close: () => void) => ReactNode; header: (openMenu: () => void) => ReactNode; children: ReactNode }) {
  const t = useSuiteT();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-fg">
      {open && <button type="button" aria-label={t("Close")} className="fixed inset-0 z-40 bg-black/55 md:hidden" onClick={() => setOpen(false)} />}
      <aside className={cn("z-40 w-64 shrink-0 flex-col overflow-y-auto border-e border-fg/[0.08] bg-canvas md:flex", open ? "fixed inset-y-0 start-0 flex" : "hidden")}>{sidebar(() => setOpen(false))}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {header(() => setOpen(true))}
        {children}
      </div>
    </div>
  );
}

/** Logo, main button, app content (`children`), the Mail / Calendar / Contacts switcher and an optional `footer`. */
export function SuiteSidebar({
  view,
  cta,
  children,
  footer,
  onView,
}: {
  view: SuiteView;
  cta: { label: string; icon: string; onClick: () => void };
  children?: ReactNode;
  footer?: ReactNode;
  /** Return true when the app shows this view itself, without loading another page. */
  onView?: (v: SuiteView) => boolean;
}) {
  const t = useSuiteT();
  const { app } = useSuite();
  return (
    <>
      <div className="flex h-16 shrink-0 items-center gap-2.5 px-4">
        <LogoMark className="h-8 w-8" />
        <p className="text-[15px] font-semibold tracking-tight">
          PSIPROD <span className="mx-1 font-normal text-fg/30">|</span> <span className="font-normal">{t(app === "mail" ? "Mail" : "Calendar")}</span>
        </p>
      </div>
      <div className="px-3 pb-3 pt-1">
        <button type="button" onClick={cta.onClick} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-white transition-colors hover:bg-brand-600">
          <I n={cta.icon} />
          {cta.label}
        </button>
      </div>
      <div className="flex-1 px-3">{children}</div>
      {footer && <div className="p-3">{footer}</div>}
      <nav className="sticky bottom-0 grid grid-cols-3 gap-1 border-t border-fg/[0.08] bg-canvas p-2" aria-label={t("Applications")}>
        {VIEWS.map((v) => (
          <a
            key={v.id}
            href={HREF[v.id]}
            aria-current={view === v.id ? "page" : undefined}
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && (view === v.id || onView?.(v.id))) e.preventDefault();
            }}
            className={cn("flex flex-col items-center gap-1 rounded-lg py-2 text-[11px] font-medium transition-colors", view === v.id ? "bg-fg/[0.08] text-fg" : "text-fg/60 hover:bg-fg/[0.05] hover:text-fg")}
          >
            <I n={v.icon} />
            {t(v.label)}
          </a>
        ))}
      </nav>
    </>
  );
}

/** One line of the sidebar (folder, calendar…). */
export function SidebarItem({ icon, label, active, count, highlight, onClick, children }: { icon: string; label: string; active?: boolean; count?: number; highlight?: boolean; onClick: () => void; children?: ReactNode }) {
  return (
    <div className={cn("group flex h-10 items-center rounded-lg transition-colors", active ? "bg-fg/[0.1]" : "hover:bg-fg/[0.05]")}>
      <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} className="flex h-full min-w-0 flex-1 items-center gap-3 ps-3 text-sm">
        <I n={icon} className="h-[18px] w-[18px] shrink-0 text-fg/75" />
        <span className="flex-1 truncate text-start">{label}</span>
        {!!count && <span className={cn("me-2 text-xs font-semibold tabular-nums", highlight ? "rounded-full bg-brand px-1.5 py-0.5 text-white" : "text-fg/60")}>{count > 999 ? "999+" : count}</span>}
      </button>
      {children}
    </div>
  );
}

/** Title, center slot (search), extra buttons, quick settings, Ask AI and the profile menu. */
export function SuiteHeader({ title, onMenu, children, actions, settings, onAskAi }: { title: ReactNode; onMenu: () => void; children?: ReactNode; actions?: ReactNode; settings: QuickSettingsProps; onAskAi?: () => void }) {
  const t = useSuiteT();
  return (
    <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-2 gap-y-2 px-3 py-2 md:flex-nowrap md:px-5">
      <IconButton icon="menu" label={t("Menu")} onClick={onMenu} className="md:hidden" />
      <div className="min-w-0 flex-1 truncate text-lg font-semibold md:flex-none lg:min-w-40">{title}</div>
      {children && <div className="order-last flex w-full min-w-0 justify-center md:order-none md:w-auto md:flex-1">{children}</div>}
      <div className={cn("flex shrink-0 items-center gap-1.5", !children && "md:ms-auto")}>
        {actions}
        <QuickSettings {...settings} />
        {onAskAi && (
          <button type="button" onClick={onAskAi} aria-label={t("Ask AI")} className="flex h-9 items-center gap-2 rounded-full border border-brand px-2.5 text-sm font-semibold transition-colors hover:bg-brand/15 lg:px-3.5">
            <I n="sparkles" className="h-4 w-4 text-brand-600" />
            <span className="hidden lg:inline">{t("Ask AI")}</span>
          </button>
        )}
        <ProfileMenu onSettings={settings.onAllSettings} />
      </div>
    </header>
  );
}

export type QuickSettingsProps = {
  onAllSettings: () => void;
  onConnect: () => void;
  onAi: () => void;
  /** Settings of the app itself, shown first (mail layout, calendar week start…). */
  children?: ReactNode;
};

export function QuickSettings({ onAllSettings, onConnect, onAi, children }: QuickSettingsProps) {
  const t = useSuiteT();
  const { settings, saveSettings, toast } = useSuite();
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const save = (patch: Parameters<typeof saveSettings>[0]) => saveSettings(patch).catch(() => toast(t("Network error. Check your connection and try again."), "err"));
  const go = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div ref={ref} className="relative">
      <IconButton icon="settings" label={t("Quick settings")} aria-expanded={open} onClick={() => setOpen(!open)} className={cn("rounded-full border border-fg/[0.12]", open && "bg-fg/[0.08] text-fg")} />
      {open && (
        <div className="fixed inset-x-3 top-16 z-40 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-fg/[0.12] bg-raised p-2 shadow-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-11 sm:w-80">
          <QuickLink icon="settings" label={t("All settings")} onClick={go(onAllSettings)} />
          <Divider />
          {children && (
            <>
              {children}
              <Divider />
            </>
          )}
          <QuickRow icon="contrast" label={t("Theme")}>
            <QuickSelect label={t("Theme")} value={settings.theme} onChange={(v) => void save({ theme: v as Theme })} options={[["system", t("System")], ["dark", t("Dark")], ["light", t("Light")]]} />
          </QuickRow>
          <QuickRow icon="language" label={t("Language")}>
            <QuickSelect label={t("Language")} value={settings.language} onChange={(v) => void save({ language: v as Lang })} options={Object.entries(LANG_LABELS)} />
          </QuickRow>
          <Divider />
          <QuickLink icon="devices" label={t("Connect apps & devices")} onClick={go(onConnect)} />
          <QuickLink icon="sparkles" label={t("AI personalization")} onClick={go(onAi)} />
        </div>
      )}
    </div>
  );
}

const Divider = () => <div className="mx-3 my-1.5 border-t border-fg/[0.1]" />;

export function QuickRow({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  return (
    <div className="flex h-11 items-center gap-3 px-3 text-sm">
      <I n={icon} className="h-[18px] w-[18px] shrink-0 text-fg/75" />
      <span className="flex-1">{label}</span>
      {children}
    </div>
  );
}

export function QuickToggle({ icon, label, checked, onChange }: { icon: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <QuickRow icon={icon} label={label}>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </QuickRow>
  );
}

function QuickSelect({ label, value, options, onChange }: { label: string; value: string; options: string[][]; onChange: (v: string) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-8 cursor-pointer rounded-lg bg-raised px-1 text-sm font-medium text-brand-600 outline-none focus-visible:ring-2 focus-visible:ring-brand">
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

function QuickLink({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-start text-sm hover:bg-fg/[0.06]">
      <I n={icon} className="h-[18px] w-[18px] shrink-0 text-fg/75" />
      {label}
    </button>
  );
}

function ProfileMenu({ onSettings }: { onSettings: () => void }) {
  const t = useSuiteT();
  const { user, logout } = useSuite();
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-label={t("Account")} aria-expanded={open} className="block rounded-full focus-visible:ring-2 focus-visible:ring-brand">
        <Avatar email={user.email} className="h-9 w-9 text-sm" />
      </button>
      {open && (
        <div className="absolute end-0 top-11 z-40 w-64 rounded-2xl border border-fg/[0.12] bg-raised p-2 shadow-2xl">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">{user.display_name || user.email}</p>
            <p className="truncate text-xs text-fg/60" dir="ltr">{user.email}</p>
          </div>
          <Divider />
          <QuickLink icon="settings" label={t("All settings")} onClick={() => (setOpen(false), onSettings())} />
          <QuickLink icon="logout" label={t("Sign out")} onClick={() => void logout()} />
        </div>
      )}
    </div>
  );
}

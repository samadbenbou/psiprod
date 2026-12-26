import { addPasskey, passkeyCancelled, passkeysNeedUpdate, passkeysSupported } from "../admin/webauthn";
import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from "react";
import { SettingsMenu } from "../components/SettingsMenu";
import { cn } from "../lib/utils";
import { qrSvgPath } from "../admin/qr";
import { I } from "../suite/icons";
import { MyPhoto } from "../components/MyPhoto";
import { LANG_LABELS, useLang, type Lang } from "../suite/lang";
import { useSuite, type SuiteSettings } from "../suite/session";
import { UserAvatar, useOwnPhoto, useWide } from "../suite/SuiteShell";
import { useSuiteT } from "../suite/strings";
import type { Theme } from "../suite/theme";
import { Button, Field, Input, Modal, Notice, Spinner, Toggle, cardCls, fieldCls } from "../suite/ui";
import { errorText } from "./errors";
import { EMAIL_RE } from "./format";
import { disablePush, enablePush, pushEnabled, pushSupport } from "../lib/push";
import { RichEditor } from "./RichEditor";
import { isEmptyHtml } from "./sanitize";
import { inApp } from "../lib/app-mode";
import { AboutApp } from "../mobile/AboutApp";
import { useT } from "./strings";
import type { Signature } from "./types";

const CalendarSettings = lazy(() => import("../calendar/Settings").then((m) => ({ default: m.CalendarSettings })));
const TaskSettings = lazy(() => import("../calendar/Settings").then((m) => ({ default: m.TaskSettings })));

/** Title and color of each group, with its sections: id, label, icon. */
const GROUPS: { title: string; items: [id: string, label: string, icon: string][] }[] = [
  { title: "Account", items: [["identity", "Sender name and Bcc", "user"]] },
  { title: "Notifications", items: [["notifications", "Notifications", "bell"]] },
  { title: "Apps", items: [["calendar", "Calendar", "calendar"], ["tasks", "Tasks", "check"], ["connect", "Connect apps & devices", "devices"]] },
  { title: "Display", items: [["general", "Theme and language", "globe"], ["layout", "Layout", "columns"]] },
  { title: "Writing", items: [["signatures", "Signatures", "pencil"]] },
  { title: "Security", items: [["security", "Password and 2FA", "shield"]] },
];
const IDS = GROUPS.flatMap((g) => g.items.map(([id]) => id));

/** The sections in groups. On phones the first line shows whose mailbox it is. */
function Menu({ side, current }: { side?: boolean; current?: string | null }) {
  const t = useT();
  const suite = useSuiteT();
  const { user, settings, logout } = useSuite();
  const name = user.display_name || user.email.split("@")[0];
  const theme = { system: "System", dark: "Dark", light: "Light" }[settings.theme];
  const hints: Record<string, string> = {
    identity: user.email,
    general: `${t(theme)} · ${LANG_LABELS[settings.language]}`,
    layout: t(settings.layout === "row" ? "Row" : "Column"),
    connect: t("Google Meet and Google Calendar"),
  };
  return (
    <SettingsMenu
      side={side}
      label={t("Settings")}
      current={current}
      groups={[...GROUPS.map((g) => ({
        title: t(g.title),
        items: g.items.map(([id, label, icon]) => ({
          key: id,
          to: `/mail/settings/${id}`,
          icon,
          title: id === "identity" && !side ? name : t(label),
          hint: side ? undefined : hints[id],
          picture: id === "identity" && !side ? <UserAvatar name={name} className="h-9 w-9 rounded-full text-sm" /> : undefined,
        })),
      })), { title: "", items: [{ key: "logout", icon: "logout", title: suite("Sign out"), danger: true, onClick: () => void logout() }] }]}
    />
  );
}

export function SettingsPage({ section, signatures, onSignatures }: { section?: string; signatures: Signature[] | null; onSignatures: () => Promise<void> }) {
  const t = useT();
  const wide = useWide();
  const picked = IDS.find((id) => id === section);
  // Phones open on the menu, then show one section at a time. Computers always show a section beside the menu.
  const current = picked ?? (wide ? "general" : null);
  return (
    <div className="flex min-h-0 flex-1 gap-6 lg:px-10" data-no-pull="">
      {wide && <div className="w-64 shrink-0 overflow-y-auto pb-8 [scrollbar-width:none]"><Menu side current={current} /></div>}
      <div key={current} className="min-h-0 min-w-0 flex-1 overflow-y-auto pb-8 max-lg:px-4 max-lg:pt-2">
        <div className="mx-auto max-w-3xl space-y-5 lg:mx-0">
          {!current && (
            <>
              <h1 className="px-1 pb-2 text-[32px] font-bold leading-10 tracking-tight">{t("Settings")}</h1>
              <div className="pb-2"><Picture /></div>
              <Menu />
            </>
          )}
          {current === "general" && <General />}
          {current === "layout" && <Layout />}
          <Suspense fallback={<Spinner />}>
            {current === "calendar" && <CalendarSettings />}
            {current === "tasks" && <TaskSettings />}
          </Suspense>
          {current === "identity" && <Identity />}
          {current === "signatures" && <Signatures items={signatures} reload={onSignatures} />}
          {current === "security" && <Security />}
          {current === "notifications" && <Notifications />}
          {current === "connect" && <Connect />}
        </div>
      </div>
    </div>
  );
}

function Card({ title, text, children, action, icon }: { title: string; text?: string; children?: ReactNode; action?: ReactNode; icon?: string }) {
  return (
    <section className={cn(cardCls, "p-5 sm:p-6")}>
      <div className="flex flex-wrap items-center gap-4">
        {icon && <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fg/[0.05] text-fg/60"><I n={icon} /></span>}
        <div className="min-w-48 flex-1">
          <h2 className="font-semibold">{title}</h2>
          {text && <p className="mt-0.5 text-sm text-fg/65">{text}</p>}
        </div>
        {action}
      </div>
      {children && <div className="mt-5 space-y-5 empty:hidden">{children}</div>}
    </section>
  );
}

function useSave() {
  const t = useT();
  const { saveSettings, toast } = useSuite();
  return async (patch: Parameters<typeof saveSettings>[0], quiet = false) => {
    try {
      await saveSettings(patch);
      if (!quiet) toast(t("Changes saved"));
      return true;
    } catch (e) {
      toast(errorText(e, t), "err");
      return false;
    }
  };
}

function General() {
  const t = useT();
  const { settings } = useSuite();
  const save = useSave();
  return (
    <>
      <Card title={t("Theme and language")}>
        <Field label={t("Theme")}>
          <select value={settings.theme} onChange={(e) => void save({ theme: e.target.value as Theme }, true)} className={cn(fieldCls, "cursor-pointer")}>
            <option value="system">{t("System")}</option>
            <option value="dark">{t("Dark")}</option>
            <option value="light">{t("Light")}</option>
          </select>
        </Field>
        <Field label={t("Language")}>
          <select value={settings.language} onChange={(e) => void save({ language: e.target.value as Lang }, true)} className={cn(fieldCls, "cursor-pointer")}>
            {Object.entries(LANG_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
      </Card>
      {inApp && <AboutApp />}
    </>
  );
}

/** How the messages are shown. */
function Layout() {
  const t = useT();
  const { settings } = useSuite();
  const save = useSave();
  return (
    <Card title={t("Layout")}>
      <Field label={t("Message list")}>
        <select value={settings.layout} onChange={(e) => void save({ layout: e.target.value as SuiteSettings["layout"] }, true)} className={cn(fieldCls, "cursor-pointer")}>
          <option value="row">{t("Row: full-width list")}</option>
          <option value="column">{t("Column: list and message side by side")}</option>
        </select>
      </Field>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold">{t("Conversation view")}</p>
          <p className="mt-0.5 text-xs text-fg/60">{t("Group the messages of one exchange together.")}</p>
        </div>
        <Toggle checked={settings.conversation_view} onChange={(v) => void save({ conversation_view: v }, true)} label={t("Conversation view")} />
      </div>
    </Card>
  );
}

function Picture() {
  const lang = useLang();
  const { user, toast } = useSuite();
  return <MyPhoto from="mail" name={user.display_name || user.email.split("@")[0]} photo={useOwnPhoto()} lang={lang} shell={Modal} onNote={toast} />;
}

function Identity() {
  const t = useT();
  const { user, settings } = useSuite();
  const save = useSave();
  const [name, setName] = useState(user.display_name);
  const [bcc, setBcc] = useState(settings.always_bcc);
  const bad = !!bcc.trim() && !EMAIL_RE.test(bcc.trim());
  const changed = name.trim() !== user.display_name || bcc.trim().toLowerCase() !== settings.always_bcc;
  return (
    <Card title={t("Sender name and Bcc")} text={user.email}>
      <Picture />
      <Field label={t("Sender name")} hint={t("Optional, but recommended. If left empty, only your email address is shown.")}>
        <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t("Always Bcc")} hint={t("This address receives a hidden copy of every message you send.")} error={bad ? t("Enter one valid email address.") : undefined}>
        <Input type="email" value={bcc} dir="ltr" placeholder="name@example.com" onChange={(e) => setBcc(e.target.value)} />
      </Field>
      <div className="flex justify-end">
        <Button variant="primary" disabled={!changed || bad} onClick={() => void save({ display_name: name.trim(), always_bcc: bcc.trim() })}>{t("Save changes")}</Button>
      </div>
    </Card>
  );
}

function Signatures({ items, reload }: { items: Signature[] | null; reload: () => Promise<void> }) {
  const t = useT();
  const [picked, setPicked] = useState<number | "new" | null>(null);
  if (!items) return null;
  const current = picked === "new" ? null : items.find((s) => s.id === picked) ?? items[0] ?? null;
  return (
    <Card title={t("Signatures")} text={t("The default signature is added to new messages. You can choose another one while writing.")}>
      <div className="flex flex-wrap gap-2">
        <select aria-label={t("Signature")} value={current?.id ?? "new"} onChange={(e) => setPicked(e.target.value === "new" ? "new" : Number(e.target.value))} className={cn(fieldCls, "min-w-0 flex-1 cursor-pointer")}>
          {!current && <option value="new">{t("New signature")}</option>}
          {items.map((s) => <option key={s.id} value={s.id}>{s.name}{s.is_default ? ` (${t("default")})` : ""}</option>)}
        </select>
        <Button className="h-11" disabled={!current} onClick={() => setPicked("new")}><I n="plus" className="h-4 w-4" />{t("Create new")}</Button>
      </div>
      <SignatureForm key={current?.id ?? "new"} signature={current} first={!items.length} onDone={async (id) => (await reload(), setPicked(id))} />
    </Card>
  );
}

function SignatureForm({ signature, first, onDone }: { signature: Signature | null; first: boolean; onDone: (id: number | null) => Promise<void> }) {
  const t = useT();
  const { call, toast } = useSuite();
  const [name, setName] = useState(signature?.name ?? (first ? "Default" : ""));
  const [html, setHtml] = useState(signature?.html_content ?? "");
  const [isDefault, setDefault] = useState(signature?.is_default ?? first);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const changed = !signature || name.trim() !== signature.name || html !== signature.html_content || isDefault !== signature.is_default;
  const run = async (remove: boolean) => {
    setBusy(true);
    try {
      const r = await call<{ item?: Signature }>(`mail/signatures${signature ? `/${signature.id}` : ""}`, remove ? { method: "DELETE" } : { method: signature ? "PATCH" : "POST", json: { name: name.trim(), html_content: html, is_default: isDefault } });
      toast(t(remove ? "Signature deleted" : "Signature saved"));
      await onDone(r.item?.id ?? null);
    } catch (e) {
      toast(errorText(e, t), "err");
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };
  return (
    <>
      <Field label={t("Signature name")}>
        <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </Field>
      <RichEditor initial={html} onChange={setHtml} attachments label={t("Signature")} placeholder={t("For example: Best regards, your name, title and contact details")} className="h-80" />
      <div className="flex items-center justify-between gap-4 text-sm">
        {t("Add to new messages by default")}
        <Toggle checked={isDefault} onChange={setDefault} label={t("Add to new messages by default")} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {signature ? <Button variant="danger" disabled={busy} onClick={() => (confirm ? void run(true) : setConfirm(true))}><I n="trash" className="h-4 w-4" />{t(confirm ? "Press again to delete" : "Delete signature")}</Button> : <span />}
        <Button variant="primary" disabled={busy || !changed || !name.trim() || isEmptyHtml(html)} onClick={() => void run(false)}>{t("Save")}</Button>
      </div>
    </>
  );
}

function strongPassword() {
  const sets = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%*-_=+?"];
  const all = sets.join("");
  const rnd = (n: number) => {
    // Rejection sampling: every character is equally likely.
    const limit = 256 - (256 % n);
    for (;;) {
      const [b] = crypto.getRandomValues(new Uint8Array(1));
      if (b < limit) return b % n;
    }
  };
  const chars = [...sets.map((s) => s[rnd(s.length)]), ...Array.from({ length: 16 }, () => all[rnd(all.length)])];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function Security() {
  const t = useT();
  const { twoFactor } = useSuite();
  const [modal, setModal] = useState<"password" | "enable" | "disable" | null>(null);
  const close = () => setModal(null);
  return (
    <>
      <Card icon="key" title={t("Password")} text={t("Changing it signs out your other devices.")} action={<Button onClick={() => setModal("password")}>{t("Change password")}</Button>} />
      <Card
        icon="shield"
        title={t("Two-factor authentication")}
        text={twoFactor.enabled ? t("On. {n} recovery codes left.", { n: twoFactor.recovery_left }) : t("Even if someone gets your password, they cannot open your inbox without the code from your phone.")}
        action={twoFactor.enabled ? <Button onClick={() => setModal("disable")}>{t("Turn off 2FA")}</Button> : <Button variant="primary" onClick={() => setModal("enable")}>{t("Enable 2FA")}</Button>}
      />
      <FaceId />
      {modal === "password" && <PasswordModal onClose={close} />}
      {modal === "enable" && <EnableTwoFactor onClose={close} />}
      {modal === "disable" && <DisableTwoFactor onClose={close} />}
    </>
  );
}

type Passkey = { id: number; name: string; created_at: string };

/** Face ID, fingerprint and other passkeys of this mailbox. */
function FaceId() {
  const t = useT();
  const { call, toast } = useSuite();
  const [items, setItems] = useState<Passkey[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => void call<{ items: Passkey[] }>("mail/passkeys").then((r) => setItems(r.items), () => {}), [call]);

  const run = async (what: () => Promise<{ items: Passkey[] } | null>) => {
    setBusy(true);
    try {
      const r = await what();
      if (r) setItems(r.items);
    } catch (e) {
      if (!passkeyCancelled(e)) toast(errorText(e, t), "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      icon="faceid"
      title={t("Face ID or fingerprint")}
      text={t(passkeysSupported() ? "Sign in without typing your password." : passkeysNeedUpdate() ? "Update the PSIPROD app to use Face ID or fingerprint." : "This browser cannot use Face ID or fingerprint.")}
      action={
        passkeysSupported() && (
          <Button variant={items.length ? "outline" : "primary"} disabled={busy} onClick={() => void run(() => addPasskey<{ items: Passkey[] }>("mail"))}>
            {t("Add this device")}
          </Button>
        )
      }
    >
      {items.length > 0 && (
        <ul className="divide-y divide-fg/[0.07] text-sm">
          {items.map((p) => (
            <li key={p.id} className="flex min-h-12 items-center justify-between gap-3">
              <bdi className="min-w-0 truncate">{p.name}</bdi>
              <Button variant="ghost" disabled={busy} onClick={() => void run(() => call<{ items: Passkey[] }>(`mail/passkeys/${p.id}`, { method: "DELETE" }))}>
                {t("Remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { call, toast } = useSuite();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await call("mail/settings/password", { method: "POST", json: { current_password: current, new_password: next } });
      toast(t("Password changed"));
      onClose();
    } catch (e) {
      setError(errorText(e, t));
      setBusy(false);
    }
  };
  return (
    <Modal title={t("Change password")} onClose={onClose} footer={<Button variant="primary" disabled={busy || !current || next.length < 8} onClick={() => void save()}>{t("Change password")}</Button>}>
      <div className="space-y-4">
        <Field label={t("Current password")}>
          <Input type="password" autoComplete="current-password" autoFocus dir="ltr" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label={t("New password")} hint={t("At least 8 characters.")}>
          <Input type={show ? "text" : "password"} autoComplete="new-password" dir="ltr" value={next} onChange={(e) => setNext(e.target.value)} className={show ? "font-mono" : ""} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => (setNext(strongPassword()), setShow(true))}><I n="key" className="h-4 w-4" />{t("Generate a strong password")}</Button>
          <Button variant="ghost" onClick={() => setShow(!show)}>{t(show ? "Hide" : "Show")}</Button>
          {next && <CopyButton text={next} />}
        </div>
        {error && <Notice>{error}</Notice>}
      </div>
    </Modal>
  );
}

function CopyButton({ text }: { text: string }) {
  const t = useT();
  const { toast } = useSuite();
  return (
    <Button variant="ghost" onClick={() => void navigator.clipboard.writeText(text).then(() => toast(t("Copied")), () => toast(t("Could not copy"), "err"))}>
      <I n="copy" className="h-4 w-4" />
      {t("Copy")}
    </Button>
  );
}

function EnableTwoFactor({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { call, setTwoFactor } = useSuite();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const qr = useMemo(() => (setup ? qrSvgPath(setup.uri) : null), [setup]);
  const step = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e, t));
    } finally {
      setBusy(false);
    }
  };
  const begin = () => step(async () => setSetup(await call("mail/2fa/setup", { method: "POST", json: { password } })));
  const confirm = () =>
    step(async () => {
      const r = await call<{ recovery_codes: string[]; two_factor: { enabled: boolean; recovery_left: number } }>("mail/2fa/enable", { method: "POST", json: { code } });
      setCodes(r.recovery_codes);
      setTwoFactor(r.two_factor);
    });
  const footer = codes ? (
    <Button variant="primary" onClick={onClose}>{t("I saved my codes")}</Button>
  ) : setup ? (
    <Button variant="primary" disabled={busy || code.replace(/\s/g, "").length !== 6} onClick={() => void confirm()}>{t("Turn on")}</Button>
  ) : (
    <Button variant="primary" disabled={busy || !password} onClick={() => void begin()}>{t("Continue")}</Button>
  );
  return (
    <Modal title={t("Two-factor authentication")} onClose={onClose} footer={footer}>
      <div className="space-y-4 text-sm">
        {codes ? (
          <>
            <p>{t("2FA is on. Keep these recovery codes in a safe place: each one lets you sign in once if you lose your phone. They will not be shown again.")}</p>
            <ul className="grid grid-cols-2 gap-2 rounded-xl bg-fg/[0.05] p-4 text-center font-mono" dir="ltr">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
            <CopyButton text={codes.join("\n")} />
          </>
        ) : setup && qr ? (
          <>
            <p>{t("Scan this code with an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password, then enter the 6 digits it shows.")}</p>
            <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="mx-auto h-52 w-52 rounded-xl bg-white" role="img" aria-label={t("QR code")}><path d={qr.d} fill="#000" /></svg>
            <p className="break-all text-center text-xs text-fg/65">{t("Or type this key:")} <span className="font-mono" dir="ltr">{setup.secret.replace(/(.{4})/g, "$1 ")}</span></p>
            <Field label={t("Code")}>
              <Input key="code" value={code} inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={7} dir="ltr" onChange={(e) => setCode(e.target.value)} className="text-center text-lg tracking-widest" />
            </Field>
          </>
        ) : (
          <Field label={t("Current password")}>
            <Input key="password" type="password" autoComplete="current-password" autoFocus dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        )}
        {error && <Notice>{error}</Notice>}
      </div>
    </Modal>
  );
}

function DisableTwoFactor({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { call, setTwoFactor, toast } = useSuite();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const off = async () => {
    try {
      const r = await call<{ two_factor: { enabled: boolean; recovery_left: number } }>("mail/2fa/disable", { method: "POST", json: { password } });
      setTwoFactor(r.two_factor);
      toast(t("2FA is off"));
      onClose();
    } catch (e) {
      setError(errorText(e, t));
    }
  };
  return (
    <Modal title={t("Turn off 2FA")} onClose={onClose} footer={<Button variant="primary" disabled={!password} onClick={() => void off()}>{t("Turn off 2FA")}</Button>}>
      <div className="space-y-4">
        <Field label={t("Current password")}>
          <Input type="password" autoComplete="current-password" autoFocus dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <Notice>{error}</Notice>}
      </div>
    </Modal>
  );
}

function Notifications() {
  const t = useT();
  const { toast } = useSuite();
  const [supported, setSupported] = useState(true);
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void pushSupport().then((s) => setSupported(s === "yes"), () => {});
    void pushEnabled().then(setOn, () => setOn(false));
  }, []);
  const change = async (next: boolean) => {
    setError("");
    setOn(null);
    try {
      await (next ? enablePush() : disablePush());
      setOn(next);
      toast(t(next ? "Notifications are on in this browser" : "Notifications are off in this browser"));
    } catch (e) {
      setOn(!next);
      setError(e instanceof Error && e.message === "denied" ? t("Notifications are blocked. Allow them for this site in your browser settings, then try again.") : t("Notifications could not be changed in this browser."));
    }
  };
  return (
    <Card title={t("Notifications")} text={t("Get notified about new messages in this browser, even when the webmail is closed.")}>
      <div className="flex items-center justify-between gap-4 text-sm">
        {t("New email notifications")}
        <Toggle checked={!!on} disabled={!supported || on === null} onChange={(v) => void change(v)} label={t("New email notifications")} />
      </div>
      {!supported && <Notice tone="info">{t("This browser cannot receive notifications. On iPhone and iPad, first add this page to the Home Screen.")}</Notice>}
      {error && <Notice>{error}</Notice>}
    </Card>
  );
}

/** The Google account of the team, connected once by an administrator. */
function GoogleCard() {
  const t = useT();
  const { call, user } = useSuite();
  const [google, setGoogle] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    call<{ configured: boolean; connected: boolean }>("calendar/google").then(setGoogle, () => setGoogle({ configured: false, connected: false }));
  }, [call]);
  const connect = async () => {
    setBusy(true);
    setError("");
    try {
      window.location.assign((await call<{ url: string }>("calendar/google/connect", { method: "POST" })).url);
    } catch (e) {
      setError(errorText(e, t));
      setBusy(false);
    }
  };
  const canConnect = !!google?.configured && !google.connected && user.role === "admin";
  let status = "";
  if (google?.connected) status = "Google is connected. Use the camera button when you write a message.";
  else if (google && !google.configured) status = "Google is not connected yet. The Google keys must first be added in Vercel.";
  else if (google && !canConnect) status = "Google is not connected yet. An administrator must connect it.";
  return (
    <Card
      icon="video"
      title={t("Google Meet and Google Calendar")}
      text={t("Send Google Meet links in your messages and see the Google Calendar of PSIPROD in your calendar.")}
      action={canConnect && <Button variant="primary" disabled={busy} onClick={() => void connect()}>{t("Connect Google")}</Button>}
    >
      {error ? <Notice>{error}</Notice> : status && <p className="text-sm font-medium">{t(status)}</p>}
    </Card>
  );
}

function Connect() {
  const t = useT();
  return (
    <>
      <Card icon="calendar" title={t("Calendar")} text={t("Your PSIPROD calendar, with the same account.")} action={<a href="/calendar" className="inline-flex h-10 items-center rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]">{t("Open")}</a>} />
      <GoogleCard />
      <Card icon="devices" title={t("Phone and tablet")} text={t("Open this page on your device and choose \"Add to Home Screen\" in the browser menu. PSIPROD Mail then opens like an app.")} />
    </>
  );
}

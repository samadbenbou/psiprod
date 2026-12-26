import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { api } from "../lib/api";
import { SOCIAL_ORDER, SocialIcon, socialLabel } from "../components/Icons";
import { MyPhoto } from "../components/MyPhoto";
import { SettingsMenu, type SettingsGroup } from "../components/SettingsMenu";
import { useMyPhotoChange } from "../lib/my-photo";
import { openedFrom } from "../lib/phone-settings";
import { scrollToTop } from "../lib/scroll";
import { cn } from "../lib/utils";
import { useAdmin, type AdminUser } from "./context";
import { MediaPicker } from "./media";
import { NAV } from "./nav";
import { qrSvgPath } from "./qr";
import { roleLabel } from "./roles";
import { Avatar, CodeInput, LOGIN_METHOD, PasswordStrength, readLastAccount, writeLastAccount } from "./security-ui";
import { Badge, Button, Card, Field, Icon, Input, Loading, Modal, PageHeader, PasswordInput, PhoneField, formatDate, useFeedback, useLoad } from "./ui";
import { addPasskey as registerPasskey, passkeyCancelled, passkeysNeedUpdate, passkeysSupported, platformAuthenticator } from "./webauthn";
import { UI_LANGS, tr, uiLang } from "./i18n";
import { LangSwitch } from "./LangSwitch";
import { THEMES, useTheme } from "./theme";
import { inApp } from "../lib/app-mode";
import { AboutApp } from "../mobile/AboutApp";
import { NotificationsCard } from "../mobile/NotificationsCard";
import { AiCheckCard } from "./assistant/AiCheckCard";
import { AssistantPrefs } from "./assistant/AssistantPrefs";
import { MyCard, type CardContent } from "./MyCard";

type Passkey = { id: number; name: string; created_at: string; last_used_at: string | null };
type LoginEvent = { id: number; method: string; success: boolean; ip: string; device: string; created_at: string };
export type Security = {
  totp_enabled: boolean;
  recovery_left: number;
  password_changed_at: string | null;
  passkeys: Passkey[];
  logins: LoginEvent[];
  previous_login: { method: string; ip: string; device: string; created_at: string } | null;
  failed_30d: number;
  mail: boolean;
};
type AccountData = { user: AdminUser & { last_login_at?: string | null }; security: Security };

/* ------------------------------------------------------------ avatar field */

/** Round profile picture picked from the media library. */
export function AvatarField({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center gap-4">
      <button type="button" onClick={() => setOpen(true)} className="group relative shrink-0 rounded-full" aria-label={tr("Changer la photo")}>
        <Avatar name={name || "?"} src={value} size={76} />
        <span className="absolute inset-0 grid place-items-center rounded-full bg-ink/0 text-white opacity-0 transition group-hover:bg-ink/45 group-hover:opacity-100">
          <Icon name="upload" className="h-5 w-5" />
        </span>
      </button>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon="media" onClick={() => setOpen(true)}>
            {value ? tr("Changer la photo") : tr("Ajouter une photo")}
          </Button>
          {value && (
            <Button size="sm" variant="ghost" icon="x" onClick={() => onChange("")}>
              {tr("Retirer")}
            </Button>
          )}
        </div>
        <p className="text-xs text-fg/45">{tr("Image carrée, au moins 256 × 256 px (JPG, PNG ou WEBP).")}</p>
      </div>
      <MediaPicker open={open} onClose={() => setOpen(false)} kind="image" initial={value ? [value] : []} onPick={(p) => onChange(p[0] || "")} />
    </div>
  );
}

const PhotoWindow = (p: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) => <Modal open size="sm" {...p} />;

/* ------------------------------------------------------------ small pieces */

function Row({ icon, title, text, status, action }: { icon: string; title: ReactNode; text: ReactNode; status?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-fg/[0.05] text-fg/70">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold">{title}</p>
          {status}
        </div>
        <p className="mt-0.5 text-sm text-fg/55">{text}</p>
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  );
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const fb = useFeedback();
  const text = `PSIPROD Admin — codes de secours\n\n${codes.join("\n")}\n\nChaque code ne sert qu'une fois.`;
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-fg/10 bg-fg/[0.02] p-4 font-mono text-[15px] tracking-wider" dir="ltr">
        {codes.map((c) => (
          <span key={c} className="text-center">
            {c}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          icon="copy"
          onClick={() => {
            void navigator.clipboard?.writeText(text);
            fb.success("Codes copiés");
          }}
        >
          {tr("Copier")}
        </Button>
        <Button
          size="sm"
          icon="download"
          onClick={() => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
            a.download = "psiprod-codes-de-secours.txt";
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        >
          {tr("Télécharger")}
        </Button>
      </div>
      <p className="mt-3 text-xs text-fg/50">{tr("Gardez-les dans un endroit sûr (gestionnaire de mots de passe). Ils permettent de vous connecter si vous perdez votre téléphone.")}</p>
    </div>
  );
}

/* ------------------------------------------------------------ 2FA setup */

function TwoFactorSetup({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (s: Security) => void }) {
  const fb = useFeedback();
  const [setup, setSetup] = useState<{ token: string; secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSetup(null);
    setCode("");
    setPassword("");
    setCodes(null);
    setShowKey(false);
    api<{ token: string; secret: string; uri: string }>("admin/account/2fa/setup", { method: "POST" })
      .then(setSetup)
      .catch((e) => {
        fb.error(e);
        onClose();
      });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const enable = async () => {
    if (!setup) return;
    setBusy(true);
    try {
      const r = await api<{ recovery_codes: string[]; security: Security }>("admin/account/2fa/enable", { method: "POST", json: { token: setup.token, code, password } });
      setCodes(r.recovery_codes);
      onDone(r.security);
      fb.success("Double authentification activée");
    } catch (e) {
      fb.error(e);
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const qr = setup ? qrSvgPath(setup.uri) : null;
  const grouped = setup?.secret.replace(/(.{4})/g, "$1 ").trim();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={codes ? tr("Enregistrez vos codes de secours") : tr("Activer la double authentification")}
      size="md"
      footer={
        codes ? (
          <Button variant="primary" onClick={onClose}>
            {tr("J'ai enregistré mes codes")}
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>{tr("Annuler")}</Button>
            <Button variant="primary" loading={busy} disabled={code.length < 6 || !password} onClick={() => void enable()}>
              {tr("Activer")}
            </Button>
          </>
        )
      }
    >
      {codes ? (
        <RecoveryCodes codes={codes} />
      ) : !setup || !qr ? (
        <Loading />
      ) : (
        <form
          className="space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            void enable();
          }}
        >
          <ol className="space-y-6 text-sm">
            <li>
              <p className="font-semibold">{tr("1. Scannez ce QR code")}</p>
              <p className="mt-1 text-fg/55">{tr("Avec Google Authenticator, Microsoft Authenticator, 1Password, Authy… (application gratuite sur votre téléphone).")}</p>
              <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="h-44 w-44 shrink-0 rounded-xl bg-white p-1 ring-1 ring-fg/10" role="img" aria-label={tr("QR code de configuration")} shapeRendering="crispEdges">
                  <path d={qr.d} fill="#0b0b0c" />
                </svg>
                <div className="min-w-0 text-xs text-fg/55">
                  <p>{tr("Impossible de scanner ? Saisissez cette clé dans l'application :")}</p>
                  {showKey ? (
                    <p className="mt-2 break-all rounded-lg bg-fg/[0.05] px-3 py-2 font-mono text-[13px] tracking-wider text-fg" dir="ltr">
                      {grouped}
                    </p>
                  ) : (
                    <button type="button" onClick={() => setShowKey(true)} className="mt-2 font-semibold text-brand hover:underline">
                      {tr("Afficher la clé")}
                    </button>
                  )}
                  <a href={setup.uri} className="mt-3 inline-block font-semibold text-brand hover:underline sm:hidden">
                    {tr("Ouvrir dans l'application")}
                  </a>
                </div>
              </div>
            </li>
            <li>
              <p className="mb-3 font-semibold">{tr("2. Saisissez le code à 6 chiffres affiché")}</p>
              <CodeInput value={code} onChange={setCode} autoFocus />
            </li>
            <li>
              <Field label={tr("3. Confirmez avec votre mot de passe")}>
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </Field>
            </li>
          </ol>
          <button type="submit" className="hidden" />
        </form>
      )}
    </Modal>
  );
}

/** Ask for the password, then run an action (disable 2FA, new recovery codes). */
function PasswordConfirm({ open, title, text, label, danger, onClose, onConfirm }: { open: boolean; title: string; text: string; label: string; danger?: boolean; onClose: () => void; onConfirm: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setPassword(""), [open]);
  const run = async () => {
    setBusy(true);
    try {
      await onConfirm(password);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{tr("Annuler")}</Button>
          <Button variant={danger ? "danger" : "primary"} loading={busy} disabled={!password} onClick={() => void run()}>
            {label}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <p className="mb-4 text-sm text-fg/60">{text}</p>
        <Field label={tr("Mot de passe actuel")}>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
        </Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------ menu */

/** PSIPROD's social networks, at the end of the menu on phones. */
function Socials() {
  const [socials, setSocials] = useState<Record<string, string>>({});
  useEffect(() => {
    api<{ socials: Record<string, string> }>("socials").then(
      (r) => setSocials(r.socials),
      () => {},
    );
  }, []);
  const links = SOCIAL_ORDER.filter((s) => socials[s]);
  if (!links.length) return null;
  return (
    <nav aria-label={tr("Réseaux sociaux de PSIPROD")} className="flex flex-wrap justify-center gap-3 pb-4 pt-7">
      {links.map((s) => (
        <a key={s} href={socials[s]} target="_blank" rel="noreferrer" aria-label={socialLabel(s)} className="grid h-11 w-11 place-items-center rounded-full bg-surface text-fg/70 active:bg-brand/10">
          <SocialIcon name={s} className="h-5 w-5" />
        </a>
      ))}
    </nav>
  );
}

/** Settings that have their own page in the admin. */
const OTHER_PAGES = [
  ["/admin/business-settings", "Devis, factures et contrats"],
  ["/admin/settings", "Coordonnées, réseaux sociaux et vidéos"],
  ["/admin/accounting/settings", "TVA et plan comptable"],
];

/* ------------------------------------------------------------ page */

export function AccountPage() {
  const fb = useFeedback();
  const { user, setUser, has, can, logout } = useAdmin();
  const secure = has("security");
  const { data, setData, loading } = useLoad<AccountData>(secure ? "admin/account" : null);
  const [profile, setProfile] = useState({ name: user?.name ?? "", email: user?.email ?? "" });
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [emailPassword, setEmailPassword] = useState("");
  const [setupOpen, setSetupOpen] = useState(false);
  const [confirm, setConfirm] = useState<"" | "disable" | "recovery">("");
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [addingKey, setAddingKey] = useState(false);
  const [hasPlatform, setHasPlatform] = useState<boolean | null>(null);
  // Phone and job title are part of the profile and of the contact card. undefined: not changed in the form.
  const cardLoad = useLoad<{ card: CardContent }>(`admin/account/card?lang=${uiLang()}`);
  const card = cardLoad.data?.card;
  const [phone, setPhone] = useState<string>();
  const [jobTitle, setJobTitle] = useState<string>();
  const sec = data?.security;
  const emailChanged = profile.email.trim().toLowerCase() !== (user?.email ?? "").toLowerCase();
  const profileDirty = profile.name !== (user?.name ?? "") || emailChanged || (phone !== undefined && phone !== card?.mobile) || (jobTitle !== undefined && jobTitle !== card?.title);
  const mismatch = !!pw.confirm && pw.next !== pw.confirm;

  useEffect(() => {
    void platformAuthenticator().then(setHasPlatform);
  }, []);

  const setSecurity = (security: Security) => setData((d) => (d ? { ...d, security } : d));

  // The menu, the header and the other apps follow by themselves (AdminApp.tsx, suite/session.tsx).
  useMyPhotoChange((avatar) => {
    const last = readLastAccount();
    if (last && last.email === user?.email) writeLastAccount({ ...last, avatar });
  });
  const syncUser = (u: AdminUser) => {
    setUser({ ...user, ...u });
    const last = readLastAccount();
    if (last && last.email === user?.email) writeLastAccount({ ...last, name: u.name, email: u.email, avatar: u.avatar || "" });
  };

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const r = await api<{ user: AdminUser; card: CardContent }>("admin/account", {
        method: "PUT",
        json: { name: profile.name, email: profile.email, phone, job_title: jobTitle, lang: uiLang(), current_password: emailPassword },
      });
      syncUser(r.user);
      cardLoad.setData({ card: r.card });
      setPhone(undefined);
      setJobTitle(undefined);
      setEmailPassword("");
      fb.success("Profil enregistré");
    } catch (e) {
      fb.error(e);
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async () => {
    if (mismatch) return;
    setSavingPw(true);
    try {
      await api("admin/account", { method: "PUT", json: { current_password: pw.current, new_password: pw.next } });
      setPw({ current: "", next: "", confirm: "" });
      fb.success("Mot de passe modifié. Vos autres sessions ont été déconnectées.");
    } catch (e) {
      fb.error(e);
    } finally {
      setSavingPw(false);
    }
  };

  const addPasskey = async () => {
    setAddingKey(true);
    try {
      const r = await registerPasskey<{ security: Security }>("admin");
      if (r) setSecurity(r.security);
      const last = readLastAccount();
      writeLastAccount({ ...(last ?? {}), name: user?.name ?? "", email: user?.email ?? "", avatar: user?.avatar ?? "", passkey: true });
      fb.success("Face ID / clé d'accès ajoutée. Vous pouvez l'utiliser à la prochaine connexion.");
    } catch (e) {
      if (!passkeyCancelled(e)) fb.error(e);
    } finally {
      setAddingKey(false);
    }
  };

  const renamePasskey = async (p: Passkey) => {
    const name = window.prompt("Nom de cet appareil", p.name);
    if (!name || name === p.name) return;
    try {
      setSecurity((await api<{ security: Security }>(`admin/account/passkeys/${p.id}`, { method: "PATCH", json: { name } })).security);
    } catch (e) {
      fb.error(e);
    }
  };

  const removePasskey = async (p: Passkey) => {
    const ok = await fb.confirm({ title: "Supprimer cette clé d'accès ?", text: `« ${p.name} » ne pourra plus servir à se connecter.`, confirmLabel: "Supprimer", danger: true });
    if (!ok) return;
    try {
      setSecurity((await api<{ security: Security }>(`admin/account/passkeys/${p.id}`, { method: "DELETE" })).security);
      fb.success("Clé d'accès supprimée");
    } catch (e) {
      fb.error(e);
    }
  };

  const revokeSessions = async () => {
    const ok = await fb.confirm({ title: "Déconnecter les autres appareils ?", text: "Toutes vos autres sessions (autres navigateurs, téléphone…) seront fermées. Cette session reste ouverte.", confirmLabel: "Déconnecter" });
    if (!ok) return;
    try {
      await api("admin/account/sessions/revoke", { method: "POST" });
      fb.success("Les autres sessions ont été déconnectées");
    } catch (e) {
      fb.error(e);
    }
  };

  const theme = useTheme();
  const passkeyOk = passkeysSupported();

  type Item = Omit<SettingsGroup["items"][number], "to">;
  const group = (title: string, items: (Item | false | undefined)[]): SettingsGroup => ({
    title: tr(title),
    items: items.filter((x) => !!x).map((x) => ({ ...x, title: tr(x.title), to: `/admin/account?s=${x.key}` })),
  });
  const pages = OTHER_PAGES.flatMap(([to, hint]) => {
    const it = NAV.flatMap((g) => g.items).find((x) => x.to === to);
    return it && can(it.section) && has(it.feature) ? [{ key: to, to, icon: it.icon, title: tr(to === "/admin/settings" ? "Site web" : it.label), hint: tr(hint) }] : [];
  });
  const groups: SettingsGroup[] = [
    group("Compte", [
      { key: "profile", icon: "idcard", title: "Profil", hint: tr("Photo, nom et contact") },
      { key: "card", icon: "qr", title: "Carte de visite", hint: tr("QR code à montrer au client") },
    ]),
    group("Notifications", [inApp && { key: "notifications", icon: "bell", title: "Notifications", hint: tr("Sur ce téléphone") }]),
    // On the website the mailbox is another page, with its own menu.
    { title: tr("Mail et calendrier"), items: inApp ? [{ key: "mail", to: "/mail/settings", icon: "mail", title: tr("Mail, calendrier et tâches"), hint: tr("Signatures, affichage et sécurité"), onClick: () => openedFrom("/admin/account") }] : [] },
    group("Affichage", [
      { key: "language", icon: "globe", title: "Langue de l'interface", hint: UI_LANGS.find((l) => l.code === uiLang())!.label },
      { key: "theme", icon: theme.dark ? "moon" : "sun", title: "Apparence", hint: tr(THEMES.find((x) => x.value === theme.pref)!.label) },
    ]),
    group("Sécurité", [
      { key: "password", icon: "key", title: "Mot de passe", hint: tr("Changer le mot de passe") },
      secure && { key: "security", icon: "shield", title: "Sécurité de connexion", hint: tr("Code, Face ID et appareils") },
      secure && { key: "activity", icon: "history", title: "Activité de connexion", hint: tr("Vos dernières connexions") },
    ]),
    group("Assistant", [
      has("assistant") && { key: "assistant", icon: "sparkles", title: "PSI Assistant", hint: tr("Afficher ou masquer le bouton") },
      has("ai") && user?.role === "admin" && { key: "ai", icon: "activity", title: "IA gratuite", hint: tr("Vérifier qu'elle répond") },
    ]),
    { title: tr("Administration"), items: pages },
    group("Application", [inApp && { key: "about", icon: "idcard", title: "À propos de l'application", hint: tr("Présentation et confidentialité") }]),
    { title: "", items: [{ key: "logout", icon: "logout", title: tr("Se déconnecter"), danger: true, onClick: () => void logout() }] },
  ];
  const photo = <MyPhoto from="auth" name={user?.name ?? ""} photo={user?.avatar ?? ""} lang={uiLang()} shell={PhotoWindow} onNote={(text, tone) => (tone === "ok" ? fb.success(text) : fb.error(new Error(text)))} />;
  // Phones show who is signed in on the first line.
  const phoneGroups = groups.map((g, i) => (i ? g : { ...g, items: g.items.map((x) => (x.key === "profile" ? { ...x, title: user?.name || x.title, hint: <bdi>{user?.email}</bdi>, picture: <Avatar name={user?.name ?? ""} src={user?.avatar} size={36} /> } : x)) }));
  // Phones open on the menu, then show one section at a time. Computers always show a section beside the menu.
  const [params] = useSearchParams();
  const picked = groups.flatMap((g) => g.items).find((x) => x.to?.startsWith("/admin/account") && x.key === params.get("s"))?.key;
  const section = picked ?? "profile";
  useEffect(() => {
    scrollToTop();
  }, [picked]);

  return (
    <>
      <div className="max-lg:hidden">
        <PageHeader title={tr("Mon compte")} description={tr("Votre profil, votre mot de passe et la sécurité de votre connexion.")} />
      </div>
      {/* Phones: the way back is in the bar at the top (AccountBar in AdminApp.tsx). */}
      {!picked && (
        <div className="lg:hidden">
          <h1 className="px-1 pb-6 text-[32px] font-bold leading-10 tracking-tight">{tr("Paramètres")}</h1>
          <div className="pb-6">{photo}</div>
          <SettingsMenu groups={phoneGroups} label={tr("Paramètres")} />
          <Socials />
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <SettingsMenu side groups={groups} label={tr("Mon compte")} current={section} className="max-lg:hidden" />
        <div className={cn("min-w-0 max-w-3xl space-y-6", !picked && "max-lg:hidden")}>
          {/* ---------------- profile */}
          {section === "profile" && (
            <Card title={tr("Profil")} description={tr("Votre nom et votre photo apparaissent dans le menu, le journal d'activité et le chat.")}>
              <form
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveProfile();
                }}
              >
                {photo}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={tr("Nom")}>
                    <Input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} autoComplete="name" />
                  </Field>
                  <Field label={tr("E-mail de connexion")}>
                    <Input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} autoComplete="email" />
                  </Field>
                  <Field label={tr("Téléphone")}>
                    <PhoneField value={phone ?? card?.mobile ?? ""} onChange={setPhone} aria-label={tr("Téléphone")} />
                  </Field>
                  <Field label={tr("Fonction")}>
                    <Input value={jobTitle ?? card?.title ?? ""} onChange={(e) => setJobTitle(e.target.value)} disabled={!card} maxLength={120} dir="auto" autoComplete="organization-title" />
                  </Field>
                </div>
                {emailChanged && (
                  <Field label={tr("Mot de passe actuel")} hint={tr("Nécessaire pour changer l'e-mail de connexion.")}>
                    <PasswordInput value={emailPassword} onChange={(e) => setEmailPassword(e.target.value)} autoComplete="current-password" />
                  </Field>
                )}
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-fg/45">
                    {tr("Rôle :")} <strong className="text-fg/70">{roleLabel(user?.role)}</strong>
                  </p>
                  <Button type="submit" variant="primary" icon="check" loading={savingProfile} disabled={!profileDirty || !profile.name.trim() || (emailChanged && !emailPassword)}>
                    {tr("Enregistrer")}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {section === "card" && (card ? <MyCard card={card} /> : cardLoad.loading ? <Loading /> : <Button icon="refresh" onClick={() => void cardLoad.reload()}>{tr("Réessayer")}</Button>)}

          {/* ---------------- language, assistant */}
          {section === "language" && (
            <Card title={tr("Langue de l'interface")} description={tr("La langue du tableau de bord sur ce navigateur. Les contenus du site gardent leurs onglets EN / FR / AR.")}>
              <LangSwitch />
            </Card>
          )}

          {section === "theme" && (
            <Card title={tr("Apparence")}>
              <div role="radiogroup" aria-label={tr("Apparence")} className="grid grid-cols-3 gap-2">
                {THEMES.map((x) => (
                  <button
                    key={x.value}
                    type="button"
                    role="radio"
                    aria-checked={theme.pref === x.value}
                    onClick={() => theme.setPref(x.value)}
                    className={cn("flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border text-sm font-medium", theme.pref === x.value ? "border-brand bg-brand/10 text-fg" : "border-fg/10 text-fg/65 hover:text-fg")}
                  >
                    <Icon name={x.icon} className="h-5 w-5" /> {tr(x.label)}
                  </button>
                ))}
              </div>
            </Card>
          )}

          {section === "notifications" && <NotificationsCard />}
          {section === "about" && <AboutApp />}

          {section === "assistant" && <AssistantPrefs />}
          {section === "ai" && <AiCheckCard />}

          {/* ---------------- password */}
          {section === "password" && (
            <Card title={tr("Mot de passe")} description={sec?.password_changed_at ? tr("Dernière modification : {date}", { date: formatDate(sec.password_changed_at) }) : tr("Au moins 8 caractères. Une phrase de plusieurs mots est plus sûre et plus facile à retenir.")}>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void savePassword();
                }}
              >
                <input type="email" value={user?.email ?? ""} autoComplete="username" readOnly hidden />
                <Field label={tr("Mot de passe actuel")}>
                  <PasswordInput value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={tr("Nouveau mot de passe")}>
                    <PasswordInput value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" />
                    <PasswordStrength value={pw.next} />
                  </Field>
                  <Field label={tr("Confirmer")}>
                    <PasswordInput value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" />
                    {mismatch && <p className="mt-1 text-xs text-brand-600">{tr("Les mots de passe ne correspondent pas.")}</p>}
                  </Field>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" icon="key" loading={savingPw} disabled={!pw.current || pw.next.length < 8 || pw.next !== pw.confirm}>
                    {tr("Changer le mot de passe")}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* ---------------- security */}
          {section === "security" && (
            <Card title={tr("Sécurité de connexion")} description={tr("Protégez votre compte même si votre mot de passe est découvert.")}>
              {loading && !sec ? (
                <Loading />
              ) : sec ? (
                <div className="divide-y divide-fg/[0.06]">
                  <Row
                    icon="shield"
                    title={tr("Double authentification (code)")}
                    status={sec.totp_enabled ? <Badge tone="green">{tr("Activée")}</Badge> : <Badge>{tr("Désactivée")}</Badge>}
                    text={
                      sec.totp_enabled
                        ? `Un code à 6 chiffres de votre application est demandé après le mot de passe. Codes de secours restants : ${sec.recovery_left} / 10.`
                        : tr("Après le mot de passe, saisissez un code à 6 chiffres généré par une application sur votre téléphone.")
                    }
                    action={
                      sec.totp_enabled ? (
                        <>
                          <Button size="sm" icon="refresh" onClick={() => setConfirm("recovery")}>
                            {tr("Nouveaux codes de secours")}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirm("disable")}>
                            {tr("Désactiver")}
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" variant="primary" icon="qr" onClick={() => setSetupOpen(true)}>
                          {tr("Activer")}
                        </Button>
                      )
                    }
                  />
                  <div className="py-5 last:pb-0">
                    <Row
                      icon="faceid"
                      title={tr("Face ID, Touch ID et clés d'accès")}
                      status={sec.passkeys.length ? <Badge tone="green">{tr(sec.passkeys.length > 1 ? "{n} appareils" : "{n} appareil", { n: sec.passkeys.length })}</Badge> : <Badge>{tr("Aucune")}</Badge>}
                      text={
                        passkeyOk
                          ? hasPlatform === false
                            ? tr("Cet appareil n'a pas de capteur biométrique intégré : vous pouvez utiliser votre téléphone (QR code) ou une clé de sécurité.")
                            : tr("Connectez-vous en un geste avec le visage, l'empreinte ou le code de cet appareil, sans mot de passe.")
                          : passkeysNeedUpdate()
                            ? tr("Mettez à jour l'application PSIPROD pour utiliser Face ID ou l'empreinte.")
                            : tr("Ce navigateur ne prend pas en charge les clés d'accès (ou la page n'est pas en HTTPS).")
                      }
                      action={
                        passkeyOk && (
                          <Button size="sm" variant={sec.passkeys.length ? "secondary" : "primary"} icon="plus" loading={addingKey} onClick={() => void addPasskey()}>
                            {tr("Ajouter cet appareil")}
                          </Button>
                        )
                      }
                    />
                    {sec.passkeys.length > 0 && (
                      <ul className="mt-4 space-y-2 sm:ms-[60px]">
                        {sec.passkeys.map((p) => (
                          <li key={p.id} className="flex items-center gap-3 rounded-xl border border-fg/[0.08] px-3 py-2.5">
                            <Icon name="devices" className="h-4 w-4 shrink-0 text-fg/45" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">{p.name}</span>
                              <span className="block text-xs text-fg/45">
                                {tr("Ajoutée le")} {formatDate(p.created_at, false)} · {p.last_used_at ? `utilisée ${formatDate(p.last_used_at)}` : tr("jamais utilisée")}
                              </span>
                            </span>
                            <button type="button" onClick={() => void renamePasskey(p)} className="rounded-lg p-2 text-fg/45 hover:bg-fg/[0.05] hover:text-fg" aria-label={`Renommer ${p.name}`}>
                              <Icon name="edit" className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={() => void removePasskey(p)} className="rounded-lg p-2 text-fg/45 hover:bg-fg/[0.05] hover:text-brand" aria-label={`Supprimer ${p.name}`}>
                              <Icon name="trash" className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <Row
                    icon="devices"
                    title={tr("Sessions ouvertes")}
                    text={tr("« Rester connecté » garde la session 30 jours sur l'appareil. Déconnectez les autres appareils si vous avez oublié de vous déconnecter ailleurs.")}
                    action={
                      <Button size="sm" icon="logout" onClick={() => void revokeSessions()}>
                        {tr("Déconnecter les autres appareils")}
                      </Button>
                    }
                  />
                </div>
              ) : null}
            </Card>
          )}

          {/* ---------------- sign-in activity */}
          {section === "activity" && (
            <>
              <Card title={tr("Dernière connexion")}>
                {sec?.previous_login ? (
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fg/[0.05] text-fg/60">
                      <Icon name="history" className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold">{formatDate(sec.previous_login.created_at)}</p>
                      <p className="text-fg/55">
                        {sec.previous_login.device} · {LOGIN_METHOD[sec.previous_login.method] ?? sec.previous_login.method}
                      </p>
                      <p className="text-xs text-fg/40" dir="ltr">
                        {tr("IP")} {sec.previous_login.ip}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-fg/50">{tr("C'est votre première connexion enregistrée.")}</p>
                )}
                {!!sec?.failed_30d && (
                  <p className="mt-4 flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
                    <Icon name="alert" className="mt-px h-4 w-4 shrink-0" />
                    {tr(sec.failed_30d > 1 ? "{n} tentatives de connexion échouées sur votre compte ces 30 derniers jours." : "{n} tentative de connexion échouée sur votre compte ces 30 derniers jours.", { n: sec.failed_30d })}
                    {!sec.totp_enabled && tr(" Activez la double authentification.")}
                  </p>
                )}
              </Card>
              <Card title={tr("Activité de connexion")} description={tr("Les 12 dernières connexions à votre compte.")} padded={false}>
                <ul className="divide-y divide-fg/[0.05]">
                  {(sec?.logins ?? []).map((l) => (
                    <li key={l.id} className="flex items-center gap-3 px-5 py-3">
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", l.success ? "bg-emerald-500" : "bg-brand")} />
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block truncate font-medium">{l.device}</span>
                        <span className="block truncate text-xs text-fg/45">
                          {l.success ? LOGIN_METHOD[l.method] ?? l.method : `Échec — ${LOGIN_METHOD[l.method] ?? l.method}`} · <span dir="ltr">{l.ip}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-xs text-fg/45">{formatDate(l.created_at)}</span>
                    </li>
                  ))}
                  {sec && !sec.logins.length && <li className="px-5 py-6 text-center text-sm text-fg/45">{tr("Aucune connexion enregistrée.")}</li>}
                </ul>
              </Card>
            </>
          )}
        </div>
      </div>

      <TwoFactorSetup open={setupOpen} onClose={() => setSetupOpen(false)} onDone={setSecurity} />
      <PasswordConfirm
        open={confirm === "disable"}
        title={tr("Désactiver la double authentification ?")}
        text={tr("Votre compte ne sera plus protégé par un code. Confirmez avec votre mot de passe.")}
        label={tr("Désactiver")}
        danger
        onClose={() => setConfirm("")}
        onConfirm={async (password) => {
          try {
            setSecurity((await api<{ security: Security }>("admin/account/2fa/disable", { method: "POST", json: { password } })).security);
            setConfirm("");
            fb.success("Double authentification désactivée");
          } catch (e) {
            fb.error(e);
          }
        }}
      />
      <PasswordConfirm
        open={confirm === "recovery"}
        title={tr("Générer de nouveaux codes de secours ?")}
        text={tr("Les anciens codes ne fonctionneront plus. Confirmez avec votre mot de passe.")}
        label={tr("Générer")}
        onClose={() => setConfirm("")}
        onConfirm={async (password) => {
          try {
            const r = await api<{ recovery_codes: string[]; security: Security }>("admin/account/2fa/recovery", { method: "POST", json: { password } });
            setSecurity(r.security);
            setConfirm("");
            setNewCodes(r.recovery_codes);
          } catch (e) {
            fb.error(e);
          }
        }}
      />
      <Modal
        open={!!newCodes}
        onClose={() => setNewCodes(null)}
        title={tr("Vos nouveaux codes de secours")}
        footer={
          <Button variant="primary" onClick={() => setNewCodes(null)}>
            {tr("J'ai enregistré mes codes")}
          </Button>
        }
      >
        {newCodes && <RecoveryCodes codes={newCodes} />}
      </Modal>
    </>
  );
}

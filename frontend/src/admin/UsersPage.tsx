import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../lib/api";
import { AvatarField } from "./AccountPage";
import { useAdmin } from "./context";
import { installSignature } from "./mail/install-signature";
import { ROLES, roleLabel } from "./roles";
import { BothPasswords, bothByDefault } from "./BothPasswords";
import { Avatar, PasswordStrength, generatePassword } from "./security-ui";
import { Badge, Button, Field, Icon, IconButton, Input, Loading, Modal, PageHeader, PasswordInput, PhoneField, Select, formatDate, useFeedback, useLoad } from "./ui";
import { tr, trNode, uiLang } from "./i18n";

type UserRow = {
  id: number;
  name: string;
  email: string;
  role: string;
  avatar?: string;
  last_login_at: string | null;
  created_at: string;
  totp_enabled?: boolean;
  passkeys?: number;
  team_id?: number | null;
};

type Profile = { id: number; name: string; role_en: string; role_fr: string; role_ar: string };

type Form = { name: string; email: string; role: string; avatar: string; password: string; team_id: number | null; phone: string; job_title: string };
const EMPTY: Form = { name: "", email: "", role: "editor", avatar: "", password: "", team_id: null, phone: "", job_title: "" };

/** Free address for a new person: "hamza", else "hamza.touareb". */
function suggestAddress(name: string, taken: string[]) {
  const words = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "")).filter(Boolean);
  const free = (a: string) => !taken.includes(`${a}@psiprod.com`);
  return [words[0] ?? "", words.join(".")].find((a) => a && free(a)) ?? words.join(".");
}

/** Password field with "generate" and "copy" buttons (used when an administrator sets a password). */
function NewPassword({ value, onChange, required }: { value: string; onChange: (v: string) => void; required?: boolean }) {
  const fb = useFeedback();
  return (
    <div>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <PasswordInput value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" placeholder={required ? "" : tr("Laisser vide pour ne pas changer")} />
        </div>
        <Button type="button" icon="key" onClick={() => onChange(generatePassword())} title={tr("Générer un mot de passe fort")}>
          {tr("Générer")}
        </Button>
        {value && (
          <IconButton
            type="button"
            icon="copy"
            label={tr("Copier le mot de passe")}
            onClick={() => {
              void navigator.clipboard?.writeText(value);
              fb.success("Mot de passe copié");
            }}
          />
        )}
      </div>
      <PasswordStrength value={value} />
    </div>
  );
}

export function UsersPage() {
  const fb = useFeedback();
  const { user: me, setUser, has } = useAdmin();
  const secure = has("security");
  const { data, loading, reload } = useLoad<{ items: UserRow[]; team?: Profile[]; mail?: boolean; mailboxes?: string[] }>("admin/users");
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<UserRow | "new" | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState("");
  // A new user signs in with their mailbox. Its address follows the name until it is typed.
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [address, setAddress] = useState<string | null>(null);
  const withMailbox = has("mail");
  const setName = (name: string) => {
    const [f = "", ...rest] = name.trim().split(/\s+/);
    setFirst(f);
    setLast(rest.join(" "));
  };

  const [both, setBoth] = useState(false);
  const hasBox = !!data?.mailboxes?.includes(form.email.trim().toLowerCase());
  const open = (u: UserRow | "new") => {
    setEditing(u);
    setBoth(u !== "new" && bothByDefault(u.email));
    setName("");
    setAddress(null);
    setForm(u === "new" ? EMPTY : { ...EMPTY, name: u.name, email: u.email, role: u.role || "admin", avatar: u.avatar || "", password: "", team_id: u.team_id ?? null });
  };

  // From the Team page: ?team=<id> opens the form for that person.
  const wanted = params.get("team");
  useEffect(() => {
    if (!wanted || !data) return;
    const p = data.team?.find((x) => x.id === Number(wanted));
    setParams({}, { replace: true });
    if (!p) return;
    open("new");
    setName(p.name);
    setForm({ ...EMPTY, team_id: p.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, data]);

  const newName = `${first.trim()} ${last.trim()}`.trim();
  const box = address ?? suggestAddress(newName, data?.mailboxes ?? []);
  const newEmail = withMailbox ? box && `${box}@psiprod.com` : form.email;
  // Someone who already has a mailbox only needs the account.
  const boxExists = withMailbox && !!data?.mailboxes?.includes(newEmail);

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      if (editing === "new") {
        const r = await api<{ item: UserRow; mailbox: { id: number; email: string } | null }>("admin/users", { method: "POST", json: { ...form, name: newName, email: newEmail, mailbox: withMailbox && !boxExists ? box : "" } });
        if (r.mailbox) {
          const signed = await installSignature(r.mailbox.id, r.item.id);
          fb.success(
            tr(
              signed
                ? "Le compte de {name} et sa boîte {email} sont créés, avec la signature. Transmettez-lui son mot de passe de façon privée."
                : "Le compte de {name} et sa boîte {email} sont créés. La signature se fera à la première ouverture de la boîte. Transmettez-lui son mot de passe de façon privée.",
              { name: newName, email: r.mailbox.email },
            ),
          );
        } else fb.success(tr("{name} peut maintenant se connecter. Transmettez-lui son mot de passe de façon privée.", { name: newName }));
      } else {
        const json: Partial<Form> = { name: form.name, email: form.email, team_id: form.team_id };
        // Only a new choice: it also changes the Team page.
        if (form.avatar !== (editing.avatar || "")) json.avatar = form.avatar;
        if (editing.id !== me?.id) json.role = form.role;
        if (form.password) Object.assign(json, { password: form.password, both: both && hasBox });
        const r = await api<{ item: UserRow }>(`admin/users/${editing.id}`, { method: "PUT", json });
        if (editing.id === me?.id && me) setUser({ ...me, name: r.item.name, email: r.item.email, avatar: r.item.avatar });
        fb.success(form.password ? `Mot de passe de ${form.name} modifié : ses autres sessions ont été fermées.` : "Utilisateur enregistré");
      }
      setEditing(null);
      void reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  const changeRole = async (u: UserRow, role: string) => {
    try {
      await api(`admin/users/${u.id}`, { method: "PUT", json: { role } });
      fb.success(`${u.name} est maintenant ${roleLabel(role)}`);
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };

  const remove = async (u: UserRow) => {
    const ok = await fb.confirm({ title: "Supprimer cet utilisateur ?", text: `${u.name} (${u.email}) ne pourra plus se connecter.`, confirmLabel: "Supprimer", danger: true });
    if (!ok) return;
    try {
      await api(`admin/users/${u.id}`, { method: "DELETE" });
      fb.success("Utilisateur supprimé");
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };

  const resetSecurity = async (u: UserRow) => {
    const ok = await fb.confirm({
      title: "Réinitialiser la sécurité ?",
      text: `La double authentification et les clés Face ID de ${u.name} seront supprimées et toutes ses sessions fermées (téléphone perdu, changement d'appareil…). Il/elle pourra se reconnecter avec son mot de passe.`,
      confirmLabel: "Réinitialiser",
      danger: true,
    });
    if (!ok) return;
    setBusy("security");
    try {
      const r = await api<{ item: UserRow }>(`admin/users/${u.id}/reset-security`, { method: "POST" });
      setEditing(r.item);
      fb.success("Sécurité réinitialisée");
      void reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy("");
    }
  };

  const sendReset = async (u: UserRow) => {
    setBusy("mail");
    try {
      await api(`admin/users/${u.id}/send-reset`, { method: "POST" });
      fb.success(`Lien de réinitialisation envoyé à ${u.email} (valable 1 heure).`);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy("");
    }
  };

  const items = data?.items ?? [];
  const isNew = editing === "new";
  const target = editing && editing !== "new" ? editing : null;
  const self = target?.id === me?.id;

  return (
    <>
      <PageHeader
        title={tr("Utilisateurs & rôles")}
        description={tr("Les personnes qui peuvent se connecter à l'administration. Le rôle décide des sections visibles : module commercial, recrutement, contenus ou marketing.")}
        actions={
          <Button variant="primary" icon="plus" onClick={() => open("new")}>
            {tr("Ajouter un utilisateur")}
          </Button>
        }
      />
      {loading && !data ? (
        <Loading />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-fg/[0.07] bg-surface">
          <table className="w-full min-w-[880px] text-sm">
            <thead>
              <tr className="border-b border-fg/[0.06] text-xs text-fg/45">
                <th className="px-5 py-3 text-start font-medium">{tr("Utilisateur")}</th>
                <th className="px-5 py-3 text-start font-medium">{tr("Rôle")}</th>
                {secure && <th className="px-5 py-3 text-start font-medium">{tr("Sécurité")}</th>}
                <th className="px-5 py-3 text-start font-medium">{tr("Dernière connexion")}</th>
                <th className="w-28" />
              </tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id} className="border-b border-fg/[0.05] last:border-0">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={u.name} src={u.avatar} size={38} />
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 truncate font-medium">
                          {u.name} {u.id === me?.id && <Badge>{tr("Vous")}</Badge>}
                        </p>
                        <p className="truncate text-xs text-fg/50">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-2.5">
                    {u.id === me?.id ? (
                      <Badge>{roleLabel(u.role)}</Badge>
                    ) : (
                      <Select value={u.role || "admin"} onChange={(e) => void changeRole(u, e.target.value)} className="h-9 w-auto min-w-[190px] text-[13px]" aria-label={`Rôle de ${u.name}`}>
                        {ROLES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {trNode(r.label)}
                          </option>
                        ))}
                      </Select>
                    )}
                  </td>
                  {secure && (
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {u.totp_enabled ? <Badge tone="green">{tr("Code 2FA")}</Badge> : <Badge>{tr("Mot de passe seul")}</Badge>}
                        {!!u.passkeys && <Badge tone="green">{tr("Face ID ×")} {u.passkeys}</Badge>}
                      </div>
                    </td>
                  )}
                  <td className="px-5 py-3 text-fg/60">{u.last_login_at ? formatDate(u.last_login_at) : tr("Jamais")}</td>
                  <td className="px-3">
                    <div className="flex justify-end gap-1">
                      {secure && <IconButton icon="edit" label={tr("Modifier {name}", { name: u.name })} onClick={() => open(u)} />}
                      {u.id !== me?.id && <IconButton icon="trash" label={`Supprimer ${u.name}`} onClick={() => void remove(u)} className="hover:text-brand" />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={isNew ? tr("Ajouter un utilisateur") : `Modifier ${target?.name ?? ""}`}
        size="md"
        footer={
          <>
            <Button onClick={() => setEditing(null)}>{tr("Annuler")}</Button>
            <Button variant="primary" loading={saving} onClick={() => void save()} disabled={(isNew ? !first.trim() || !last.trim() || !newEmail.trim() : !form.name.trim() || !form.email.trim()) || (isNew ? form.password.length < 8 : !!form.password && form.password.length < 8)}>
              {isNew ? tr("Créer l'utilisateur") : tr("Enregistrer")}
            </Button>
          </>
        }
      >
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {secure && <AvatarField name={isNew ? newName : form.name} value={form.avatar} onChange={(avatar) => setForm({ ...form, avatar })} />}
          <div className="grid gap-4 sm:grid-cols-2">
            {isNew ? (
              <>
                <Field label={tr("Prénom")} required>
                  <Input value={first} onChange={(e) => setFirst(e.target.value)} maxLength={60} autoFocus autoComplete="off" />
                </Field>
                <Field label={tr("Nom de famille")} required>
                  <Input value={last} onChange={(e) => setLast(e.target.value)} maxLength={59} autoComplete="off" />
                </Field>
              </>
            ) : (
              <Field label={tr("Nom")} required>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
            )}
            {!(isNew && withMailbox) && (
              <Field label={tr("E-mail")} required>
                <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="off" />
              </Field>
            )}
          </div>
          {isNew && withMailbox && (
            <>
              <Field
                label={tr("Adresse e-mail")}
                required
                hint={tr(
                  boxExists
                    ? "Cette boîte existe déjà : elle est gardée avec son mot de passe, seul le compte est créé."
                    : "Sa boîte est créée avec le compte, la signature est prête. La même adresse et le même mot de passe servent à se connecter.",
                )}
              >
                <div className="relative" dir="ltr">
                  <Input
                    value={box}
                    onChange={(e) => setAddress(e.target.value.toLowerCase().replace(/\s+/g, "").replace(/@.*$/, ""))}
                    className="pe-[118px]"
                    dir="ltr"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete="off"
                  />
                  <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-sm text-fg/40">@psiprod.com</span>
                </div>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={tr("Téléphone")}>
                  <PhoneField value={form.phone} onChange={(phone) => setForm((f) => ({ ...f, phone }))} aria-label={tr("Téléphone")} />
                </Field>
                <Field label={tr("Fonction")}>
                  <Input value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} maxLength={120} dir="auto" autoComplete="off" />
                </Field>
              </div>
            </>
          )}
          {!!data?.team?.length && (
            <Field label={tr("Profil de la page Équipe")} hint={tr("La photo de ce profil est aussi celle du compte et de l'e-mail. Dans le live chat, le client voit son nom, son poste et sa photo.")}>
              <Select
                value={form.team_id ?? ""}
                onChange={(e) => {
                  const p = data.team?.find((x) => x.id === Number(e.target.value));
                  if (isNew && p && !newName) setName(p.name);
                  setForm({ ...form, team_id: p?.id ?? null, name: form.name.trim() || p?.name || "" });
                }}
              >
                <option value="">{tr("Aucun")}</option>
                {data.team.map((p) => (
                  <option key={p.id} value={p.id}>
                    {[p.name, p[`role_${uiLang()}`] || p.role_fr].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label={tr("Rôle")} hint={self ? tr("Vous ne pouvez pas modifier votre propre rôle.") : ROLES.find((r) => r.value === form.role)?.text}>
            <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} disabled={self}>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {trNode(r.label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={isNew ? tr("Mot de passe") : tr("Nouveau mot de passe")}
            required={isNew}
            hint={isNew ? tr("Au moins 8 caractères. Transmettez-le de façon privée ; la personne pourra le changer dans Mon compte.") : tr("Laissez vide pour garder le mot de passe actuel. S'il est changé, toutes ses sessions sont fermées.")}
          >
            <NewPassword value={form.password} onChange={(password) => setForm({ ...form, password })} required={isNew} />
          </Field>
          {!isNew && form.password && hasBox && <BothPasswords email={form.email} of="mail" checked={both} onChange={setBoth} />}
          {target && secure && (
            <div className="rounded-xl border border-fg/[0.08] p-4">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Icon name="shield" className="h-4 w-4 text-fg/50" /> {tr("Sécurité du compte")}
              </p>
              <p className="mt-1 text-xs text-fg/55">
                {target.totp_enabled ? tr("Double authentification activée") : tr("Double authentification désactivée")} · {target.passkeys ? `${target.passkeys} clé(s) Face ID / Touch ID` : tr("aucune clé Face ID")}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {data?.mail && (
                  <Button size="sm" icon="mail" loading={busy === "mail"} onClick={() => void sendReset(target)}>
                    {tr("Envoyer un lien de réinitialisation")}
                  </Button>
                )}
                {(target.totp_enabled || !!target.passkeys) && (
                  <Button size="sm" variant="ghost" icon="refresh" loading={busy === "security"} onClick={() => void resetSecurity(target)}>
                    {tr("Réinitialiser 2FA et Face ID")}
                  </Button>
                )}
              </div>
            </div>
          )}
          <button type="submit" className="hidden" />
        </form>
      </Modal>
    </>
  );
}

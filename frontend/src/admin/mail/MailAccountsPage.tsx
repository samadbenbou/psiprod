import { useState } from "react";
import { ApiError, api } from "../../lib/api";
import { tr } from "../i18n";
import { BothPasswords, bothByDefault } from "../BothPasswords";
import { Avatar, PasswordStrength, generatePassword } from "../security-ui";
import { Badge, Button, Field, IconButton, Input, Loading, Modal, PageHeader, PasswordInput, Select, formatDate, useFeedback, useLoad } from "../ui";
import { CheckCard } from "./CheckCard";
import { installSignature } from "./install-signature";
import { ReceivingCard } from "./ReceivingCard";
import { TeamSignatures } from "./TeamSignatures";

type MailRole = "admin" | "user";

type Mailbox = {
  /** The admin has a user with this address. */
  admin_user?: boolean;
  id: number;
  email: string;
  display_name: string;
  role: MailRole;
  is_active: boolean;
  created_at: string;
  unread: number;
  total: number;
  totp_enabled: boolean;
  photo?: string;
};

const USERNAME_RE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;
const EMPTY = { username: "", display_name: "", password: "", role: "user" as MailRole, is_active: true };
const LAST_ADMIN_MESSAGE = "Impossible : ce compte est le dernier administrateur actif.";
const SHARED_MESSAGE = "Impossible : contact@psiprod.com reçoit les messages du site et ceux des adresses qui n'ont pas de boîte.";
/** Refusals the server explains with a code. */
const refusal = (e: unknown) => (e instanceof ApiError ? { last_admin: LAST_ADMIN_MESSAGE, shared_mailbox: SHARED_MESSAGE }[String(e.data?.error)] : undefined);

/** Mailboxes @psiprod.com: the accounts people use to sign in at mail.psiprod.com. */
export default function MailAccountsPage() {
  const fb = useFeedback();
  const { data, loading, reload } = useLoad<{ items: Mailbox[] }>("admin/mail-accounts");
  const [editing, setEditing] = useState<Mailbox | "new" | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [both, setBoth] = useState(false);
  const [saving, setSaving] = useState(false);
  const [signatures, setSignatures] = useState(false);

  const isNew = editing === "new";
  const target = editing && editing !== "new" ? editing : null;
  const items = data?.items ?? [];

  const open = (m: Mailbox | "new") => {
    setEditing(m);
    setBoth(m !== "new" && bothByDefault(m.email));
    setForm(
      m === "new"
        ? EMPTY
        : { username: m.email.split("@")[0], display_name: m.display_name, password: "", role: m.role, is_active: m.is_active },
    );
  };

  const copy = (value: string) => {
    void navigator.clipboard?.writeText(value);
    fb.success(tr("Mot de passe copié"));
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      if (editing === "new") {
        const r = await api<{ item: Mailbox }>("admin/mail-accounts", {
          method: "POST",
          json: { username: form.username.trim().toLowerCase(), display_name: form.display_name, password: form.password, role: form.role },
        });
        await installSignature(r.item.id);
        fb.success(tr("Compte {email} créé. Transmettez le mot de passe de façon privée.", { email: r.item.email }));
      } else {
        const json: Record<string, unknown> = { display_name: form.display_name };
        if (form.password) Object.assign(json, { password: form.password, both: both && editing.admin_user });
        if (form.is_active !== editing.is_active) json.is_active = form.is_active;
        if (form.role !== editing.role) json.role = form.role;
        await api(`admin/mail-accounts/${editing.id}`, { method: "PATCH", json });
        fb.success(form.password ? tr("Mot de passe modifié : les sessions ouvertes de ce compte sont fermées.") : tr("Compte mail enregistré"));
      }
      setEditing(null);
      void reload();
    } catch (e) {
      const why = refusal(e);
      fb.error(why ? tr(why) : e);
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (m: Mailbox) => {
    try {
      await api(`admin/mail-accounts/${m.id}`, { method: "PATCH", json: { is_active: !m.is_active } });
      fb.success(m.is_active ? tr("Compte {email} désactivé : il ne reçoit plus de messages.", { email: m.email }) : tr("Compte {email} activé", { email: m.email }));
      void reload();
    } catch (e) {
      const why = refusal(e);
      fb.error(why ? tr(why) : e);
    }
  };

  const resetTwoFactor = async (m: Mailbox) => {
    const ok = await fb.confirm({
      title: tr("Désactiver la double authentification ?"),
      text: tr("{email} pourra se connecter avec son mot de passe seul, puis réactiver la double authentification. À utiliser si le titulaire a perdu son téléphone et ses codes de secours.", { email: m.email }),
      confirmLabel: tr("Désactiver"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`admin/mail-accounts/${m.id}`, { method: "PATCH", json: { reset_two_factor: true } });
      fb.success(tr("Double authentification désactivée"));
      setEditing(null);
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };

  const remove = async (m: Mailbox) => {
    const ok = await fb.confirm({
      title: tr("Supprimer ce compte mail ?"),
      text: tr("{email} et tous ses messages (reçus et envoyés) seront supprimés définitivement.", { email: m.email }),
      confirmLabel: tr("Supprimer"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`admin/mail-accounts/${m.id}`, { method: "DELETE" });
      fb.success(tr("Compte mail supprimé"));
      void reload();
    } catch (e) {
      const why = refusal(e);
      fb.error(why ? tr(why) : e);
    }
  };

  const username = form.username.trim().toLowerCase().replace(/@psiprod\.com$/, "");
  const valid = isNew
    ? USERNAME_RE.test(username) && form.password.length >= 8
    : form.password.length === 0 || form.password.length >= 8;

  return (
    <>
      <PageHeader
        title={tr("Comptes mail")}
        description={tr("Les boîtes @psiprod.com. Leurs titulaires se connectent sur mail.psiprod.com avec leur adresse et leur mot de passe.")}
        actions={
          <>
            {items.length > 0 && (
              <Button icon="edit" onClick={() => setSignatures(true)}>
                {tr("Signatures")}
              </Button>
            )}
            <Button variant="primary" icon="plus" onClick={() => open("new")}>
              {tr("Nouveau compte")}
            </Button>
          </>
        }
      />
      {loading && !data ? (
        <Loading />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-fg/[0.12] p-10 text-center">
          <p className="text-sm font-medium">{tr("Aucun compte mail pour le moment")}</p>
          <p className="mt-1 text-sm text-fg/50">{tr("Créez par exemple ceo@psiprod.com, hr@psiprod.com ou contact@psiprod.com.")}</p>
          <Button variant="primary" icon="plus" className="mt-4" onClick={() => open("new")}>
            {tr("Nouveau compte")}
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-fg/[0.07] bg-surface">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-fg/[0.06] text-xs text-fg/45">
                <th className="px-5 py-3 text-start font-medium">{tr("Compte")}</th>
                <th className="px-5 py-3 text-start font-medium">{tr("Rôle")}</th>
                <th className="px-5 py-3 text-start font-medium">{tr("Statut")}</th>
                <th className="px-5 py-3 text-start font-medium">{tr("Messages")}</th>
                <th className="px-5 py-3 text-start font-medium">{tr("Créé le")}</th>
                <th className="w-28" />
              </tr>
            </thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id} className="border-b border-fg/[0.05] last:border-0">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={m.display_name || m.email} src={m.photo} size={38} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{m.email}</p>
                        <p className="truncate text-xs text-fg/50">{m.display_name || "—"}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    {m.role === "admin" ? <Badge tone="amber">{tr("Administrateur")}</Badge> : <Badge>{tr("Utilisateur")}</Badge>}
                  </td>
                  <td className="px-5 py-3">
                    {m.is_active ? <Badge tone="green">{tr("Actif")}</Badge> : <Badge>{tr("Désactivé")}</Badge>} {m.totp_enabled && <Badge>2FA</Badge>}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2 text-fg/60">
                      <span>{tr("{n} message(s)", { n: m.total })}</span>
                      {m.unread > 0 && <Badge tone="red">{tr("{n} non lu(s)", { n: m.unread })}</Badge>}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-fg/60">{formatDate(m.created_at, false)}</td>
                  <td className="px-3">
                    <div className="flex justify-end gap-1">
                      <IconButton icon="edit" label={tr("Modifier {email}", { email: m.email })} onClick={() => open(m)} />
                      <IconButton icon={m.is_active ? "lock" : "check"} label={m.is_active ? tr("Désactiver {email}", { email: m.email }) : tr("Activer {email}", { email: m.email })} onClick={() => void toggle(m)} />
                      <IconButton icon="trash" label={tr("Supprimer {email}", { email: m.email })} onClick={() => void remove(m)} className="hover:text-brand" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <ReceivingCard mailboxes={items.filter((m) => m.is_active).length} />}
      {data && <CheckCard onRecovered={() => void reload()} />}

      {signatures && <TeamSignatures onClose={() => setSignatures(false)} />}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={isNew ? tr("Nouveau compte mail") : tr("Modifier {email}", { email: target?.email ?? "" })}
        size="md"
        footer={
          <>
            <Button onClick={() => setEditing(null)}>{tr("Annuler")}</Button>
            <Button variant="primary" loading={saving} onClick={() => void save()} disabled={!valid}>
              {isNew ? tr("Créer le compte") : tr("Enregistrer")}
            </Button>
          </>
        }
      >
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) void save();
          }}
        >
          <Field label={tr("Adresse e-mail")} required hint={isNew ? tr("Lettres minuscules, chiffres, points et tirets. L'adresse se termine par @psiprod.com.") : undefined}>
            {isNew ? (
              <div className="relative">
                <Input
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s+/g, "") })}
                  className="pe-[104px]"
                  placeholder="ceo"
                  autoFocus
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                />
                <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-sm text-fg/40">@psiprod.com</span>
              </div>
            ) : (
              <Input value={target?.email ?? ""} disabled readOnly />
            )}
          </Field>
          <Field label={tr("Nom affiché")} hint={tr("Le nom que les destinataires voient à côté de l'adresse (ex. « PSIPROD »).")}>
            <Input value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} placeholder="PSIPROD" />
          </Field>
          <Field
            label={tr("Rôle")}
            hint={
              isNew && items.length === 0
                ? tr("Première boîte du domaine : elle devient automatiquement administrateur.")
                : tr("Un administrateur actif doit toujours exister. Les messages adressés à une adresse sans boîte vont à contact@psiprod.com.")
            }
          >
            <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as MailRole })}>
              <option value="user">{tr("Utilisateur")}</option>
              <option value="admin">{tr("Administrateur")}</option>
            </Select>
          </Field>
          <Field
            label={isNew ? tr("Mot de passe") : tr("Nouveau mot de passe")}
            required={isNew}
            hint={isNew ? tr("Au moins 8 caractères. Transmettez-le de façon privée ; le titulaire pourra le changer dans les paramètres du webmail.") : tr("Laissez vide pour garder le mot de passe actuel. S'il est changé, toutes ses sessions webmail sont fermées.")}
          >
            <div>
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <PasswordInput value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
                </div>
                <Button type="button" icon="key" onClick={() => setForm({ ...form, password: generatePassword() })} title={tr("Générer un mot de passe fort")}>
                  {tr("Générer")}
                </Button>
                {form.password && <IconButton type="button" icon="copy" label={tr("Copier le mot de passe")} onClick={() => copy(form.password)} />}
              </div>
              <PasswordStrength value={form.password} />
            </div>
          </Field>
          {target?.admin_user && form.password && <BothPasswords email={target.email} of="admin" checked={both} onChange={setBoth} />}
          {target && (
            <Field label={tr("Statut")} hint={target.is_active ? tr("Désactivé, le compte ne peut plus se connecter et les nouveaux messages sont ignorés.") : tr("Réactivé, le compte reçoit à nouveau les messages qui lui sont adressés.")}>
              <div className="flex items-center gap-3">
                <Button type="button" size="sm" icon={form.is_active ? "lock" : "check"} onClick={() => setForm({ ...form, is_active: !form.is_active })}>
                  {form.is_active ? tr("Actif — cliquer pour désactiver") : tr("Désactivé — cliquer pour activer")}
                </Button>
              </div>
            </Field>
          )}
          {target?.totp_enabled && (
            <Field label={tr("Double authentification")} hint={tr("Active : un code est demandé à chaque connexion au webmail.")}>
              <Button type="button" size="sm" icon="lock" onClick={() => void resetTwoFactor(target)}>
                {tr("Désactiver la double authentification")}
              </Button>
            </Field>
          )}
          <button type="submit" className="hidden" />
        </form>
      </Modal>
    </>
  );
}

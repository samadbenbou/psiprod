/** Whose accounts and posts are on screen: PSIPROD's own, or those of a client it publishes for. */
import { useCallback, useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { tr } from "../i18n";
import { Button, Field, IconButton, Input, Modal, useFeedback } from "../ui";
import type { ClientId, SocialClient } from "./shared";

const KEPT = "psi-social-client";
const OURS = "PSIPROD";

export const clientName = (clients: SocialClient[], id: ClientId) => (id === null ? OURS : (clients.find((c) => c.id === id)?.name ?? "?"));

const kept = (): ClientId => {
  try {
    return Number(localStorage.getItem(KEPT)) || null;
  } catch {
    return null;
  }
};

/** The client chosen last on this device, also after the sign-in at a network. `clients` is undefined until they are read. */
export function useClient(clients: SocialClient[] | undefined): [ClientId, (id: ClientId) => void] {
  const [id, setId] = useState(kept);
  const choose = useCallback((to: ClientId) => {
    setId(to);
    try {
      if (to === null) localStorage.removeItem(KEPT);
      else localStorage.setItem(KEPT, String(to));
    } catch {
      /* private window: the choice lasts as long as the page */
    }
  }, []);
  // Deleted meanwhile.
  return [clients && !clients.some((c) => c.id === id) ? null : id, choose];
}

type Props = { clients: SocialClient[]; value: ClientId; onChange: (id: ClientId) => void; className?: string; /** May add, rename and delete clients. */ edit?: boolean; reload?: () => Promise<void> };

export function ClientSwitch({ clients, value, onChange, className, edit, reload }: Props) {
  const fb = useFeedback();
  const [form, setForm] = useState<{ id: ClientId; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  if (!clients.length && !edit) return null;
  const now = clients.find((c) => c.id === value);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const { client } = await api<{ client: SocialClient }>(form.id ? `admin/social/clients/${form.id}` : "admin/social/clients", { method: form.id ? "PUT" : "POST", json: { name: form.name } });
      await reload?.();
      onChange(client.id);
      setForm(null);
    } catch (err) {
      fb.error(err);
    } finally {
      setSaving(false);
    }
  };
  const remove = async (c: SocialClient) => {
    if (!(await fb.confirm({ title: tr("Supprimer {name} ?", { name: c.name }), text: "Ses brouillons et l’historique de ses publications sont supprimés de PSIPROD. Rien n’est supprimé sur les réseaux.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/social/clients/${c.id}`, { method: "DELETE" });
      onChange(null);
      await reload?.();
    } catch (err) {
      fb.error(err);
    }
  };
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div role="group" aria-label={tr("Client")} className="-my-1 flex min-w-0 flex-1 gap-2 overflow-x-auto py-1 [scrollbar-width:none]">
        {[{ id: null, name: OURS }, ...clients].map((c) => (
          <button
            key={c.id ?? 0}
            type="button"
            aria-pressed={c.id === value}
            onClick={() => onChange(c.id)}
            className={cn("h-9 max-w-52 shrink-0 truncate rounded-full border px-4 text-sm font-medium transition-colors", c.id === value ? "border-brand bg-brand/10 text-brand" : "border-fg/10 text-fg/65 hover:border-brand/40")}
          >
            <bdi>{c.name}</bdi>
          </button>
        ))}
        {edit && (
          <button type="button" onClick={() => setForm({ id: null, name: "" })} className="h-9 shrink-0 rounded-full border border-dashed border-fg/20 px-4 text-sm font-medium text-fg/60 hover:border-brand hover:text-brand">
            + {tr("Client")}
          </button>
        )}
      </div>
      {edit && now && (
        <>
          <IconButton icon="edit" label="Renommer" onClick={() => setForm({ id: now.id, name: now.name })} />
          <IconButton icon="trash" label="Supprimer" onClick={() => void remove(now)} className="hover:text-brand" />
        </>
      )}
      <Modal open={!!form} center title={form?.id ? "Renommer le client" : "Nouveau client"} onClose={() => setForm(null)}>
        <form onSubmit={(e) => void save(e)} className="space-y-4">
          <Field label="Nom du client" htmlFor="sc-name" hint="Ses comptes, publications et résultats restent séparés de ceux des autres.">
            <Input id="sc-name" autoFocus required maxLength={120} dir="auto" value={form?.name ?? ""} onChange={(e) => setForm((f) => f && { ...f, name: e.target.value })} />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" loading={saving} disabled={!form?.name.trim()}>
              {tr("Enregistrer")}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

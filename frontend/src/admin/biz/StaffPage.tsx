/** Personnel: team directory (poste, contact, statut, contrat), optional link to an admin account. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { MediaField } from "../media";
import { roleLabel } from "../roles";
import { Button, Empty, Field, Icon, Input, Modal, PageHeader, Select, Textarea, useFeedback } from "../ui";
import { CONTRACTS, STAFF_STATUS, dateFr, downloadCsv, money0 } from "./calc";
import { Menu, Pill, SearchInput, Tabs, Toolbar } from "./components";
import type { Staff } from "./types";

type UserLite = { id: number; name: string; email: string; role: string };

const DEPARTMENTS = ["Direction", "Création & direction artistique", "Design", "Développement", "Production vidéo", "3D & motion", "Contenu & rédaction", "Marketing", "Événementiel", "Administration & finance"];

export function StaffPage() {
  const fb = useFeedback();
  const [rows, setRows] = useState<Staff[] | null>(null);
  const [users, setUsers] = useState<UserLite[]>([]);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"active" | "on_leave" | "left" | "all">("active");
  const [dept, setDept] = useState("");
  const [edit, setEdit] = useState<Partial<Staff> | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ items: Staff[]; users: UserLite[] }>("admin/biz/staff");
      setRows(r.items);
      setUsers(r.users || []);
    } catch (e) {
      setRows([]);
      fb.error(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const depts = useMemo(() => [...new Set((rows || []).map((s) => s.department).filter(Boolean))].sort(), [rows]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter((p) => (tab === "all" || p.status === tab) && (!dept || p.department === dept) && (!s || `${p.name} ${p.role} ${p.department} ${p.email} ${p.phone} ${p.skills || ""}`.toLowerCase().includes(s)));
  }, [rows, q, tab, dept]);
  const active = (rows || []).filter((s) => s.status !== "left");
  const payroll = active.reduce((a, s) => a + (s.monthly_cost || 0), 0);

  const remove = async (s: Staff) => {
    if (!(await fb.confirm({ title: `Supprimer la fiche de ${s.name} ?`, text: "Préférez le statut « Parti » pour garder l’historique.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/biz/staff/${s.id}`, { method: "DELETE" });
      fb.success("Fiche supprimée.");
      void load();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader
        title="Personnel"
        description="Équipe interne et freelances : poste, coordonnées, statut, contrat, accès au tableau de bord et notes de permissions."
        actions={
          <>
            <Button
              icon="download"
              disabled={!list.length}
              onClick={() =>
                downloadCsv(
                  "personnel.csv",
                  ["Nom", "Poste", "Département", "E-mail", "Téléphone", "Statut", "Contrat", "Entrée", "Coût mensuel"],
                  list.map((s) => [s.name, s.role, s.department, s.email, s.phone, STAFF_STATUS[s.status]?.label, CONTRACTS[s.contract], s.start_date, s.monthly_cost]),
                )
              }
            >
              Export CSV
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
              Ajouter un membre
            </Button>
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Membres actifs" value={String((rows || []).filter((s) => s.status === "active").length)} icon="team" tone="success" />
        <StatTile label="En congé" value={String((rows || []).filter((s) => s.status === "on_leave").length)} icon="calendar" tone="warning" />
        <StatTile label="Freelances" value={String(active.filter((s) => s.contract === "freelance").length)} icon="briefcase" />
        <StatTile label="Masse salariale (mensuelle)" value={money0(payroll)} icon="coins" sub="Coûts renseignés sur les fiches" />
      </div>
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "active", label: "Actifs", count: (rows || []).filter((s) => s.status === "active").length },
          { id: "on_leave", label: "En congé", count: (rows || []).filter((s) => s.status === "on_leave").length },
          { id: "left", label: "Partis", count: (rows || []).filter((s) => s.status === "left").length },
          { id: "all", label: "Tous", count: rows?.length },
        ]}
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder="Nom, poste, compétence…" className="w-full sm:w-80" />
        <Select value={dept} onChange={(e) => setDept(e.target.value)} className="w-auto min-w-[200px]" aria-label="Département">
          <option value="">Tous les départements</option>
          {depts.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </Select>
      </Toolbar>
      {rows !== null && !list.length ? (
        <Empty
          icon="team"
          title={rows.length ? "Aucun résultat" : "Aucun membre enregistré"}
          text={rows.length ? undefined : "Ajoutez vos développeurs, designers, directeur de création, vidéastes, rédacteurs…"}
          action={
            !rows.length ? (
              <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
                Ajouter un membre
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(rows === null ? Array.from({ length: 6 }, () => null) : list).map((s, i) =>
            !s ? (
              <div key={i} className="h-44 animate-pulse rounded-2xl border border-fg/[0.07] bg-surface" />
            ) : (
              <article key={s.id} className="flex flex-col rounded-2xl border border-fg/[0.07] bg-surface p-5">
                <div className="flex items-start gap-3">
                  {s.photo ? (
                    <img src={s.photo} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-fg/[0.06] text-sm font-bold text-fg/60">
                      {s.name
                        .split(/\s+/)
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => setEdit(s)} className="block max-w-full truncate text-left font-semibold hover:text-brand-600">
                      {s.name}
                    </button>
                    <p className="truncate text-sm text-fg/55">{s.role || "—"}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Pill tone={STAFF_STATUS[s.status]?.tone}>{STAFF_STATUS[s.status]?.label}</Pill>
                      <Pill dot={false}>{CONTRACTS[s.contract] || s.contract}</Pill>
                    </div>
                  </div>
                  <Menu
                    items={[
                      { label: "Modifier", icon: "edit", onClick: () => setEdit(s) },
                      ...(s.email ? [{ label: "Écrire un e-mail", icon: "mail", onClick: () => (window.location.href = `mailto:${s.email}`) }] : []),
                      { label: "", divider: true },
                      { label: "Supprimer", icon: "trash", danger: true, onClick: () => remove(s) },
                    ]}
                  />
                </div>
                <dl className="mt-4 space-y-1.5 text-[13px] text-fg/65">
                  {s.department && (
                    <div className="flex items-center gap-2">
                      <Icon name="layers" className="h-4 w-4 text-fg/35" />
                      {s.department}
                    </div>
                  )}
                  {s.email && (
                    <div className="flex items-center gap-2 truncate">
                      <Icon name="mail" className="h-4 w-4 shrink-0 text-fg/35" />
                      <a href={`mailto:${s.email}`} className="truncate hover:text-fg">
                        {s.email}
                      </a>
                    </div>
                  )}
                  {s.phone && (
                    <div className="flex items-center gap-2">
                      <Icon name="whatsapp" className="h-4 w-4 text-fg/35" />
                      {s.phone}
                    </div>
                  )}
                  {s.start_date && (
                    <div className="flex items-center gap-2">
                      <Icon name="calendar" className="h-4 w-4 text-fg/35" />
                      Depuis le {dateFr(s.start_date)}
                    </div>
                  )}
                </dl>
                {(s.skills || s.user_role || s.documents) && (
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
                    {(s.skills || "")
                      .split(/[,\n]/)
                      .map((x) => x.trim())
                      .filter(Boolean)
                      .slice(0, 5)
                      .map((sk) => (
                        <span key={sk} className="rounded-md bg-fg/[0.05] px-2 py-0.5 text-[11.5px] text-fg/65">
                          {sk}
                        </span>
                      ))}
                    {s.user_role && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/10 px-2 py-0.5 text-[11.5px] text-sky-700">
                        <Icon name="shield" className="h-3 w-3" /> {roleLabel(s.user_role)}
                      </span>
                    )}
                    {!!s.documents && <span className="text-[11.5px] text-fg/45">· {s.documents} dossier(s)</span>}
                  </div>
                )}
              </article>
            ),
          )}
        </div>
      )}
      <StaffModal
        person={edit}
        users={users}
        onClose={() => setEdit(null)}
        onSaved={() => {
          setEdit(null);
          void load();
        }}
      />
    </div>
  );
}

function StaffModal({ person, users, onClose, onSaved }: { person: Partial<Staff> | null; users: UserLite[]; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState<Partial<Staff>>({});
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (person) {
      setF({ status: "active", contract: "cdi", name: "", role: "", department: "", email: "", phone: "", photo: "", skills: "", permissions: "", notes: "", start_date: null, monthly_cost: null, user_id: null, ...person });
      setTried(false);
    }
  }, [person]);
  const set = <K extends keyof Staff>(k: K, v: Staff[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setTried(true);
    if (!f.name?.trim()) return;
    setSaving(true);
    try {
      const body = { ...f, monthly_cost: f.monthly_cost === null || f.monthly_cost === undefined || (f.monthly_cost as unknown) === "" ? "" : f.monthly_cost };
      if (f.id) await api(`admin/biz/staff/${f.id}`, { method: "PUT", json: body });
      else await api("admin/biz/staff", { method: "POST", json: body });
      fb.success("Fiche enregistrée.");
      onSaved();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!person}
      onClose={onClose}
      size="lg"
      title={f.id ? f.name : "Nouveau membre"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={save}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom complet" required>
          <Input value={f.name || ""} onChange={(e) => set("name", e.target.value)} className={cn(tried && !f.name?.trim() && "border-brand")} autoFocus />
        </Field>
        <Field label="Poste">
          <Input value={f.role || ""} onChange={(e) => set("role", e.target.value)} placeholder="Directeur de création, monteur, développeur…" />
        </Field>
        <Field label="Département">
          <Input value={f.department || ""} onChange={(e) => set("department", e.target.value)} list="staff-depts" />
          <datalist id="staff-depts">
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </Field>
        <Field label="Statut">
          <Select value={f.status} onChange={(e) => set("status", e.target.value as Staff["status"])}>
            {Object.entries(STAFF_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="E-mail">
          <Input type="email" value={f.email || ""} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="Téléphone">
          <Input type="tel" value={f.phone || ""} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="Contrat">
          <Select value={f.contract} onChange={(e) => set("contract", e.target.value)}>
            {Object.entries(CONTRACTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date d’entrée">
          <Input type="date" value={f.start_date || ""} onChange={(e) => set("start_date", e.target.value || null)} />
        </Field>
        <Field label="Coût mensuel (MAD)" hint="Salaire chargé ou forfait freelance — visible uniquement par l’administration et la finance.">
          <Input type="number" step="0.01" min={0} value={f.monthly_cost ?? ""} onChange={(e) => set("monthly_cost", e.target.value === "" ? null : Number(e.target.value))} />
        </Field>
        <Field label="Compte du tableau de bord" hint="Associe la fiche à un utilisateur (ses accès dépendent de son rôle).">
          <Select value={f.user_id ?? ""} onChange={(e) => set("user_id", Number(e.target.value) || null)}>
            <option value="">— Aucun —</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} — {roleLabel(u.role)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Compétences" hint="Séparées par des virgules (ex. After Effects, Cinema 4D, React)." className="sm:col-span-2">
          <Input value={f.skills || ""} onChange={(e) => set("skills", e.target.value)} />
        </Field>
        <Field label="Affectations & permissions" hint="Projets, documents ou droits particuliers (note interne)." className="sm:col-span-2">
          <Textarea rows={2} value={f.permissions || ""} onChange={(e) => set("permissions", e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <MediaField label="Photo" value={f.photo || ""} onChange={(v) => set("photo", v)} aspect="aspect-square max-w-[140px]" />
        </div>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea rows={2} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

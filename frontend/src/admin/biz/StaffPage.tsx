/** Personnel: team directory (poste, contact, statut, contrat), optional link to an admin account. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { MediaField } from "../media";
import { roleLabel } from "../roles";
import { Button, Empty, Field, Icon, Input, Modal, PageHeader, Select, Textarea, useFeedback } from "../ui";
import { CONTRACTS, STAFF_STATUS, dateFr, downloadCsv, money0 } from "./calc";
import { Menu, Pill, SearchInput, Tabs, Toolbar } from "./components";
import type { Staff } from "./types";
import { tr, trNode } from "../i18n";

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
        title={tr("Personnel")}
        description={tr("Équipe interne et freelances : poste, coordonnées, statut, contrat, accès au tableau de bord et notes de permissions.")}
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
              {tr("Export CSV")}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
              {tr("Ajouter un membre")}
            </Button>
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={tr("Membres actifs")} value={String((rows || []).filter((s) => s.status === "active").length)} icon="team" tone="success" />
        <StatTile label={tr("En congé")} value={String((rows || []).filter((s) => s.status === "on_leave").length)} icon="calendar" tone="warning" />
        <StatTile label={tr("Freelances")} value={String(active.filter((s) => s.contract === "freelance").length)} icon="briefcase" />
        <StatTile label={tr("Masse salariale (mensuelle)")} value={money0(payroll)} icon="coins" sub={tr("Coûts renseignés sur les fiches")} />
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
        <SearchInput value={q} onChange={setQ} placeholder={tr("Nom, poste, compétence…")} className="w-full sm:w-80" />
        <Select value={dept} onChange={(e) => setDept(e.target.value)} className="w-auto min-w-[200px]" aria-label={tr("Département")}>
          <option value="">{tr("Tous les départements")}</option>
          {depts.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </Select>
      </Toolbar>
      {rows !== null && !list.length ? (
        <Empty
          icon="team"
          title={rows.length ? tr("Aucun résultat") : tr("Aucun membre enregistré")}
          text={rows.length ? undefined : tr("Ajoutez vos développeurs, designers, directeur de création, vidéastes, rédacteurs…")}
          action={
            !rows.length ? (
              <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
                {tr("Ajouter un membre")}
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
                    <button type="button" onClick={() => setEdit(s)} className="block max-w-full truncate text-start font-semibold hover:text-brand-600">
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
                      { label: "Imprimer un document", icon: "printer", to: `/admin/hr-documents/new?staff=${s.id}` },
                      { label: "Bulletin de paie", icon: "receipt", to: `/admin/hr-documents/new?staff=${s.id}&type=payslip` },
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
                      {tr("Depuis le")} {dateFr(s.start_date)}
                    </div>
                  )}
                </dl>
                {(s.skills || s.user_role || s.documents || s.hr_documents) && (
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
                    {!!s.documents && <span className="text-[11.5px] text-fg/45">· {s.documents} {tr("dossier(s)")}</span>}
                    {!!s.hr_documents && <span className="text-[11.5px] text-fg/45">· {s.hr_documents} {tr("document(s) RH")}</span>}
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
  const nav = useNavigate();
  const [f, setF] = useState<Partial<Staff>>({});
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const [hr, setHr] = useState(false);
  useEffect(() => {
    if (person) {
      setF({ status: "active", contract: "cdi", name: "", role: "", department: "", email: "", phone: "", photo: "", skills: "", permissions: "", notes: "", start_date: null, monthly_cost: null, user_id: null, ...person });
      setTried(false);
      setHr(false);
    }
  }, [person]);
  const set = <K extends keyof Staff>(k: K, v: Staff[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setTried(true);
    if (!f.name?.trim()) return;
    setSaving(true);
    try {
      const empty = (v: unknown) => v === null || v === undefined || v === "";
      const body = { ...f, monthly_cost: empty(f.monthly_cost) ? "" : f.monthly_cost, base_salary: empty(f.base_salary) ? "" : f.base_salary };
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
      title={f.id ? f.name : tr("Nouveau membre")}
      footer={
        <>
          {f.id && (
            <Button icon="printer" className="sm:me-auto" onClick={() => nav(`/admin/hr-documents/new?staff=${f.id}`)}>
              {tr("Imprimer un document")}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={save}>
            {tr("Enregistrer")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tr("Nom complet")} required>
          <Input value={f.name || ""} onChange={(e) => set("name", e.target.value)} className={cn(tried && !f.name?.trim() && "border-brand")} autoFocus />
        </Field>
        <Field label={tr("Poste")}>
          <Input value={f.role || ""} onChange={(e) => set("role", e.target.value)} placeholder={tr("Directeur de création, monteur, développeur…")} />
        </Field>
        <Field label={tr("Département")}>
          <Input value={f.department || ""} onChange={(e) => set("department", e.target.value)} list="staff-depts" />
          <datalist id="staff-depts">
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </Field>
        <Field label={tr("Statut")}>
          <Select value={f.status} onChange={(e) => set("status", e.target.value as Staff["status"])}>
            {Object.entries(STAFF_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {trNode(v.label)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("E-mail")}>
          <Input type="email" value={f.email || ""} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label={tr("Téléphone")}>
          <Input type="tel" value={f.phone || ""} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label={tr("Contrat")}>
          <Select value={f.contract} onChange={(e) => set("contract", e.target.value)}>
            {Object.entries(CONTRACTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Date d’entrée")}>
          <Input type="date" value={f.start_date || ""} onChange={(e) => set("start_date", e.target.value || null)} />
        </Field>
        <Field label={tr("Coût mensuel (MAD)")} hint={tr("Salaire chargé ou forfait freelance — visible uniquement par l’administration et la finance.")}>
          <Input type="number" step="0.01" min={0} value={f.monthly_cost ?? ""} onChange={(e) => set("monthly_cost", e.target.value === "" ? null : Number(e.target.value))} />
        </Field>
        <Field label={tr("Compte du tableau de bord")} hint={tr("Associe la fiche à un utilisateur (ses accès dépendent de son rôle).")}>
          <Select value={f.user_id ?? ""} onChange={(e) => set("user_id", Number(e.target.value) || null)}>
            <option value="">{tr("— Aucun —")}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} — {roleLabel(u.role)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Compétences")} hint={tr("Séparées par des virgules (ex. After Effects, Cinema 4D, React).")} className="sm:col-span-2">
          <Input value={f.skills || ""} onChange={(e) => set("skills", e.target.value)} />
        </Field>
        <Field label={tr("Affectations & permissions")} hint={tr("Projets, documents ou droits particuliers (note interne).")} className="sm:col-span-2">
          <Textarea rows={2} value={f.permissions || ""} onChange={(e) => set("permissions", e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <MediaField label={tr("Photo")} value={f.photo || ""} onChange={(v) => set("photo", v)} aspect="aspect-square max-w-[140px]" />
        </div>
        <Field label={tr("Notes")} className="sm:col-span-2">
          <Textarea rows={2} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} />
        </Field>
        <div className="sm:col-span-2 rounded-xl border border-fg/[0.08]">
          <button type="button" onClick={() => setHr((v) => !v)} className="flex w-full items-center gap-2 px-4 py-3 text-start text-sm font-semibold" aria-expanded={hr}>
            <Icon name="idcard" className="h-4 w-4 text-fg/50" />
            {tr("Dossier RH")}
            <span className="text-xs font-normal text-fg/45">{tr("CIN, CNSS, salaire, situation familiale, RIB — repris dans les attestations et bulletins de paie")}</span>
            <Icon name={hr ? "up" : "down"} className="ms-auto h-4 w-4 shrink-0 text-fg/45" />
          </button>
          {hr && (
            <div className="grid gap-4 border-t border-fg/[0.06] p-4 sm:grid-cols-2">
              <Field label={tr("Civilité")}>
                <Select value={f.gender || ""} onChange={(e) => set("gender", e.target.value as Staff["gender"])}>
                  <option value="">—</option>
                  <option value="m">{tr("Monsieur")}</option>
                  <option value="f">{tr("Madame")}</option>
                </Select>
              </Field>
              <Field label={tr("Matricule")}>
                <Input value={f.matricule || ""} onChange={(e) => set("matricule", e.target.value)} />
              </Field>
              <Field label={tr("N° CIN")}>
                <Input value={f.cin || ""} onChange={(e) => set("cin", e.target.value.toUpperCase())} />
              </Field>
              <Field label={tr("N° d’immatriculation CNSS")}>
                <Input value={f.cnss_number || ""} inputMode="numeric" onChange={(e) => set("cnss_number", e.target.value)} />
              </Field>
              <Field label={tr("Date de naissance")}>
                <Input type="date" value={f.birth_date || ""} onChange={(e) => set("birth_date", e.target.value || null)} />
              </Field>
              <Field label={tr("Lieu de naissance")}>
                <Input value={f.birth_place || ""} onChange={(e) => set("birth_place", e.target.value)} />
              </Field>
              <Field label={tr("Nationalité")}>
                <Input value={f.nationality || ""} placeholder={tr("Marocaine")} onChange={(e) => set("nationality", e.target.value)} />
              </Field>
              <Field label={tr("Catégorie / échelon")}>
                <Input value={f.category || ""} onChange={(e) => set("category", e.target.value)} />
              </Field>
              <Field label={tr("Adresse")} className="sm:col-span-2">
                <Input value={f.address || ""} dir="auto" onChange={(e) => set("address", e.target.value)} />
              </Field>
              <Field label={tr("Ville")}>
                <Input value={f.city || ""} onChange={(e) => set("city", e.target.value)} />
              </Field>
              <Field label={tr("Date de sortie")} hint={tr("Pour le certificat de travail.")}>
                <Input type="date" value={f.end_date || ""} onChange={(e) => set("end_date", e.target.value || null)} />
              </Field>
              <Field label={tr("Salaire de base mensuel brut (MAD)")} hint={tr("Utilisé par les bulletins de paie et attestations de salaire.")}>
                <Input type="number" step="0.01" min={0} value={f.base_salary ?? ""} onChange={(e) => set("base_salary", e.target.value === "" ? null : Number(e.target.value))} />
              </Field>
              <Field label={tr("Situation familiale")}>
                <Select value={f.family_status || ""} onChange={(e) => set("family_status", e.target.value as Staff["family_status"])}>
                  <option value="">—</option>
                  <option value="single">{tr("Célibataire")}</option>
                  <option value="married">{tr("Marié(e)")}</option>
                  <option value="divorced">{tr("Divorcé(e)")}</option>
                  <option value="widowed">{tr("Veuf / veuve")}</option>
                </Select>
              </Field>
              <Field label={tr("Enfants à charge")}>
                <Input type="number" min={0} max={30} value={f.children ?? 0} onChange={(e) => set("children", Math.max(0, Math.round(Number(e.target.value) || 0)))} />
              </Field>
              <Field label={tr("Banque")}>
                <Input value={f.bank_name || ""} onChange={(e) => set("bank_name", e.target.value)} />
              </Field>
              <Field label={tr("RIB (24 chiffres)")} className="sm:col-span-2">
                <Input value={f.rib || ""} inputMode="numeric" onChange={(e) => set("rib", e.target.value)} />
              </Field>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

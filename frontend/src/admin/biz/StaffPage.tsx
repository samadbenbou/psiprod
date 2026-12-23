/** Personnel: team directory (poste, contact, statut, contrat), optional link to an admin account. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { StatTile } from "../charts";
import { roleLabel } from "../roles";
import { Button, Empty, Icon, PageHeader, Select, useFeedback } from "../ui";
import { CONTRACTS, STAFF_STATUS, dateFr, downloadCsv, money0 } from "./calc";
import { Menu, Pill, SearchInput, Tabs, Toolbar } from "./components";
import type { Staff } from "./types";
import { tr } from "../i18n";
import { StaffModal, type StaffDraft, type UserLite } from "../assistant/StaffForm";
import { usePrefill } from "../assistant/store";
import { useRowSelect } from "../select";

export function StaffPage() {
  const fb = useFeedback();
  const [rows, setRows] = useState<Staff[] | null>(null);
  const [users, setUsers] = useState<UserLite[]>([]);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"active" | "on_leave" | "left" | "all">("active");
  const [dept, setDept] = useState("");
  const [edit, setEdit] = useState<StaffDraft | null>(null);
  const [params, setParams] = useSearchParams();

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
  // ?open=ID (link from the assistant) opens that person's file.
  const openId = Number(params.get("open")) || 0;
  useEffect(() => {
    if (!openId || !rows) return;
    const s = rows.find((x) => x.id === openId);
    if (s) setEdit(s);
    setParams((p) => (p.delete("open"), p), { replace: true });
  }, [openId, rows, setParams]);
  // Staff data prepared by the assistant ("Modifier").
  usePrefill<StaffDraft>("staff", rows !== null, (d) => setEdit(d));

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

  const sel = useRowSelect({ rows: list, path: (r) => `admin/biz/staff/${r.id}`, swipe: true, text: "Préférez le statut « Parti » pour garder l’historique.", onDeleted: () => void load() });

  return (
    <div>
      {sel.bar}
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
              <article key={s.id} {...sel.row(s)} className="flex flex-col rounded-2xl border border-fg/[0.07] bg-surface p-5">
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
                {!!(s.skills || s.user_role || s.documents || s.hr_documents) && (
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

/** Everybody the agency talks to: prospects of the website, people added by the team and clients. */
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { useMedia } from "../../lib/media";
import { TOUCH_APP } from "../../lib/swipe";
import { dateFr, downloadCsv, money0 } from "../biz/calc";
import { Menu, Pill, TableWrap, Tabs, Td, Th, Toolbar, useSort, type MenuItem } from "../biz/components";
import { useAdmin } from "../context";
import { tr } from "../i18n";
import { Avatar } from "../security-ui";
import { useRowSelect } from "../select";
import { Button, Empty, Loading, PageHeader, SearchInput, Select, useFeedback, useLoad } from "../ui";
import { ContactModal, DealModal } from "./forms";
import { CONTACT_STATUS, NextPill, Owner, OwnerSelect, SOURCES, contactLabel, dealsText, matches, ownedBy, telUrl, useMeta, whatsappUrl } from "./shared";
import type { Contact, ContactStatus } from "./types";

const DELETE_TEXT = "L’historique est supprimé. Les affaires, les fiches clients et les devis sont conservés.";
/** Drawn at most: the search finds the others. */
const SHOWN = 300;

export default function ContactsPage() {
  const fb = useFeedback();
  const nav = useNavigate();
  const { user } = useAdmin();
  const meta = useMeta();
  const [sp, setSp] = useSearchParams();
  const { data, reload } = useLoad<{ items: Contact[] }>("admin/crm/contacts");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [tab, setTab] = useState<"" | ContactStatus>("");
  const [owner, setOwner] = useState("");
  const [source, setSource] = useState("");
  const [form, setForm] = useState<Partial<Contact> | null>(null);
  const [deal, setDeal] = useState<Contact | null>(null);
  const phone = useMedia("(max-width: 767px)");

  const asked = sp.get("new") === "1";
  useEffect(() => {
    if (!asked || !meta) return;
    setForm({});
    setSp({}, { replace: true });
  }, [asked, meta, setSp]);

  const all = useMemo(() => data?.items ?? [], [data]);
  const found = useMemo(() => all.filter((c) => ownedBy(owner, c.owner_id) && (!source || c.source === source) && matches(q, c.name, c.email, c.phone, c.phone.replace(/\s/g, ""), c.company, c.client_name, c.city)), [all, owner, source, q]);
  const list = useMemo(() => found.filter((c) => !tab || c.status === tab), [found, tab]);
  const { sorted, by } = useSort(list, { key: "last", dir: "desc" }, (c, k) => (k === "last" ? c.last_at : k === "open" ? c.open_amount : k === "won" ? c.won_amount : k === "company" ? c.company : contactLabel(c)));
  const rows = sorted.slice(0, SHOWN);
  const sel = useRowSelect({ rows, path: (c) => `admin/crm/contacts/${c.id}`, text: DELETE_TEXT, onDeleted: () => void reload(), swipe: phone && TOUCH_APP, edit: setForm });

  if (!data || !meta) return <Loading />;
  const remove = async (c: Contact) => {
    if (!(await fb.confirm({ title: "Supprimer ce contact ?", text: DELETE_TEXT, confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/crm/contacts/${c.id}`, { method: "DELETE" });
      fb.success("Contact supprimé.");
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const menu = (c: Contact): MenuItem[] => [
    ...(c.phone
      ? [
          { label: "Appeler", icon: "phone", onClick: () => void (window.location.href = telUrl(c.phone)) },
          { label: "WhatsApp", icon: "whatsapp", onClick: () => void window.open(whatsappUrl(c.phone), "_blank", "noopener") },
        ]
      : []),
    { label: "Nouvelle affaire", icon: "plus", onClick: () => setDeal(c) },
    { label: "Modifier", icon: "edit", onClick: () => setForm(c) },
    { label: "Supprimer", icon: "trash", danger: true, onClick: () => void remove(c) },
  ];
  const sources = [...new Set(all.map((c) => c.source).filter(Boolean))];

  return (
    <div>
      {sel.bar}
      <PageHeader
        title="Contacts"
        description="Clients et prospects au même endroit. Ceux qui écrivent ou réservent sur le site s’ajoutent tout seuls."
        actions={
          <>
            <Button
              icon="download"
              disabled={!sorted.length}
              onClick={() =>
                downloadCsv(
                  "contacts.csv",
                  ["Nom", "E-mail", "Téléphone", "Société", "Fonction", "Ville", "Statut", "Origine", "Responsable commercial", "En cours (MAD)", "Gagné (MAD)", "Dernière activité"].map((h) => tr(h)),
                  sorted.map((c) => [c.name, c.email, c.phone, c.company, c.job_title, c.city, tr(CONTACT_STATUS[c.status].label), tr(SOURCES[c.source] ?? c.source), c.owner_name, c.open_amount, c.won_amount, c.last_at]),
                )
              }
            >
              {tr("Export CSV")}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setForm({})}>
              {tr("Nouveau contact")}
            </Button>
          </>
        }
      />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[{ id: "" as const, label: "Tous", count: found.length }, ...(["lead", "qualified", "client", "inactive"] as const).map((s) => ({ id: s, label: ({ lead: "Prospects", qualified: "Qualifiés", client: "Clients", inactive: "Inactifs" } as const)[s], count: found.filter((c) => c.status === s).length }))]}
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Nom, société, e-mail ou téléphone…")} className="w-full sm:w-80" />
        <OwnerSelect meta={meta} me={user?.id} value={owner} onChange={setOwner} className="max-sm:min-w-0 max-sm:flex-1" />
        <Select value={source} onChange={(e) => setSource(e.target.value)} className="w-auto min-w-[160px] max-sm:min-w-0 max-sm:flex-1" aria-label={tr("Origine")}>
          <option value="">{tr("Toutes les origines")}</option>
          {sources.map((s) => (
            <option key={s} value={s}>
              {tr(SOURCES[s] ?? s)}
            </option>
          ))}
        </Select>
      </Toolbar>

      {!rows.length ? (
        <Empty icon="team" title={all.length ? "Aucun résultat" : "Aucun contact pour le moment"} />
      ) : phone ? (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {rows.map((c) => (
            <li key={c.id} {...sel.row(c)} className="flex items-start gap-3 border-b border-fg/[0.05] bg-surface py-3.5 pe-2 ps-4 last:border-0">
              <Avatar name={contactLabel(c)} size={40} />
              <Link to={`/admin/crm/contacts/${c.id}`} className="min-w-0 flex-1 space-y-1">
                <span className="block break-words font-semibold leading-snug">{contactLabel(c)}</span>
                {(c.company || c.email) && <span className="block truncate text-[13px] text-fg/55">{c.company || c.email}</span>}
                <span className="flex flex-wrap items-center gap-1.5">
                  <Pill tone={CONTACT_STATUS[c.status].tone}>{tr(CONTACT_STATUS[c.status].label)}</Pill>
                  <NextPill task={c.next_task} />
                </span>
                {c.open_deals > 0 && (
                  <span className="block text-[13px] tabular-nums text-fg/60">
                    {dealsText(c.open_deals)} · <span className="font-semibold text-fg">{money0(c.open_amount)}</span>
                  </span>
                )}
              </Link>
              <Menu items={menu(c)} />
            </li>
          ))}
        </ul>
      ) : (
        <TableWrap minWidth={980}>
          <thead>
            <tr>
              <Th {...by("name")}>Contact</Th>
              <Th {...by("company")}>Société</Th>
              <Th>Statut</Th>
              <Th align="right" {...by("open")}>
                En cours
              </Th>
              <Th align="right" {...by("won")}>
                Gagné
              </Th>
              <Th>Relance</Th>
              <Th {...by("last")}>Dernière activité</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} {...sel.row(c)} className="hover:bg-fg/[0.015]">
                <Td className="max-w-[260px]">
                  <span className="flex items-center gap-3">
                    <Avatar name={contactLabel(c)} size={34} />
                    <span className="min-w-0">
                      <Link to={`/admin/crm/contacts/${c.id}`} className="block truncate font-semibold hover:text-brand-600">
                        {contactLabel(c)}
                      </Link>
                      <span className="block truncate text-xs text-fg/45">
                        <bdi>{c.email || c.phone}</bdi>
                      </span>
                    </span>
                  </span>
                </Td>
                <Td className="max-w-[180px] truncate text-fg/70">{c.company || "—"}</Td>
                <Td>
                  <Pill tone={CONTACT_STATUS[c.status].tone}>{tr(CONTACT_STATUS[c.status].label)}</Pill>
                  <span className="mt-1 block text-xs text-fg/45">{tr(SOURCES[c.source] ?? c.source)}</span>
                </Td>
                <Td align="right" className={c.open_deals ? "font-semibold" : "text-fg/30"}>
                  {c.open_deals ? money0(c.open_amount) : "—"}
                </Td>
                <Td align="right" className={c.won_deals ? "font-semibold text-emerald-700" : "text-fg/30"}>
                  {c.won_deals ? money0(c.won_amount) : "—"}
                </Td>
                <Td>{c.next_task ? <NextPill task={c.next_task} /> : <span className="text-fg/30">—</span>}</Td>
                <Td className="tabular-nums text-fg/60">{dateFr(c.last_at)}</Td>
                <Td align="right">
                  <span className="flex items-center justify-end gap-1">
                    <Owner name={c.owner_name} photo={c.owner_photo} />
                    <Menu items={menu(c)} />
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      {sorted.length > SHOWN && <p className="mt-3 text-center text-sm text-fg/50">{tr("{n} contacts affichés sur {total}. Utilisez la recherche pour trouver les autres.", { n: SHOWN, total: sorted.length })}</p>}

      {form && (
        <ContactModal
          meta={meta}
          initial={form}
          onClose={() => setForm(null)}
          onSaved={(c) => {
            const added = !form.id;
            setForm(null);
            if (added) nav(`/admin/crm/contacts/${c.id}`);
            else void reload();
          }}
        />
      )}
      {deal && <DealModal meta={meta} contact={deal} onClose={() => setDeal(null)} onSaved={(d) => nav(`/admin/crm/deals/${d.id}`)} />}
    </div>
  );
}

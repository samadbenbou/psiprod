/** Rendez-vous clients: meetings of the team calendar, meetings linked to a client and bookings made from the booking links. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ApiError, api } from "../../lib/api";
import { useGoBack } from "../../lib/go-back";
import { cn } from "../../lib/utils";
import { DAY, MINUTE, dateText, fmt, fromWall, hm, parseWall, startOfDay, toWall, wallText } from "../../calendar/time";
import type { CalItem, Conflict, GuestStatus, MailResult, Resource } from "../../calendar/types";
import { Menu, PartyModal, PartySelect, Pill, Tabs, Toolbar, type MenuItem } from "../biz/components";
import type { Party } from "../biz/types";
import { tr, trn, uiLocale } from "../i18n";
import { Button, Empty, Field, Icon, Input, Loading, Modal, PageHeader, SearchInput, Select, Textarea, Toggle, useFeedback } from "../ui";

const TZ = "Africa/Casablanca";
type Booking = { name: string; email: string; phone: string; company: string; notes: string | null; status: string };
type Meeting = CalItem & { client_id: number | null; cancelled: boolean; booking: Booking | null };
type Host = { id: number; email: string; name: string };
type Setup = { hosts: Host[]; resources: Resource[]; pages: { id: number; slug: string; title: string; duration: number; active: boolean; host: string }[]; mail: boolean };
type Saved = { item: CalItem; mail: MailResult };

const wallOf = (m: CalItem) => (m.all_day ? parseWall(m.start) : toWall(Date.parse(m.start), TZ));
const endOf = (m: CalItem) => (m.all_day ? parseWall(m.end) : toWall(Date.parse(m.end), TZ));
const GUEST: Record<GuestStatus, { label: string; tone: "green" | "red" | "amber" | "neutral" }> = {
  accepted: { label: "Présent", tone: "green" },
  declined: { label: "Absent", tone: "red" },
  tentative: { label: "Peut-être", tone: "amber" },
  pending: { label: "Sans réponse", tone: "neutral" },
};

export function MeetingsPage() {
  const fb = useFeedback();
  const [sp, setSp] = useSearchParams();
  const goBack = useGoBack();
  /** Opened by "Create" from another page: back there once it is added. */
  const adding = useRef(sp.get("new") === "1");
  const client = Number(sp.get("client")) || null;
  const [tab, setTab] = useState<"next" | "past">("next");
  const [q, setQ] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [rows, setRows] = useState<Meeting[] | null>(null);
  const [edit, setEdit] = useState<Partial<Meeting> | null>(null);
  const [party, setParty] = useState<{ meeting: Meeting; initial: Partial<Party> } | null>(null);
  const [links, setLinks] = useState(false);

  useEffect(() => {
    api<Setup>("admin/calendar/setup").then(setSetup, fb.error);
    if (sp.get("new") === "1") {
      setEdit({ client_id: client });
      setSp((p) => {
        p.delete("new");
        return p;
      }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    const now = Date.now();
    const [from, to] = tab === "next" ? [now, now + 180 * DAY] : [now - 365 * DAY, now];
    const qs = new URLSearchParams({ from: new Date(from).toISOString(), to: new Date(to).toISOString(), ...(client ? { client_id: String(client) } : {}) });
    try {
      const { items } = await api<{ items: Meeting[] }>(`admin/calendar/meetings?${qs}`);
      // A meeting under way is still "upcoming".
      setRows(tab === "next" ? items : items.filter((m) => fromWall(endOf(m), TZ) <= now).reverse());
    } catch (e) {
      setRows([]);
      fb.error(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, client]);
  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);

  const days = useMemo(() => {
    const s = q.trim().toLowerCase();
    const map = new Map<number, Meeting[]>();
    for (const m of rows || []) {
      const text = [m.title, m.client_name, m.organizer?.name, m.booking?.name, m.booking?.company, m.booking?.email, ...m.attendees.map((a) => `${a.name} ${a.email}`)].join(" ");
      if (s && !text.toLowerCase().includes(s)) continue;
      const d = startOfDay(wallOf(m));
      map.set(d, [...(map.get(d) || []), m]);
    }
    return [...map.entries()];
  }, [rows, q]);

  const remove = async (m: Meeting) => {
    const notify = !!setup?.mail && m.attendees.length > 0;
    const text = notify ? tr("{title} : les invités sont prévenus par e-mail.", { title: m.title || "" }) : m.title || "";
    if (!(await fb.confirm({ title: "Annuler ce rendez-vous ?", text, confirmLabel: "Annuler le rendez-vous", danger: true }))) return;
    const qs = new URLSearchParams({ scope: m.recurring ? "this" : "all", ...(m.recurring && m.original_start ? { original_start: m.original_start } : {}), ...(notify ? { notify: "1" } : {}) });
    try {
      await api(`admin/calendar/meetings/${m.id}?${qs}`, { method: "DELETE" });
      fb.success("Rendez-vous annulé.");
      void load();
    } catch (e) {
      fb.error(e);
    }
  };
  const linkClient = async (m: Meeting, id: number) => {
    try {
      await api(`admin/calendar/meetings/${m.id}`, { method: "PATCH", json: { client_id: id } });
      fb.success("Client associé au rendez-vous.");
      setParty(null);
      void load();
    } catch (e) {
      fb.error(e);
    }
  };

  const today = startOfDay(toWall(Date.now(), TZ));
  return (
    <div>
      <PageHeader
        title={tr("Rendez-vous clients")}
        description={tr("Réunions avec les clients et réservations faites depuis vos liens. Heures de Casablanca.")}
        actions={
          <>
            <Button icon="link" onClick={() => setLinks(true)}>
              {tr("Liens de réservation")}
            </Button>
            <Button icon="calendar" onClick={() => window.open("/calendar", "_blank", "noopener")}>
              {tr("Ouvrir le calendrier")}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setEdit({ client_id: client })}>
              {tr("Nouveau rendez-vous")}
            </Button>
          </>
        }
      />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "next", label: "À venir" },
          { id: "past", label: "Passés" },
        ]}
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Client, invité, titre…")} className="w-full sm:w-72" />
        <div className="w-full sm:w-72">
          <PartySelect
            kind="clients"
            value={client}
            allowEmpty={tr("Tous les clients")}
            placeholder={tr("Tous les clients")}
            onChange={(id) =>
              setSp((p) => {
                if (id) p.set("client", String(id));
                else p.delete("client");
                return p;
              })
            }
          />
        </div>
      </Toolbar>

      {rows === null ? (
        <Loading />
      ) : !days.length ? (
        <Empty
          icon="calendar"
          title={tab === "next" ? "Aucun rendez-vous à venir" : "Aucun rendez-vous passé"}
          text="Planifiez un rendez-vous ou envoyez un lien de réservation à un client."
          action={
            <Button variant="primary" icon="plus" onClick={() => setEdit({ client_id: client })}>
              {tr("Nouveau rendez-vous")}
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {days.map(([d, list]) => (
            <section key={d}>
              <h2 className="mb-2 text-sm font-semibold first-letter:uppercase">
                {fmt(d, uiLocale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                {d === today && <span className="ms-2 text-brand-600">{tr("Aujourd’hui")}</span>}
              </h2>
              <ul className="divide-y divide-fg/[0.06] rounded-2xl border border-fg/[0.07] bg-surface">
                {list.map((m) => (
                  <Row key={m.key} m={m} past={tab === "past"} onEdit={() => setEdit(m)} onRemove={() => void remove(m)} onLink={(id) => void linkClient(m, id)} onCreate={(initial) => setParty({ meeting: m, initial })} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {edit && setup && (
        <MeetingModal
          meeting={edit}
          setup={setup}
          onClose={() => {
            adding.current = false;
            setEdit(null);
          }}
          onSaved={(r) => {
            setEdit(null);
            fb.success(r.mail?.sent ? trn(r.mail.sent, "Rendez-vous enregistré, {n} invitation envoyée.", "Rendez-vous enregistré, {n} invitations envoyées.") : "Rendez-vous enregistré.");
            if (r.mail?.failed) fb.error(new Error(tr("{n} e-mail(s) n’ont pas pu être envoyés.", { n: r.mail.failed })));
            if (adding.current && goBack()) return;
            void load();
          }}
        />
      )}
      <PartyModal kind="clients" open={!!party} initial={party?.initial ?? null} onClose={() => setParty(null)} onSaved={(p) => party && void linkClient(party.meeting, p.id)} />
      <Modal open={links} onClose={() => setLinks(false)} title={tr("Liens de réservation")}>
        <div className="space-y-3">
          <p className="text-sm text-fg/60">{tr("Envoyez un lien à un client : il choisit un créneau libre et le rendez-vous apparaît ici. Les horaires se règlent dans le calendrier.")}</p>
          {setup?.pages.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl border border-fg/[0.08] p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{p.title}</p>
                <p className="truncate text-xs text-fg/55">
                  {[p.host, tr("{n} min", { n: p.duration }), !p.active && tr("Fermé")].filter(Boolean).join(" · ")}
                </p>
              </div>
              {p.active && (
                <Button
                  size="sm"
                  icon="copy"
                  onClick={() =>
                    navigator.clipboard.writeText(`${window.location.origin}/book/${p.slug}`).then(
                      () => fb.success("Lien copié."),
                      () => fb.error(new Error(`${window.location.origin}/book/${p.slug}`)),
                    )
                  }
                >
                  {tr("Copier le lien")}
                </Button>
              )}
            </div>
          ))}
          {setup && !setup.pages.length && <p className="text-sm font-medium">{tr("Aucun lien pour le moment. Créez-en un dans le calendrier, rubrique « Liens de réservation ».")}</p>}
        </div>
      </Modal>
    </div>
  );
}

function Row({ m, past, onEdit, onRemove, onLink, onCreate }: { m: Meeting; past: boolean; onEdit: () => void; onRemove: () => void; onLink: (id: number) => void; onCreate: (p: Partial<Party>) => void }) {
  const [linking, setLinking] = useState(false);
  const b = m.booking;
  const items: MenuItem[] = [
    { label: "Modifier", icon: "edit", onClick: onEdit },
    ...(m.client_id
      ? [
          { label: "Voir la fiche client", icon: "clients", to: `/admin/sales/clients/${m.client_id}` },
          { label: "Nouveau devis", icon: "quote", to: `/admin/sales/quotes/new?client=${m.client_id}` },
        ]
      : [
          { label: "Associer à un client", icon: "link", onClick: () => setLinking(true) },
          ...(b ? [{ label: "Créer la fiche client", icon: "plus", onClick: () => onCreate({ type: b.company ? "company" : "individual", name: b.company || b.name, contact_name: b.company ? b.name : "", email: b.email, phone: b.phone }) }] : []),
        ]),
    { label: "", divider: true },
    { label: "Annuler le rendez-vous", icon: "trash", danger: true, onClick: onRemove },
  ];
  return (
    <li className={cn("flex flex-wrap gap-x-5 gap-y-2 p-4 sm:flex-nowrap sm:px-5", m.cancelled && "opacity-60")}>
      <p className="w-28 shrink-0 pt-0.5 text-sm font-semibold tabular-nums">{m.all_day ? tr("Journée") : `${hm(wallOf(m))} – ${hm(endOf(m))}`}</p>
      <div className="order-last w-full min-w-0 sm:order-none sm:flex-1">
        <p className={cn("font-semibold", m.cancelled && "line-through")}>{m.title}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-fg/60">
          {m.client_id && m.client_name && (
            <Link to={`/admin/sales/clients/${m.client_id}`} className="font-medium text-fg/80 hover:text-brand-600">
              {m.client_name}
            </Link>
          )}
          {m.organizer && <span>{tr("Avec {name}", { name: m.organizer.name || m.organizer.email })}</span>}
          {m.location && <span dir="auto">{m.location}</span>}
          {m.resources.length > 0 && <span>{m.resources.map((r) => r.name).join(", ")}</span>}
        </p>
        {b && (
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-fg/60">
            <span>{[b.name, b.company].filter(Boolean).join(", ")}</span>
            <a href={`mailto:${b.email}`} className="hover:text-brand-600" dir="ltr">
              {b.email}
            </a>
            {b.phone && (
              <a href={`tel:${b.phone.replace(/[^\d+]/g, "")}`} className="hover:text-brand-600" dir="ltr">
                {b.phone}
              </a>
            )}
          </p>
        )}
        {m.description && <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-[13px] text-fg/70">{m.description}</p>}
        {!b && m.attendees.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-2">
            {m.attendees.map((a) => (
              <Pill key={a.email} tone={GUEST[a.status].tone}>
                {`${a.name || a.email} · ${tr(GUEST[a.status].label)}`}
              </Pill>
            ))}
          </p>
        )}
        {linking && (
          <div className="mt-3 max-w-sm">
            <PartySelect
              kind="clients"
              value={null}
              onChange={(id) => {
                setLinking(false);
                if (id) onLink(id);
              }}
            />
          </div>
        )}
      </div>
      <div className="ms-auto flex shrink-0 items-start gap-2">
        {m.cancelled ? <Pill tone="red">Annulé</Pill> : b && <Pill tone="blue">Réservation en ligne</Pill>}
        {m.video_url && !past && !m.cancelled && (
          <a href={m.video_url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-fg/10 px-3 text-[13px] font-medium hover:bg-fg/[0.03]">
            <Icon name="video" className="h-4 w-4" />
            {tr("Rejoindre")}
          </a>
        )}
        {!m.cancelled && <Menu items={items} />}
      </div>
    </li>
  );
}

function MeetingModal({ meeting, setup, onClose, onSaved }: { meeting: Partial<Meeting>; setup: Setup; onClose: () => void; onSaved: (r: Saved) => void }) {
  const fb = useFeedback();
  const isNew = !meeting.id;
  const [f, setF] = useState(() => {
    const from = meeting.id ? wallOf(meeting as Meeting) : parseWall(`${dateText(toWall(Date.now(), TZ) + DAY)}T10:00`);
    const to = meeting.id ? endOf(meeting as Meeting) : from + 60 * MINUTE;
    return {
      title: meeting.title ?? "",
      client_id: meeting.client_id ?? null,
      // The first one is the person who is signed in. -1: a colleague without a mailbox, kept unless another is chosen.
      host_id: meeting.organizer ? (meeting.organizer.shared ? -1 : meeting.organizer.id) : (setup.hosts[0]?.id ?? 0),
      start: wallText(from),
      length: Math.max(5, (to - from) / MINUTE),
      where: (isNew || meeting.video_url ? "video" : "place") as "video" | "place",
      video: meeting.video_url ?? "",
      location: meeting.location ?? "",
      guests: (meeting.attendees || []).map((a) => a.email).join(", "),
      resource: meeting.resources?.[0]?.id ?? 0,
      description: meeting.description ?? "",
      notify: setup.mail,
    };
  });
  const [first] = useState(f);
  const [saving, setSaving] = useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const lengths = [...new Set([15, 30, 45, 60, 90, 120, 180, f.length])].sort((a, b) => a - b);

  const save = async () => {
    const attendees = f.guests.split(/[\s,;]+/).filter(Boolean);
    if (!f.title.trim()) return fb.error(new Error("Indiquez l’objet du rendez-vous."));
    if (!f.start) return fb.error(new Error("Choisissez une date."));
    if (attendees.some((a) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a))) return fb.error(new Error("L’adresse d’un invité n’est pas valide."));
    const json = {
      title: f.title.trim(),
      client_id: f.client_id,
      start_time: f.start,
      end_time: wallText(parseWall(f.start) + f.length * MINUTE),
      timezone: TZ,
      all_day: false,
      video_url: f.where === "video" ? f.video.trim() || "auto" : "",
      location: f.location.trim(),
      description: f.description,
      attendees,
      resources: f.resource ? [f.resource] : [],
      notify: f.notify && attendees.length > 0,
      ...(isNew || f.host_id !== first.host_id ? { host_id: f.host_id } : {}),
      ...(!isNew && meeting.recurring ? { scope: "this", original_start: meeting.original_start } : {}),
    };
    setSaving(true);
    try {
      const send = (force: boolean) => api<Saved>(isNew ? "admin/calendar/meetings" : `admin/calendar/meetings/${meeting.id}`, { method: isNew ? "POST" : "PATCH", json: { ...json, force } });
      try {
        onSaved(await send(false));
      } catch (e) {
        if (!(e instanceof ApiError) || e.data.error !== "host_busy") throw e;
        const list = (e.data.conflicts as Conflict[]) || [];
        const ok = await fb.confirm({ title: "Déjà occupé à cette heure", text: `${list.slice(0, 3).map((c) => `${hm(toWall(Date.parse(c.start), TZ))} – ${hm(toWall(Date.parse(c.end), TZ))}`).join(", ")}. ${tr("Enregistrer quand même ?")}`, confirmLabel: "Enregistrer quand même" });
        if (ok) onSaved(await send(true));
      }
    } catch (e) {
      fb.error(e instanceof ApiError && e.data.error === "resource_conflict" ? new Error("Cette salle est déjà réservée à cette heure.") : e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={isNew ? tr("Nouveau rendez-vous") : tr("Modifier le rendez-vous")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={() => void save()}>
            {tr("Enregistrer")}
          </Button>
        </>
      }
    >
      {!setup.hosts.length ? (
        <p className="text-sm">
          {tr("Créez d’abord une boîte mail : elle sert de compte pour le calendrier.")}{" "}
          <Link to="/admin/mail-accounts" className="font-semibold text-brand-600">
            {tr("Comptes mail")}
          </Link>
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Client")}>
            <PartySelect
              kind="clients"
              value={f.client_id}
              allowEmpty={tr("— Aucun —")}
              onChange={(id, p) => set({ client_id: id, ...(p ? { title: f.title || tr("Rendez-vous avec {name}", { name: p.name }), ...(p.email && !f.guests.trim() ? { guests: p.email } : {}) } : {}) })}
            />
          </Field>
          <Field label={tr("Responsable")}>
            <Select aria-label={tr("Responsable")} value={f.host_id} onChange={(e) => set({ host_id: Number(e.target.value) })}>
              {first.host_id === -1 && <option value={-1}>{`${meeting.organizer?.name} (${meeting.organizer?.email})`}</option>}
              {setup.hosts.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name === h.email ? h.email : `${h.name} (${h.email})`}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tr("Objet")} required className="sm:col-span-2" htmlFor="mt-title">
            <Input id="mt-title" value={f.title} onChange={(e) => set({ title: e.target.value })} maxLength={255} />
          </Field>
          <Field label={tr("Date et heure (Casablanca)")} required htmlFor="mt-start">
            <Input id="mt-start" type="datetime-local" value={f.start} onChange={(e) => set({ start: e.target.value })} />
          </Field>
          <Field label={tr("Durée")} htmlFor="mt-length">
            <Select id="mt-length" value={f.length} onChange={(e) => set({ length: Number(e.target.value) })}>
              {lengths.map((n) => (
                <option key={n} value={n}>
                  {tr("{n} min", { n })}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tr("Type")} htmlFor="mt-where">
            <Select id="mt-where" value={f.where} onChange={(e) => set({ where: e.target.value as typeof f.where })}>
              <option value="video">{tr("Appel vidéo")}</option>
              <option value="place">{tr("Sur place ou par téléphone")}</option>
            </Select>
          </Field>
          {f.where === "video" ? (
            <Field label={tr("Lien vidéo")} hint={tr("Vide : un lien PSIPROD Meet est créé automatiquement.")} htmlFor="mt-video">
              <Input id="mt-video" value={f.video} onChange={(e) => set({ video: e.target.value })} placeholder="https://" dir="ltr" />
            </Field>
          ) : (
            <Field label={tr("Adresse ou téléphone")} htmlFor="mt-place">
              <Input id="mt-place" value={f.location} onChange={(e) => set({ location: e.target.value })} maxLength={500} />
            </Field>
          )}
          {setup.resources.length > 0 && (
            <Field label={tr("Salle ou matériel")} htmlFor="mt-room">
              <Select id="mt-room" value={f.resource} onChange={(e) => set({ resource: Number(e.target.value) })}>
                <option value={0}>{tr("— Aucun —")}</option>
                {setup.resources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label={tr("Invités (e-mails)")} hint={tr("Séparez les adresses par une virgule.")} className="sm:col-span-2" htmlFor="mt-guests">
            <Input id="mt-guests" value={f.guests} onChange={(e) => set({ guests: e.target.value })} dir="ltr" />
          </Field>
          <Field label={tr("Notes")} className="sm:col-span-2" htmlFor="mt-notes">
            <Textarea id="mt-notes" rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={8000} />
          </Field>
          <div className="sm:col-span-2">
            {setup.mail ? <Toggle checked={f.notify} onChange={(notify) => set({ notify })} label={isNew ? tr("Envoyer l’invitation par e-mail") : tr("Prévenir les invités par e-mail")} /> : <p className="text-xs text-fg/55">{tr("L’envoi d’e-mails n’est pas configuré : les invités ne seront pas prévenus.")}</p>}
          </div>
        </div>
      )}
    </Modal>
  );
}

/**
 * "Carte de visite" in Mon compte: a team member shows the QR code, the client scans it and the phone offers to
 * save the contact. The code holds the contact itself (it works without internet); the link that "Partager" sends
 * opens the same card online, with the photo.
 */
import { useMemo, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { scrollToTop } from "../lib/scroll";
import { cn } from "../lib/utils";
import { tr, uiLang, type UiLang } from "./i18n";
import { qrSvgPath } from "./qr";
import { siteOrigin, vcardText } from "./qr/types";
import { Avatar } from "./security-ui";
import { Button, Card, Field, Icon, Input, Loading, PhoneField, useFeedback, useLoad } from "./ui";

type CardFields = Record<"first_name" | "last_name" | "title" | "mobile" | "phone" | "email" | "website" | "address" | "zip" | "city" | "country", string>;
type Person = {
  id: number;
  name: string;
  photo: string;
  role: Record<UiLang, string>;
  editable: boolean;
  code: string | null;
  card: (CardFields & { org: string }) | null;
  suggested: CardFields | null;
};
type Data = { me: number; people: Person[] };

export function TeamCards() {
  const { data, setData, loading, reload } = useLoad<Data>("admin/account/card");
  const [picked, setPicked] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);

  if (!data)
    return (
      <Card title="Carte de visite">
        {loading ? (
          <Loading />
        ) : (
          <Button icon="refresh" onClick={() => void reload()}>
            {tr("Réessayer")}
          </Button>
        )}
      </Card>
    );

  const person = data.people.find((p) => p.id === picked) ?? data.people[0];
  const open = (id: number) => {
    setPicked(id);
    setEditing(false);
    scrollToTop();
  };

  return (
    <>
      {person.card && !editing ? (
        <ShowCard person={person} onEdit={() => (setEditing(true), scrollToTop())} />
      ) : (
        <EditCard
          key={person.id}
          person={person}
          mine={person.id === data.me}
          onCancel={person.card ? () => setEditing(false) : undefined}
          onSaved={(d) => {
            setData(d);
            setEditing(false);
            scrollToTop();
          }}
        />
      )}
      {data.people.length > 1 && (
        <Card title="Cartes de l'équipe" description="Touchez un nom pour montrer sa carte au client." padded={false}>
          <ul className="divide-y divide-fg/[0.06] p-2">
            {data.people.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-current={p.id === person.id || undefined}
                  onClick={() => open(p.id)}
                  className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-brand/10", p.id === person.id && "bg-brand/10")}
                >
                  <Avatar name={p.name} src={p.photo} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">
                      <bdi>{p.name}</bdi>
                      {p.id === data.me && <span className="text-fg/45"> ({tr("Vous")})</span>}
                    </span>
                    <span className="block truncate text-[13px] text-fg/50">{p.card ? p.card.title || p.card.org : tr("Carte à compléter")}</span>
                  </span>
                  <Icon name={p.card ? "qr" : "edit"} className="h-5 w-5 shrink-0 text-fg/40" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function ShowCard({ person, onEdit }: { person: Person; onEdit: () => void }) {
  const fb = useFeedback();
  const card = person.card!;
  // Level L: fewer, larger squares, which a camera reads more easily on a screen.
  const qr = useMemo(() => qrSvgPath(vcardText(card, siteOrigin()), 4, { ecc: "L" }), [card]);
  const link = `${siteOrigin()}/q/${person.code}`;

  const share = async () => {
    const { Share } = await import("@capacitor/share");
    if ((await Share.canShare()).value) {
      await Share.share({ title: person.name, url: link }).catch(() => {}); // closing the share sheet is reported as an error
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      fb.success("Lien copié");
    } catch {
      window.prompt(tr("Copier le lien"), link);
    }
  };

  return (
    <Card>
      <div className="flex flex-col items-center text-center">
        <Avatar name={person.name} src={person.photo} size={84} />
        <h2 className="mt-3 text-xl font-bold">
          <bdi>{person.name}</bdi>
        </h2>
        <p className="mt-0.5 text-sm text-fg/55">
          <bdi>{[card.title, card.org].filter(Boolean).join(" · ")}</bdi>
        </p>
        <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="mt-5 w-full max-w-[340px] rounded-2xl bg-white ring-1 ring-fg/10" role="img" aria-label={tr("QR code du contact de {name}", { name: person.name })} shapeRendering="crispEdges">
          <path d={qr.d} fill="#000" />
        </svg>
        <p className="mt-4 max-w-sm text-sm text-fg/60">{tr("Le client vise ce code avec l'appareil photo de son téléphone, puis enregistre le contact.")}</p>
        <ul className="mt-4 space-y-1 text-sm text-fg/70">
          {[card.mobile, card.phone, card.email].filter(Boolean).map((v) => (
            <li key={v}>
              <bdi dir="ltr">{v}</bdi>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button variant="primary" icon="share" onClick={() => void share()}>
            {tr("Partager le lien")}
          </Button>
          {person.editable && (
            <Button icon="edit" onClick={onEdit}>
              {tr("Modifier")}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function EditCard({ person, mine, onCancel, onSaved }: { person: Person; mine: boolean; onCancel?: () => void; onSaved: (d: Data) => void }) {
  const fb = useFeedback();
  const [f, setF] = useState<CardFields>(() => {
    if (person.card) return person.card;
    const r = person.role;
    return { ...person.suggested!, title: r[uiLang()] || r.fr || r.en || r.ar };
  });
  const [busy, setBusy] = useState("");
  const set = (k: keyof CardFields) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const ready = !!(f.first_name.trim() || f.last_name.trim()) && !!(f.mobile.trim() || f.phone.trim() || f.email.trim());

  const run = async (kind: "save" | "delete", fn: () => Promise<Data>, done: string) => {
    setBusy(kind);
    try {
      onSaved(await fn());
      fb.success(done);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy("");
    }
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (ready) void run("save", () => api<Data>(`admin/account/card/${person.id}`, { method: "PUT", json: f }), "Carte enregistrée");
  };
  const remove = async () => {
    const ok = await fb.confirm({ title: "Supprimer cette carte ?", text: "Le lien déjà partagé ne s'ouvrira plus. Les contacts déjà enregistrés par les clients restent dans leur téléphone.", confirmLabel: "Supprimer", danger: true });
    if (ok) void run("delete", () => api<Data>(`admin/account/card/${person.id}`, { method: "DELETE" }), "Carte supprimée");
  };

  return (
    <Card title={mine ? tr("Votre carte de visite") : tr("Carte de {name}", { name: person.name })} description="Vérifiez ces informations : le client reçoit exactement ce qui est écrit ici.">
      <form className="space-y-4" onSubmit={save}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prénom" htmlFor="tc-first">
            <Input id="tc-first" value={f.first_name} maxLength={80} onChange={set("first_name")} dir="auto" />
          </Field>
          <Field label="Nom" htmlFor="tc-last">
            <Input id="tc-last" value={f.last_name} maxLength={80} onChange={set("last_name")} dir="auto" />
          </Field>
          <Field label="Fonction" htmlFor="tc-title">
            <Input id="tc-title" value={f.title} maxLength={120} onChange={set("title")} dir="auto" />
          </Field>
          <Field label="E-mail" htmlFor="tc-email">
            <Input id="tc-email" type="email" value={f.email} maxLength={190} onChange={set("email")} dir="ltr" />
          </Field>
          <Field label="Mobile" htmlFor="tc-mobile">
            <PhoneField id="tc-mobile" value={f.mobile} onChange={(mobile) => setF((x) => ({ ...x, mobile }))} />
          </Field>
          <Field label="Téléphone fixe" htmlFor="tc-phone">
            <PhoneField id="tc-phone" value={f.phone} onChange={(phone) => setF((x) => ({ ...x, phone }))} />
          </Field>
          <Field label="Site web" htmlFor="tc-web">
            <Input id="tc-web" value={f.website} maxLength={190} onChange={set("website")} dir="ltr" />
          </Field>
          <Field label="Adresse" htmlFor="tc-address">
            <Input id="tc-address" value={f.address} maxLength={190} onChange={set("address")} dir="auto" />
          </Field>
          <Field label="Code postal" htmlFor="tc-zip">
            <Input id="tc-zip" value={f.zip} maxLength={20} onChange={set("zip")} dir="ltr" />
          </Field>
          <Field label="Ville" htmlFor="tc-city">
            <Input id="tc-city" value={f.city} maxLength={80} onChange={set("city")} dir="auto" />
          </Field>
          <Field label="Pays" htmlFor="tc-country">
            <Input id="tc-country" value={f.country} maxLength={80} onChange={set("country")} dir="auto" />
          </Field>
        </div>
        <p className="text-xs text-fg/50">{tr("Un nom et au moins un téléphone ou un e-mail sont nécessaires. Une fois enregistrée, la carte peut être montrée par toute l'équipe et ouverte par toute personne qui reçoit son lien.")}</p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {person.card && (
            <Button variant="ghost" icon="trash" className="me-auto" loading={busy === "delete"} onClick={() => void remove()}>
              {tr("Supprimer")}
            </Button>
          )}
          {onCancel && <Button onClick={onCancel}>{tr("Annuler")}</Button>}
          <Button type="submit" variant="primary" icon="check" loading={busy === "save"} disabled={!ready}>
            {tr("Enregistrer")}
          </Button>
        </div>
      </form>
    </Card>
  );
}

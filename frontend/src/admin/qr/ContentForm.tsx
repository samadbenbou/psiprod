import { useId, useState, type ReactNode } from "react";
import { cn } from "../../lib/utils";
import { tr } from "../i18n";
import { GalleryField, MediaField } from "../media";
import { Button, Field, IconButton, Input, PhoneField, Select, Textarea, Toggle } from "../ui";
import { ColorField, Segmented } from "./components";
import { QIcon } from "./icons";
import { SOCIAL_KINDS, coordsFromLink, type QrContent, type QrType } from "./types";

type FieldDef =
  | { section: string; hint?: string }
  | {
      k: string;
      label: string;
      kind?: "text" | "textarea" | "url" | "email" | "tel" | "media" | "file" | "video" | "gallery" | "datetime" | "number" | "select" | "toggle" | "password";
      placeholder?: string;
      hint?: string;
      options?: { value: string; label: string }[];
      wide?: boolean;
      rows?: number;
      required?: boolean;
    };

const TIMEZONES = ["Africa/Casablanca", "Europe/Paris", "Europe/London", "Europe/Madrid", "Europe/Brussels", "Africa/Algiers", "Africa/Tunis", "Africa/Cairo", "Africa/Dakar", "Africa/Abidjan", "Asia/Dubai", "Asia/Riyadh", "Asia/Qatar", "America/New_York", "America/Montreal", "UTC"];

const FORMS: Record<QrType, FieldDef[]> = {
  url: [{ k: "url", label: "Adresse du site (URL)", kind: "url", placeholder: "https://www.psiprod.com", wide: true, required: true, hint: "Les visiteurs sont redirigés vers cette adresse." }],
  vcard: [
    { section: "Identité" },
    { k: "first_name", label: "Prénom", required: true },
    { k: "last_name", label: "Nom" },
    { k: "title", label: "Fonction", placeholder: "Directrice de production" },
    { k: "org", label: "Société" },
    { k: "department", label: "Département" },
    { k: "photo", label: "Photo", kind: "media", wide: true },
    { section: "Coordonnées" },
    { k: "mobile", label: "Mobile", kind: "tel" },
    { k: "phone", label: "Téléphone fixe", kind: "tel" },
    { k: "whatsapp", label: "WhatsApp", kind: "tel" },
    { k: "email", label: "E-mail", kind: "email" },
    { k: "website", label: "Site web", kind: "url" },
    { k: "linkedin", label: "LinkedIn", kind: "url", placeholder: "https://www.linkedin.com/in/…" },
    { section: "Adresse" },
    { k: "address", label: "Adresse", wide: true },
    { k: "zip", label: "Code postal" },
    { k: "city", label: "Ville" },
    { k: "country", label: "Pays" },
    { k: "note", label: "Note", kind: "textarea", wide: true, rows: 3 },
  ],
  images: [
    { k: "title", label: "Titre", wide: true, placeholder: "Coulisses du tournage" },
    { k: "description", label: "Description", kind: "textarea", wide: true, rows: 3 },
    { k: "images", label: "Images", kind: "gallery", wide: true, required: true },
    { k: "button_label", label: "Texte du bouton (facultatif)", placeholder: "Voir le projet" },
    { k: "button_url", label: "Lien du bouton", kind: "url" },
  ],
  pdf: [
    { k: "title", label: "Titre", wide: true },
    { k: "file", label: "Fichier (PDF, image…)", kind: "file", wide: true, required: true, hint: "Choisissez un fichier de la médiathèque ou collez un lien. Le QR code ouvre directement le fichier." },
  ],
  video: [
    { k: "url", label: "Vidéo", kind: "video", wide: true, required: true, hint: "Lien YouTube ou Vimeo, ou une vidéo de la médiathèque." },
    { k: "mode", label: "Au scan", kind: "select", options: [{ value: "redirect", label: "Ouvrir la vidéo directement" }, { value: "page", label: "Afficher une page avec la vidéo" }] },
    { k: "title", label: "Titre" },
    { k: "description", label: "Description", kind: "textarea", wide: true, rows: 3 },
    { k: "button_label", label: "Texte du bouton (facultatif)" },
    { k: "button_url", label: "Lien du bouton", kind: "url" },
  ],
  location: [
    { k: "name", label: "Nom du lieu", placeholder: "Studio PSIPROD" },
    { k: "address", label: "Adresse", placeholder: "Boulevard d'Anfa, Casablanca" },
    { k: "lat", label: "Latitude", kind: "number", placeholder: "33.5883" },
    { k: "lng", label: "Longitude", kind: "number", placeholder: "-7.6256" },
    { k: "maps_url", label: "Lien Google Maps (facultatif)", kind: "url", wide: true },
    { k: "note", label: "Indications d'accès", kind: "textarea", wide: true, rows: 2, placeholder: "Entrée par la porte B, parking gratuit" },
  ],
  links: [
    { k: "title", label: "Titre", placeholder: "PSIPROD" },
    { k: "description", label: "Description", kind: "textarea", rows: 2 },
    { k: "logo", label: "Logo / photo de profil", kind: "media" },
    { k: "cover", label: "Image de couverture", kind: "media" },
  ],
  event: [
    { k: "title", label: "Nom de l'événement", required: true, wide: true, placeholder: "Festival Lumières 2027" },
    { k: "subtitle", label: "Sous-titre" },
    { k: "organizer", label: "Organisateur" },
    { k: "all_day", label: "Journée entière (sans horaires)", kind: "toggle", wide: true },
    { k: "start", label: "Début", kind: "datetime", required: true },
    { k: "end", label: "Fin", kind: "datetime" },
    { k: "tz", label: "Fuseau horaire", kind: "select", options: TIMEZONES.map((z) => ({ value: z, label: z.replace(/_/g, " ") })) },
    { k: "venue", label: "Lieu", placeholder: "Parc de la Ligue Arabe" },
    { k: "address", label: "Adresse", wide: true },
    { k: "lat", label: "Latitude", kind: "number" },
    { k: "lng", label: "Longitude", kind: "number" },
    { k: "cover", label: "Visuel / affiche", kind: "media", wide: true },
    { k: "description", label: "Programme / description", kind: "textarea", wide: true, rows: 5 },
    { k: "ticket_url", label: "Lien billetterie", kind: "url" },
    { k: "ticket_label", label: "Texte du bouton billetterie", placeholder: "Réserver" },
    { k: "website", label: "Site de l'événement", kind: "url", wide: true },
  ],
  app: [
    { k: "name", label: "Nom de l'application" },
    { k: "logo", label: "Icône", kind: "media" },
    { k: "description", label: "Description", kind: "textarea", wide: true, rows: 2 },
    { k: "ios_url", label: "Lien App Store (iPhone)", kind: "url", placeholder: "https://apps.apple.com/…" },
    { k: "android_url", label: "Lien Google Play (Android)", kind: "url", placeholder: "https://play.google.com/store/apps/…" },
    { k: "fallback_url", label: "Lien pour les ordinateurs", kind: "url", wide: true, hint: "Les iPhone vont vers l'App Store, les Android vers Google Play, les autres voient une page avec les deux boutons." },
  ],
  whatsapp: [
    { k: "phone", label: "Numéro WhatsApp", kind: "tel", required: true },
    { k: "message", label: "Message pré-rempli", kind: "textarea", wide: true, rows: 3 },
  ],
  email: [
    { k: "to", label: "Destinataire", kind: "email", required: true, placeholder: "contact@psiprod.com" },
    { k: "subject", label: "Objet" },
    { k: "body", label: "Message", kind: "textarea", wide: true, rows: 4 },
  ],
  phone: [
    { k: "phone", label: "Numéro de téléphone", kind: "tel", required: true },
    { k: "title", label: "Libellé (page de scan)", placeholder: "Accueil PSIPROD" },
  ],
  sms: [
    { k: "phone", label: "Numéro", kind: "tel", required: true },
    { k: "message", label: "Message pré-rempli", kind: "textarea", wide: true, rows: 3 },
  ],
  wifi: [
    { k: "ssid", label: "Nom du réseau (SSID)", required: true },
    { k: "encryption", label: "Sécurité", kind: "select", options: [{ value: "WPA", label: "WPA / WPA2 / WPA3" }, { value: "WEP", label: "WEP" }, { value: "nopass", label: "Aucune (réseau ouvert)" }] },
    { k: "password", label: "Mot de passe", kind: "password" },
    { k: "hidden", label: "Réseau masqué", kind: "toggle" },
  ],
  text: [{ k: "text", label: "Texte", kind: "textarea", wide: true, rows: 6, required: true }],
};

/** Types whose scan shows a page (accent colour, language, branding apply). */
export const LANDING_TYPES: QrType[] = ["vcard", "images", "video", "location", "links", "event", "app", "email", "phone", "sms"];

export function ContentForm({ type, dynamic, value, onChange, errors }: { type: QrType; dynamic: boolean; value: QrContent; onChange: (c: QrContent) => void; errors: Record<string, string> }) {
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  const fields = FORMS[type] || [];
  const nodes: ReactNode[] = [];
  let group: ReactNode[] = [];
  const flush = (key: string) => {
    if (group.length) nodes.push(<div key={key} className="grid grid-cols-1 gap-4 sm:grid-cols-2">{group}</div>);
    group = [];
  };
  fields.forEach((f, i) => {
    if ("section" in f) {
      flush(`g${i}`);
      nodes.push(
        <h3 key={`s${i}`} className="pt-2 text-xs font-semibold uppercase tracking-[0.12em] text-fg/45">
          {tr(f.section)}
        </h3>,
      );
      return;
    }
    if (type === "location" && f.k === "lat") group.push(<MapsPaste key="paste" onCoords={(c) => onChange({ ...value, lat: c.lat, lng: c.lng })} />);
    if (type === "event" && f.k === "lat") group.push(<MapsPaste key="paste" onCoords={(c) => onChange({ ...value, lat: c.lat, lng: c.lng })} />);
    if (type === "wifi" && f.k === "password" && value.encryption === "nopass") return;
    group.push(<FieldInput key={f.k} f={f} value={value} set={set} error={errors[f.k]} allDay={!!value.all_day} />);
  });
  flush("end");
  if (type === "links") nodes.push(<LinksEditor key="links" value={value.links || []} onChange={(l) => set("links", l)} error={errors.links} />);
  if (type === "location" && !dynamic)
    nodes.push(
      <Field key="fmt" label="Format du code statique" hint="Le lien Google Maps s'ouvre sur tous les téléphones ; le format geo: ouvre l'application de cartes par défaut (surtout Android).">
        <Segmented label="Format du code statique" value={value.format === "geo" ? "geo" : "maps"} onChange={(v) => set("format", v)} options={[{ value: "maps", label: "Lien Google Maps" }, { value: "geo", label: "geo:" }]} />
      </Field>,
    );
  if (dynamic && LANDING_TYPES.includes(type) && !(type === "video" && value.mode !== "page")) nodes.push(<LandingOptions key="landing" value={value} onChange={onChange} />);
  return <div className="space-y-5">{nodes}</div>;
}

function FieldInput({ f, value, set, error, allDay }: { f: Extract<FieldDef, { k: string }>; value: QrContent; set: (k: string, v: unknown) => void; error?: string; allDay: boolean }) {
  const v = value[f.k];
  const cls = cn(f.wide && "sm:col-span-2");
  const err = error ? <span className="text-brand-600">{tr(error)}</span> : undefined;
  const ph = f.placeholder ? tr(f.placeholder) : undefined;
  const id = useId();
  const invalid = error ? { "aria-invalid": true as const } : {};
  switch (f.kind) {
    case "textarea":
      return (
        <Field label={f.label} required={f.required} hint={err ?? f.hint} className={cls} htmlFor={id}>
          <Textarea id={id} value={v ?? ""} rows={f.rows ?? 3} placeholder={ph} onChange={(e) => set(f.k, e.target.value)} {...invalid} />
        </Field>
      );
    case "media":
      return (
        <div className={cls}>
          <MediaField label={f.label} value={v ?? ""} onChange={(x) => set(f.k, x)} kind="image" aspect="aspect-square" fit="contain" />
          {err && <p className="mt-1.5 text-xs">{err}</p>}
        </div>
      );
    case "file":
    case "video":
      return (
        <div className={cls}>
          <MediaField label={f.label} value={v ?? ""} onChange={(x) => set(f.k, x)} kind={f.kind === "video" ? "video" : "any"} hint={f.hint} aspect="aspect-[16/10]" fit="contain" />
          {err && <p className="mt-1.5 text-xs">{err}</p>}
        </div>
      );
    case "gallery":
      return (
        <div className={cls}>
          <GalleryField label={f.label} value={Array.isArray(v) ? v : []} onChange={(x) => set(f.k, x)} hint={f.hint} />
          {err && <p className="mt-1.5 text-xs">{err}</p>}
        </div>
      );
    case "select":
      return (
        <Field label={f.label} hint={err ?? f.hint} className={cls} htmlFor={id}>
          <Select id={id} value={v ?? ""} onChange={(e) => set(f.k, e.target.value)}>
            {f.options?.map((o) => (
              <option key={o.value} value={o.value}>
                {tr(o.label)}
              </option>
            ))}
          </Select>
        </Field>
      );
    case "toggle":
      return (
        <div className={cn(cls, "self-end pb-1")}>
          <Toggle checked={!!v} onChange={(x) => set(f.k, x)} label={f.label} hint={f.hint} />
        </div>
      );
    case "datetime":
      return (
        <Field label={f.label} required={f.required} hint={err ?? f.hint} className={cls} htmlFor={id}>
          <Input
            id={id}
            type={allDay ? "date" : "datetime-local"}
            value={allDay ? String(v ?? "").slice(0, 10) : String(v ?? "").length === 10 ? `${v}T09:00` : v ?? ""}
            onChange={(e) => set(f.k, e.target.value)}
            dir="ltr"
            {...invalid}
          />
        </Field>
      );
    case "tel":
      return (
        <Field label={f.label} required={f.required} hint={err} className={cls} htmlFor={id}>
          <PhoneField id={id} value={v ?? ""} onChange={(x) => set(f.k, x)} invalid={!!error} />
        </Field>
      );
    default:
      return (
        <Field label={f.label} required={f.required} hint={err ?? f.hint} className={cls} htmlFor={id}>
          <Input
            id={id}
            type={f.kind === "email" ? "email" : f.kind === "url" ? "url" : f.kind === "password" ? "text" : "text"}
            inputMode={f.kind === "number" ? "decimal" : undefined}
            dir={["url", "email", "number"].includes(f.kind || "") ? "ltr" : undefined}
            value={v ?? ""}
            placeholder={ph}
            autoComplete="off"
            spellCheck={f.kind === "password" ? false : undefined}
            onChange={(e) => set(f.k, e.target.value)}
            {...invalid}
          />
        </Field>
      );
  }
}

/** Paste a Google Maps link (or "lat, lng") to fill the coordinates; or use the device position. */
function MapsPaste({ onCoords }: { onCoords: (c: { lat: number; lng: number }) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const apply = (s: string) => {
    setText(s);
    const c = coordsFromLink(s);
    if (c) {
      onCoords(c);
      setMsg(tr("Coordonnées trouvées : {lat}, {lng}", { lat: c.lat, lng: c.lng }));
    } else setMsg(s ? tr("Aucune coordonnée trouvée dans ce lien. Ouvrez le lieu dans Google Maps et copiez l'adresse de la page.") : "");
  };
  return (
    <Field
      label="Coller un lien Google Maps"
      htmlFor={id}
      className="sm:col-span-2"
      hint={msg || "Remplit la latitude et la longitude automatiquement."}
      action={
        "geolocation" in navigator ? (
          <Button
            size="sm"
            variant="ghost"
            icon="pin"
            onClick={() =>
              navigator.geolocation.getCurrentPosition(
                (p) => {
                  const c = { lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 };
                  onCoords(c);
                  setMsg(tr("Coordonnées trouvées : {lat}, {lng}", { lat: c.lat, lng: c.lng }));
                },
                () => setMsg(tr("Position indisponible (autorisation refusée).")),
                { enableHighAccuracy: true, timeout: 10000 },
              )
            }
          >
            {tr("Ma position")}
          </Button>
        ) : undefined
      }
    >
      <Input id={id} dir="ltr" value={text} onChange={(e) => apply(e.target.value)} placeholder="https://maps.google.com/…@33.58,-7.62…" />
    </Field>
  );
}

type LinkRow = { kind: string; url: string; label: string };

function LinksEditor({ value, onChange, error }: { value: LinkRow[]; onChange: (l: LinkRow[]) => void; error?: string }) {
  const update = (i: number, patch: Partial<LinkRow>) => onChange(value.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const placeholder = (kind: string) =>
    kind === "email" ? "contact@psiprod.com" : kind === "instagram" ? "https://www.instagram.com/…" : "https://…";
  return (
    <Field label="Boutons" required hint={error ? <span className="text-brand-600">{tr(error)}</span> : "Dans l'ordre d'affichage. Le texte du bouton est facultatif (le nom du réseau par défaut)."}>
      <div className="space-y-2">
        {value.map((l, i) => (
          <div key={i} className="grid grid-cols-1 gap-2 rounded-xl border border-fg/10 bg-fg/[0.015] p-2 sm:grid-cols-[150px_1fr_1fr_auto]">
            <Select value={l.kind} onChange={(e) => update(i, { kind: e.target.value })} aria-label={tr("Réseau")}>
              {SOCIAL_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {tr(k.label)}
                </option>
              ))}
            </Select>
            {/* An older button may hold a link instead of a number: it stays a link. */}
            {(l.kind === "phone" || l.kind === "whatsapp") && !/^[a-z]/i.test(l.url) ? (
              <PhoneField value={l.url} onChange={(url) => update(i, { url })} aria-label={tr("Téléphone")} />
            ) : (
              <Input dir="ltr" value={l.url} onChange={(e) => update(i, { url: e.target.value })} placeholder={placeholder(l.kind)} aria-label={tr("Lien")} />
            )}
            <Input value={l.label} onChange={(e) => update(i, { label: e.target.value })} placeholder={tr("Texte du bouton")} aria-label={tr("Texte du bouton")} />
            <div className="flex items-center justify-end">
              <IconButton icon="up" label="Monter" onClick={() => move(i, -1)} disabled={i === 0} />
              <IconButton icon="down" label="Descendre" onClick={() => move(i, 1)} disabled={i === value.length - 1} />
              <IconButton icon="trash" label="Supprimer" onClick={() => onChange(value.filter((_, k) => k !== i))} className="hover:text-brand" />
            </div>
          </div>
        ))}
        <Button size="sm" icon="plus" onClick={() => onChange([...value, { kind: value.length ? "website" : "instagram", url: "", label: "" }])} disabled={value.length >= 30}>
          {tr("Ajouter un bouton")}
        </Button>
      </div>
    </Field>
  );
}

function LandingOptions({ value, onChange }: { value: QrContent; onChange: (c: QrContent) => void }) {
  return (
    <div className="rounded-xl border border-fg/[0.08] bg-fg/[0.015] p-4">
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <QIcon name="app" className="h-4 w-4 text-fg/50" /> {tr("Page de scan")}
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ColorField label="Couleur d'accent" value={value.accent || ""} onChange={(v) => onChange({ ...value, accent: v })} allowEmpty emptyLabel="Rouge PSIPROD" />
        <Field label="Langue de la page" htmlFor="qr-landing-lang" hint="Automatique : selon la langue du téléphone (français, anglais ou arabe).">
          <Select id="qr-landing-lang" value={value.lang || ""} onChange={(e) => onChange({ ...value, lang: e.target.value })}>
            <option value="">{tr("Automatique")}</option>
            <option value="fr">Français</option>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Toggle checked={value.branding !== false} onChange={(v) => onChange({ ...value, branding: v })} label="Mention « QR code par PSIPROD » en bas de page" />
        </div>
      </div>
    </div>
  );
}

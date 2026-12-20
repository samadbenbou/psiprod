import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Alert } from "../biz/components";
import { tr, uiLocale, useUiLang } from "../i18n";
import { Button, Card, Field, Input, Loading, PageHeader, Toggle, errorMessage, useFeedback, useUnsavedWarning } from "../ui";
import { ContentForm } from "./ContentForm";
import { DesignPanel } from "./DesignPanel";
import { ModePill, QrSvg, Segmented, ltr } from "./components";
import { downloadPdf, downloadPng, downloadSvg, minPrintCm, pxToCm } from "./export";
import { QIcon } from "./icons";
import { assess } from "./quality";
import { DEFAULT_STYLE, renderQrSvg, type QrStyle } from "./render";
import { QR_TYPES, contentErrors, defaultContent, qrText, shortLink, siteOrigin, styleOf, typeDef, type QrContent, type QrItem, type QrType } from "./types";

type Draft = {
  type: QrType;
  dynamic: boolean;
  name: string;
  content: QrContent;
  style: QrStyle;
  folder: string;
  client: string;
  active: boolean;
  expires_at: string;
};

const STEPS = ["Type", "Contenu", "Design"];

const newDraft = (type: QrType, folder = "", client = ""): Draft => ({
  type,
  dynamic: typeDef(type).mode !== "never",
  name: "",
  content: defaultContent(type),
  style: { ...DEFAULT_STYLE, frameText: tr("Scannez-moi") },
  folder,
  client,
  active: true,
  expires_at: "",
});

const fromItem = (it: QrItem): Draft => ({
  type: it.type,
  dynamic: it.dynamic,
  name: it.name,
  content: { ...defaultContent(it.type), ...it.content },
  style: styleOf(it),
  folder: it.folder || "",
  client: it.client || "",
  active: it.active,
  expires_at: it.expires_at ? String(it.expires_at).slice(0, 16).replace(" ", "T") : "",
});

/** Name proposed from the content when none is typed. */
function suggestName(d: Draft) {
  const c = d.content;
  const host = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  };
  const v =
    d.type === "url" ? host(String(c.url || "")) :
    d.type === "vcard" ? [c.first_name, c.last_name].filter(Boolean).join(" ") || c.org :
    d.type === "event" || d.type === "images" || d.type === "links" || d.type === "pdf" || d.type === "video" ? c.title :
    d.type === "location" ? c.name || c.address :
    d.type === "app" ? c.name :
    d.type === "wifi" ? (c.ssid ? `Wi-Fi ${c.ssid}` : "") :
    d.type === "email" ? c.to :
    d.type === "phone" || d.type === "sms" || d.type === "whatsapp" ? c.phone :
    d.type === "text" ? String(c.text || "").slice(0, 40) : "";
  return String(v || "").trim() || tr(typeDef(d.type).label);
}

export default function EditorPage() {
  useUiLang();
  const { id } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();
  const nav = useNavigate();
  const fb = useFeedback();
  const editing = !!id && /^\d+$/.test(id);
  const initialType = QR_TYPES.some((t) => t.id === search.get("type")) ? (search.get("type") as QrType) : null;

  const [item, setItem] = useState<QrItem | null>(null);
  const [draft, setDraft] = useState<Draft>(() => newDraft(initialType ?? "url", search.get("folder") || "", search.get("client") || ""));
  const [saved, setSaved] = useState<string>(() => JSON.stringify(newDraft(initialType ?? "url", search.get("folder") || "", search.get("client") || "")));
  const [step, setStep] = useState<number>(() => (location.state as { step?: number } | null)?.step ?? (editing ? 1 : initialType ? 1 : 0));
  const [touched, setTouched] = useState(!!(location.state as { step?: number } | null)?.step);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [folders, setFolders] = useState<string[]>([]);
  const [clients, setClients] = useState<string[]>([]);

  useEffect(() => {
    if (!editing) return;
    let alive = true;
    setLoading(true);
    api<{ item: QrItem }>(`admin/qr/${id}`)
      .then((r) => {
        if (!alive) return;
        const d = fromItem(r.item);
        setItem(r.item);
        setDraft(d);
        setSaved(JSON.stringify(d));
      })
      .catch((e) => {
        fb.error(e);
        nav("/admin/qr", { replace: true });
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, editing]);

  useEffect(() => {
    api<{ items: QrItem[]; folders: string[] }>("admin/qr")
      .then((r) => {
        setFolders(r.folders);
        setClients([...new Set(r.items.map((i) => i.client).filter(Boolean))].sort((a, b) => a.localeCompare(b)));
      })
      .catch(() => {});
  }, []);

  const dirty = JSON.stringify(draft) !== saved;
  useUnsavedWarning(dirty && !saving);

  const def = typeDef(draft.type);
  const errors = useMemo(() => contentErrors(draft.type, draft.content), [draft.type, draft.content]);
  const hasErrors = Object.keys(errors).length > 0;
  const origin = siteOrigin();
  const text = useMemo(() => qrText({ type: draft.type, dynamic: draft.dynamic, content: draft.content, code: item?.code }, origin), [draft.type, draft.dynamic, draft.content, item?.code, origin]);
  const result = useMemo(() => {
    try {
      return text ? renderQrSvg(text, draft.style) : null;
    } catch {
      return null;
    }
  }, [text, draft.style]);
  const quality = result ? assess(result, draft.style) : null;

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const chooseType = (t: QrType) => {
    if (t !== draft.type) setDraft((d) => ({ ...d, type: t, dynamic: typeDef(t).mode !== "never", content: defaultContent(t) }));
    setTouched(false);
    setStep(1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goDesign = () => {
    setTouched(true);
    if (hasErrors) {
      fb.error(tr("Complétez les champs signalés avant de continuer."));
      return;
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const save = async () => {
    setTouched(true);
    if (hasErrors) {
      setStep(1);
      fb.error(tr("Complétez les champs signalés avant d'enregistrer."));
      return;
    }
    const d = { ...draft, name: draft.name.trim() || suggestName(draft) };
    setDraft(d);
    setSaving(true);
    try {
      const body = { ...d, expires_at: d.dynamic ? d.expires_at : "" };
      if (item) {
        const r = await api<{ item: QrItem }>(`admin/qr/${item.id}`, { method: "PUT", json: body });
        const nd = fromItem(r.item);
        setItem(r.item);
        setDraft(nd);
        setSaved(JSON.stringify(nd));
        fb.success(tr("QR code enregistré"));
      } else {
        const r = await api<{ item: QrItem }>("admin/qr", { method: "POST", json: body });
        setSaved(JSON.stringify(d));
        fb.success(r.item.dynamic ? tr("QR code créé : son lien court est prêt") : tr("QR code créé"));
        nav(`/admin/qr/${r.item.id}`, { replace: true, state: { step: Math.max(step, 1) } });
      }
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  const title = editing ? draft.name || tr("QR code") : tr("Nouveau QR code");
  const canStatic = def.mode === "both";

  return (
    <div>
      <PageHeader
        title={title}
        back="/admin/qr"
        description={editing ? undefined : "Choisissez un type, remplissez le contenu, puis personnalisez le design."}
        actions={
          <>
            {item?.dynamic && (
              <Link to={`/admin/qr/${item.id}/analytics`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]">
                <QIcon name="chart" className="h-[18px] w-[18px]" /> {tr("Statistiques")}
              </Link>
            )}
            {step > 0 && (
              <Button variant="primary" icon="check" loading={saving} onClick={save} disabled={!dirty && !!item}>
                {item ? tr("Enregistrer") : tr("Créer le QR code")}
              </Button>
            )}
          </>
        }
      />

      <Stepper step={step} onStep={(s) => (s === 2 ? goDesign() : setStep(s))} lockType={editing} />

      {step === 0 ? (
        <TypeGrid value={draft.type} onPick={chooseType} />
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-6">
            {step === 1 ? (
              <>
                <Card
                  title={def.label}
                  description={def.hint}
                  actions={
                    !editing ? (
                      <Button size="sm" variant="ghost" onClick={() => setStep(0)}>
                        {tr("Changer de type")}
                      </Button>
                    ) : undefined
                  }
                >
                  <ModeChooser draft={draft} canStatic={canStatic} locked={!!item} onChange={(dynamic) => set({ dynamic })} />
                  <ContentForm type={draft.type} dynamic={draft.dynamic} value={draft.content} onChange={(content) => set({ content })} errors={touched ? errors : {}} />
                </Card>
                <Card title="Nom et dossier" description="Pour retrouver le code dans la bibliothèque.">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Nom du QR code" htmlFor="qr-name" className="sm:col-span-2" hint="Visible uniquement dans l'administration.">
                      <Input id="qr-name" value={draft.name} maxLength={190} onChange={(e) => set({ name: e.target.value })} placeholder={suggestName(draft)} />
                    </Field>
                    <Field label="Dossier" htmlFor="qr-folder" hint="Ex. : Festival 2027, Badges, Clients…">
                      <Input id="qr-folder" value={draft.folder} maxLength={120} list="qr-folders" onChange={(e) => set({ folder: e.target.value })} />
                      <datalist id="qr-folders">
                        {folders.map((f) => (
                          <option key={f} value={f} />
                        ))}
                      </datalist>
                    </Field>
                    <Field label="Client / projet" htmlFor="qr-client">
                      <Input id="qr-client" value={draft.client} maxLength={190} list="qr-clients" onChange={(e) => set({ client: e.target.value })} />
                      <datalist id="qr-clients">
                        {clients.map((f) => (
                          <option key={f} value={f} />
                        ))}
                      </datalist>
                    </Field>
                    {draft.dynamic && (
                      <>
                        <div className="sm:col-span-2">
                          <Toggle checked={draft.active} onChange={(active) => set({ active })} label="Actif" hint="Désactivé, le code affiche « QR code désactivé » au lieu du contenu." />
                        </div>
                        <Field label="Date d'expiration (facultatif)" htmlFor="qr-expires" hint="Après cette date, le code affiche « QR code expiré ».">
                          <Input id="qr-expires" type="datetime-local" dir="ltr" value={draft.expires_at} onChange={(e) => set({ expires_at: e.target.value })} />
                        </Field>
                      </>
                    )}
                  </div>
                </Card>
                <div className="flex flex-wrap justify-between gap-2">
                  {!editing ? (
                    <Button icon="back" onClick={() => setStep(0)}>
                      {tr("Type")}
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button variant="dark" onClick={goDesign}>
                    {tr("Suivant : design")} <QIcon name="chevronRight" className="h-4 w-4" />
                  </Button>
                </div>
              </>
            ) : (
              <>
                <Card title="Design" description="Formes, couleurs, logo et cadre. L'aperçu se met à jour en direct.">
                  <DesignPanel style={draft.style} onChange={(style) => set({ style })} result={result} />
                </Card>
                <div className="flex flex-wrap justify-between gap-2">
                  <Button icon="back" onClick={() => setStep(1)}>
                    {tr("Contenu")}
                  </Button>
                  <Button variant="primary" icon="check" loading={saving} onClick={save} disabled={!dirty && !!item}>
                    {item ? tr("Enregistrer") : tr("Créer le QR code")}
                  </Button>
                </div>
              </>
            )}
          </div>
          <PreviewPanel draft={draft} item={item} text={text} result={result} quality={quality} dirty={dirty} hasErrors={hasErrors} onSave={save} saving={saving} />
        </div>
      )}
    </div>
  );
}

function Stepper({ step, onStep, lockType }: { step: number; onStep: (s: number) => void; lockType: boolean }) {
  return (
    <ol className="mb-6 flex items-center gap-2 overflow-x-auto text-sm" aria-label={tr("Étapes")}>
      {STEPS.map((s, i) => {
        const disabled = i === 0 && lockType;
        return (
          <li key={s} className="flex shrink-0 items-center gap-2">
            {i > 0 && <span className="h-px w-6 bg-fg/15 sm:w-10" aria-hidden="true" />}
            <button
              type="button"
              disabled={disabled}
              onClick={() => onStep(i)}
              aria-current={step === i ? "step" : undefined}
              className={cn("flex items-center gap-2 rounded-full py-1 pe-3 ps-1 font-medium transition-colors disabled:cursor-default", step === i ? "bg-fg text-surface" : "text-fg/60 hover:bg-fg/5 disabled:hover:bg-transparent")}
            >
              <span className={cn("grid h-6 w-6 place-items-center rounded-full text-xs font-bold", step === i ? "bg-brand text-white" : step > i ? "bg-fg/80 text-surface" : "bg-fg/10")}>
                {step > i ? <QIcon name="check" className="h-3.5 w-3.5" /> : i + 1}
              </span>
              {tr(s)}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function TypeGrid({ value, onPick }: { value: QrType; onPick: (t: QrType) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
      {QR_TYPES.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onPick(t.id)}
          className={cn(
            "group flex items-start gap-3 rounded-2xl border bg-surface p-4 text-start transition-[border-color,box-shadow] hover:border-brand/50 hover:shadow-lg focus-visible:border-brand",
            value === t.id ? "border-brand/60" : "border-fg/[0.08]",
          )}
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand/[0.07] text-brand transition-colors group-hover:bg-brand group-hover:text-white">
            <QIcon name={t.icon} className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block font-semibold">{tr(t.label)}</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-fg/50">{tr(t.hint)}</span>
            <span className="mt-2 block text-[11px] font-semibold uppercase tracking-wide text-fg/35">
              {t.mode === "only" ? tr("Dynamique") : t.mode === "never" ? tr("Statique") : tr("Dynamique ou statique")}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

function ModeChooser({ draft, canStatic, locked, onChange }: { draft: Draft; canStatic: boolean; locked: boolean; onChange: (dynamic: boolean) => void }) {
  const mode = typeDef(draft.type).mode;
  return (
    <div className="mb-6 space-y-3">
      {!locked && canStatic && (
        <Segmented
          label="Type de QR code"
          value={draft.dynamic ? "dynamic" : "static"}
          onChange={(v) => onChange(v === "dynamic")}
          options={[
            { value: "dynamic", label: "Dynamique (recommandé)" },
            { value: "static", label: "Statique" },
          ]}
        />
      )}
      {draft.dynamic ? (
        <p className="flex items-start gap-2 rounded-xl bg-sky-500/[0.07] px-3 py-2.5 text-sm text-fg/70">
          <QIcon name="chart" className="mt-0.5 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300" />
          <span>
            {tr("Dynamique : le code contient un lien court. Vous pouvez modifier le contenu après l'impression, désactiver le code et suivre les scans (pays, ville, téléphone…).")}
            {locked && <span className="mt-1 block text-xs text-fg/45">{tr("Un code déjà créé ne peut pas changer de mode.")}</span>}
          </span>
        </p>
      ) : (
        <Alert tone="amber" icon="lock" title="QR code statique : non modifiable et non suivi">
          {mode === "never"
            ? tr("Ce type de contenu est encodé directement dans le code (le téléphone le lit sans connexion). Une fois imprimé, il ne peut plus être modifié et ses scans ne peuvent pas être comptés.")
            : tr("Le contenu est encodé directement dans le code : une fois imprimé, il ne peut plus être modifié, et ses scans ne peuvent pas être comptés. Choisissez « Dynamique » pour pouvoir le modifier et voir les statistiques.")}
        </Alert>
      )}
    </div>
  );
}

function PreviewPanel({
  draft,
  item,
  text,
  result,
  quality,
  dirty,
  hasErrors,
  onSave,
  saving,
}: {
  draft: Draft;
  item: QrItem | null;
  text: string;
  result: ReturnType<typeof renderQrSvg> | null;
  quality: ReturnType<typeof assess> | null;
  dirty: boolean;
  hasErrors: boolean;
  onSave: () => void;
  saving: boolean;
}) {
  const fb = useFeedback();
  const [busy, setBusy] = useState("");
  const [cm, setCm] = useState<number>(0);
  const modules = result ? result.code.size + draft.style.margin * 2 : 25;
  const minCm = minPrintCm(modules);
  const pdfCm = cm || Math.max(minCm, 5);
  const link = item?.dynamic ? shortLink(item.code) : "";
  const pending = draft.dynamic && !item;
  const blocked = pending || hasErrors || !result || quality?.level === "bad";
  const name = draft.name || "qr-code";

  const run = async (kind: string, fn: () => Promise<void>) => {
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      fb.error(e instanceof Error && e.message === "logo" ? tr("Le logo n'a pas pu être intégré au fichier (image inaccessible). Choisissez une image de la médiathèque.") : errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  const tone = quality?.level === "excellent" || quality?.level === "good" ? "text-emerald-700 bg-emerald-500/10 dark:text-emerald-300" : quality?.level === "check" ? "text-amber-800 bg-amber-500/15 dark:text-amber-300" : "text-brand-600 bg-brand/10";

  return (
    <aside className="min-w-0 lg:sticky lg:top-6" aria-label={tr("Aperçu")}>
      <div className="rounded-2xl border border-fg/[0.07] bg-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">{tr("Aperçu")}</h2>
          <ModePill dynamic={draft.dynamic} />
        </div>
        <div className={cn("mx-auto grid max-w-[320px] place-items-center rounded-xl p-3", draft.style.transparent ? "bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:16px_16px]" : "bg-fg/[0.03]")}>
          {text ? <QrSvg text={text} style={draft.style} title={draft.name} className="w-full" /> : <p className="py-16 text-center text-sm text-fg/40">{tr("Remplissez le contenu pour voir le code.")}</p>}
        </div>

        {quality && (
          <div className="mt-4">
            <p className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", tone)}>
              <QIcon name={quality.level === "bad" ? "alert" : "scan"} className="h-3.5 w-3.5" />
              {tr(quality.label)}
            </p>
            {quality.issues.length > 0 && (
              <ul className="mt-2 space-y-1.5 text-xs">
                {quality.issues.map((i) => (
                  <li key={i.text} className={cn("flex gap-1.5", i.tone === "error" ? "text-brand-600" : i.tone === "warn" ? "text-amber-800 dark:text-amber-300" : "text-fg/55")}>
                    <span aria-hidden="true">•</span>
                    <span>{tr(i.text, i.vars)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {result && (
          <p className="mt-3 text-xs text-fg/45">
            {tr("Version {v} · {n} × {n} modules · correction {e}", { v: ltr(result.code.version), n: ltr(result.code.size), e: draft.style.ecc })}
          </p>
        )}

        <div className="mt-4 border-t border-fg/[0.06] pt-4">
          {draft.dynamic ? (
            item ? (
              <div>
                <p className="mb-1.5 text-xs font-medium text-fg/50">{tr("Lien court")}</p>
                <div className="flex items-center gap-1 rounded-lg border border-fg/10 bg-fg/[0.02] ps-3">
                  <a href={link} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate py-2 font-mono text-[13px] hover:text-brand" dir="ltr">
                    {link.replace(/^https?:\/\//, "")}
                  </a>
                  <button
                    type="button"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-fg/50 hover:bg-fg/5 hover:text-fg"
                    aria-label={tr("Copier le lien")}
                    title={tr("Copier le lien")}
                    onClick={() => navigator.clipboard.writeText(link).then(() => fb.success(tr("Lien copié")), () => fb.error(tr("Copie impossible")))}
                  >
                    <QIcon name="copy" className="h-4 w-4" />
                  </button>
                </div>
                {dirty && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{tr("Modifications non enregistrées : le code imprimé ne change pas, mais le contenu n'est mis à jour qu'à l'enregistrement.")}</p>}
              </div>
            ) : (
              <p className="text-xs text-fg/55">{tr("Le lien court (et le code définitif) est créé à l'enregistrement. Enregistrez avant de télécharger.")}</p>
            )
          ) : (
            <p className="text-xs text-fg/55">{tr("Statique : le contenu est dans le code. Il ne pourra plus être modifié une fois imprimé et les scans ne sont pas comptés.")}</p>
          )}
        </div>

        <div className="mt-4 border-t border-fg/[0.06] pt-4">
          <p className="mb-2 text-xs font-medium text-fg/50">{tr("Télécharger")}</p>
          {pending ? (
            <Button variant="primary" className="w-full" icon="check" loading={saving} onClick={onSave}>
              {tr("Créer et obtenir le code")}
            </Button>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" icon="download" disabled={blocked} loading={busy === "png"} onClick={() => run("png", () => downloadPng(name, text, draft.style))}>
                  PNG <span className="text-fg/45" dir="ltr">{draft.style.size}px</span>
                </Button>
                <Button size="sm" icon="download" disabled={blocked} loading={busy === "svg"} onClick={() => run("svg", () => downloadSvg(name, text, draft.style))}>
                  SVG
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" icon="printer" className="flex-1" disabled={blocked} loading={busy === "pdf"} onClick={() => run("pdf", () => downloadPdf(name, text, draft.style, pdfCm))}>
                  {tr("PDF impression")}
                </Button>
                <label className="flex h-8 items-center gap-1 rounded-lg border border-fg/10 px-2 text-xs text-fg/60" dir="ltr">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step={0.5}
                    value={pdfCm}
                    onChange={(e) => setCm(Math.max(1, Math.min(100, Number(e.target.value) || 0)))}
                    className="w-10 bg-transparent text-end font-semibold text-fg outline-none"
                    aria-label={tr("Largeur du PDF en centimètres")}
                  />
                  cm
                </label>
              </div>
              <p className="text-[11px] leading-snug text-fg/45">
                {tr("PNG de {px} px = {cm} cm à 300 dpi. Taille minimale conseillée : {min} cm.", { px: ltr(draft.style.size), cm: ltr(pxToCm(draft.style.size).toLocaleString(uiLocale())), min: ltr(minCm.toLocaleString(uiLocale())) })}
              </p>
              {quality?.level === "bad" && <p className="text-xs text-brand-600">{tr("Corrigez les problèmes de lisibilité avant de télécharger.")}</p>}
            </div>
          )}
          <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-snug text-fg/45">
            <QIcon name="phone" className="mt-px h-3.5 w-3.5 shrink-0" />
            {tr("Testez toujours le code avec deux ou trois téléphones avant d'imprimer.")}
          </p>
        </div>
      </div>
    </aside>
  );
}

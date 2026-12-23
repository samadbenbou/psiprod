import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Menu, SearchInput, Toolbar } from "../biz/components";
import { Sparkline, compact } from "../charts";
import { tr, trn, useUiLang } from "../i18n";
import { Button, Empty, Loading, PageHeader, Select, formatDate, useFeedback, useLoad } from "../ui";
import { ModePill, QrSvg, TypeBadge, ltr } from "./components";
import { downloadPng, downloadSvg } from "./export";
import { QIcon } from "./icons";
import { QR_TYPES, qrText, shortLink, styleOf, type QrItem } from "./types";
import { useRowSelect, type RowProps } from "../select";

type ListData = { items: QrItem[]; folders: string[]; days: string[] };

export default function LibraryPage() {
  useUiLang();
  const fb = useFeedback();
  const nav = useNavigate();
  const { data, setData, loading, reload } = useLoad<ListData>("admin/qr");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [folder, setFolder] = useState("");
  const [mode, setMode] = useState("");

  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.items || []).filter(
      (i) =>
        (!type || i.type === type) &&
        (!folder || (folder === "-" ? !i.folder : i.folder === folder)) &&
        (!mode || (mode === "dynamic" ? i.dynamic : mode === "static" ? !i.dynamic : mode === "inactive" ? !i.active && i.dynamic : true)) &&
        (!s || [i.name, i.code, i.folder, i.client, JSON.stringify(i.content)].some((v) => String(v || "").toLowerCase().includes(s))),
    );
  }, [data, q, type, folder, mode]);

  const all = data?.items || [];
  const stats = useMemo(() => {
    const dyn = all.filter((i) => i.dynamic);
    return {
      total: all.length,
      dynamic: dyn.length,
      scans: dyn.reduce((a, i) => a + (i.scans || 0), 0),
      week: dyn.reduce((a, i) => a + (i.last7 || []).reduce((x, y) => x + y, 0), 0),
    };
  }, [all]);

  const patch = async (it: QrItem, body: Partial<QrItem>) => {
    try {
      const r = await api<{ item: QrItem }>(`admin/qr/${it.id}`, { method: "PATCH", json: body });
      setData((d) => (d ? { ...d, items: d.items.map((x) => (x.id === it.id ? { ...x, ...r.item, scans: x.scans, unique: x.unique, last7: x.last7, last_scan_at: x.last_scan_at } : x)) } : d));
      if (body.active !== undefined) fb.success(body.active ? tr("QR code activé") : tr("QR code désactivé"));
    } catch (e) {
      fb.error(e);
    }
  };

  const duplicate = async (it: QrItem) => {
    try {
      const r = await api<{ item: QrItem }>(`admin/qr/${it.id}/duplicate`, { method: "POST" });
      fb.success(tr("QR code dupliqué"));
      nav(`/admin/qr/${r.item.id}`);
    } catch (e) {
      fb.error(e);
    }
  };

  const remove = async (it: QrItem) => {
    const ok = await fb.confirm({
      title: tr("Supprimer « {name} » ?", { name: it.name }),
      text: it.dynamic
        ? tr("Les codes déjà imprimés afficheront « QR code introuvable » et toutes les statistiques de scan seront supprimées. Pour suspendre le code sans perdre ses données, désactivez-le plutôt.")
        : tr("Le code est retiré de la bibliothèque. Les codes statiques déjà imprimés continuent de fonctionner."),
      confirmLabel: tr("Supprimer"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`admin/qr/${it.id}`, { method: "DELETE" });
      setData((d) => (d ? { ...d, items: d.items.filter((x) => x.id !== it.id) } : d));
      fb.success(tr("QR code supprimé"));
    } catch (e) {
      fb.error(e);
    }
  };

  const download = async (it: QrItem, kind: "png" | "svg") => {
    try {
      const text = qrText(it);
      const style = styleOf(it);
      if (kind === "png") await downloadPng(it.name, text, style);
      else await downloadSvg(it.name, text, style);
    } catch (e) {
      fb.error(e instanceof Error && e.message === "logo" ? tr("Le logo n'a pas pu être intégré au fichier (image inaccessible). Choisissez une image de la médiathèque.") : e);
    }
  };

  const copy = (it: QrItem) =>
    navigator.clipboard.writeText(shortLink(it.code)).then(
      () => fb.success(tr("Lien copié")),
      () => fb.error(tr("Copie impossible")),
    );

  const filtered = !!(q || type || folder || mode);

  const sel = useRowSelect({
    rows: items,
    path: (it) => `admin/qr/${it.id}`,
    swipe: true,
    text: "Les codes dynamiques déjà imprimés ne fonctionneront plus et leurs statistiques seront supprimées.",
    onDeleted: (ids) => setData((d) => (d ? { ...d, items: d.items.filter((x) => !ids.has(x.id)) } : d)),
  });

  return (
    <div>
      {sel.bar}
      <PageHeader
        title="QR codes"
        description="Créez des QR codes pour les clients, les projets, les festivals et les badges de l'équipe, puis suivez leurs scans."
        actions={
          <>
            <Link to="/admin/qr/analytics" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]">
              <QIcon name="chart" className="h-[18px] w-[18px]" /> {tr("Statistiques")}
            </Link>
            <Link to="/admin/qr/badges" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]">
              <QIcon name="idcard" className="h-[18px] w-[18px]" /> {tr("Badges")}
            </Link>
            <Link to="/admin/qr/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
              <QIcon name="plus" className="h-[18px] w-[18px]" /> {tr("Créer un QR code")}
            </Link>
          </>
        }
      />

      {loading && !data ? (
        <Loading />
      ) : !all.length ? (
        <>
          <Empty
            icon="qr"
            title="Créez votre premier QR code"
            text="Lien, carte de visite, Wi-Fi, localisation, événement, galerie… Personnalisez les formes, les couleurs et le logo, puis suivez les scans."
            action={
              <Link to="/admin/qr/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
                <QIcon name="plus" className="h-[18px] w-[18px]" /> {tr("Créer un QR code")}
              </Link>
            }
          />
          <QuickStart />
        </>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MiniStat label="QR codes" value={stats.total} icon="qr" />
            <MiniStat label="Dynamiques (suivis)" value={stats.dynamic} icon="chart" />
            <MiniStat label="Scans au total" value={stats.scans} icon="scan" />
            <MiniStat label="Scans sur 7 jours" value={stats.week} icon="trendUp" />
          </div>
          <Toolbar>
            <SearchInput value={q} onChange={setQ} placeholder={tr("Rechercher un nom, un lien, un client…")} className="w-full sm:w-72" />
            <Select value={type} onChange={(e) => setType(e.target.value)} className="w-full sm:w-48" aria-label={tr("Type")}>
              <option value="">{tr("Tous les types")}</option>
              {QR_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {tr(t.label)}
                </option>
              ))}
            </Select>
            <Select value={folder} onChange={(e) => setFolder(e.target.value)} className="w-full sm:w-48" aria-label={tr("Dossier")}>
              <option value="">{tr("Tous les dossiers")}</option>
              {data?.folders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
              <option value="-">{tr("Sans dossier")}</option>
            </Select>
            <Select value={mode} onChange={(e) => setMode(e.target.value)} className="w-full sm:w-44" aria-label={tr("Dynamique ou statique")}>
              <option value="">{tr("Dynamiques et statiques")}</option>
              <option value="dynamic">{tr("Dynamiques")}</option>
              <option value="static">{tr("Statiques")}</option>
              <option value="inactive">{tr("Désactivés")}</option>
            </Select>
            <Button variant="ghost" icon="refresh" onClick={reload} aria-label={tr("Actualiser")} title={tr("Actualiser")} />
          </Toolbar>
          {filtered && (
            <p className="mb-3 text-sm text-fg/50">
              {trn(items.length, "{n} QR code", "{n} QR codes")}
              <button type="button" className="ms-2 font-medium text-fg/70 underline" onClick={() => (setQ(""), setType(""), setFolder(""), setMode(""))}>
                {tr("Effacer les filtres")}
              </button>
            </p>
          )}
          {items.length ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {items.map((it) => (
                <QrCard key={it.id} it={it} rowProps={sel.row(it)} onToggle={() => patch(it, { active: !it.active })} onDuplicate={() => duplicate(it)} onDelete={() => remove(it)} onDownload={(k) => download(it, k)} onCopy={() => copy(it)} onFolder={(f) => setFolder(f)} />
              ))}
            </div>
          ) : (
            <Empty icon="search" title="Aucun QR code ne correspond" text="Essayez une autre recherche ou effacez les filtres." />
          )}
        </>
      )}
    </div>
  );
}

function MiniStat({ label, value, icon }: { label: string; value: number; icon: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-fg/[0.07] bg-surface p-4">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fg/[0.05] text-fg/60">
        <QIcon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-xl font-bold tabular-nums leading-tight">{compact(value)}</p>
        <p className="truncate text-xs text-fg/50">{tr(label)}</p>
      </div>
    </div>
  );
}

function QrCard({
  it,
  onToggle,
  onDuplicate,
  onDelete,
  onDownload,
  onCopy,
  onFolder,
  rowProps,
}: {
  it: QrItem;
  onToggle: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDownload: (k: "png" | "svg") => void;
  onCopy: () => void;
  onFolder: (f: string) => void;
  rowProps: RowProps;
}) {
  const text = useMemo(() => qrText(it), [it]);
  const style = useMemo(() => ({ ...styleOf(it), frame: "none" as const, margin: 2 }), [it]);
  const week = (it.last7 || []).reduce((a, b) => a + b, 0);
  const expired = !!it.expires_at && new Date(String(it.expires_at).replace(" ", "T")) < new Date();
  return (
    <article {...rowProps} className={cn("flex flex-col rounded-2xl border bg-surface p-4 transition-shadow hover:shadow-lg", it.dynamic && !it.active ? "border-dashed border-fg/15" : "border-fg/[0.07]")}>
      <div className="flex gap-4">
        <Link to={`/admin/qr/${it.id}`} className={cn("block w-24 shrink-0 self-start overflow-hidden rounded-xl border border-fg/[0.06] sm:w-28", it.dynamic && !it.active && "opacity-40 grayscale")} aria-label={tr("Modifier « {name} »", { name: it.name })}>
          <QrSvg text={text} style={style} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <Link to={`/admin/qr/${it.id}`} className="min-w-0 hover:text-brand">
              <h2 className="truncate font-semibold" title={it.name}>
                {it.name}
              </h2>
            </Link>
            <Menu
              items={[
                { label: "Modifier", icon: "edit", to: `/admin/qr/${it.id}` },
                ...(it.dynamic ? [{ label: "Statistiques", icon: "chart", to: `/admin/qr/${it.id}/analytics` }, { label: "Copier le lien", icon: "copy", onClick: onCopy }] : []),
                { label: "Dupliquer", icon: "duplicate", onClick: onDuplicate },
                { label: "Télécharger en PNG", icon: "download", onClick: () => onDownload("png") },
                { label: "Télécharger en SVG", icon: "download", onClick: () => onDownload("svg") },
                { divider: true, label: "" },
                { label: "Supprimer", icon: "trash", onClick: onDelete, danger: true },
              ]}
            />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <TypeBadge type={it.type} />
            <ModePill dynamic={it.dynamic} />
            {it.dynamic && !it.active && <span className="rounded-full bg-fg/[0.06] px-2 py-0.5 text-[11px] font-semibold text-fg/55">{tr("Désactivé")}</span>}
            {it.dynamic && it.active && expired && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700">{tr("Expiré")}</span>}
          </div>
          {(it.folder || it.client) && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg/50">
              {it.folder && (
                <button type="button" onClick={() => onFolder(it.folder)} className="inline-flex items-center gap-1 hover:text-fg" title={tr("Filtrer par dossier")}>
                  <QIcon name="layers" className="h-3.5 w-3.5" />
                  {it.folder}
                </button>
              )}
              {it.client && (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <QIcon name="briefcase" className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{it.client}</span>
                </span>
              )}
            </p>
          )}
          {it.dynamic && (
            <p className="mt-2 truncate font-mono text-xs text-fg/45" dir="ltr">
              /q/{it.code}
            </p>
          )}
        </div>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3 border-t border-fg/[0.06] pt-3">
        {it.dynamic ? (
          <>
            <Link to={`/admin/qr/${it.id}/analytics`} className="group min-w-0" title={it.last_scan_at ? tr("Dernier scan : {d}", { d: formatDate(it.last_scan_at) }) : undefined}>
              <p className="text-lg font-bold tabular-nums leading-none group-hover:text-brand">
                {ltr(compact(it.scans || 0))} <span className="text-xs font-medium text-fg/45">{trn(it.scans || 0, "scan", "scans")}</span>
              </p>
              <p className="mt-1 text-xs text-fg/45">{tr("{n} sur 7 jours · {u} uniques", { n: ltr(week), u: ltr(compact(it.unique || 0)) })}</p>
            </Link>
            <div className="flex items-center gap-3">
              <Sparkline values={it.last7 || []} width={72} height={26} color={week ? "var(--color-brand)" : "var(--color-grid)"} />
              <button
                type="button"
                role="switch"
                aria-checked={it.active}
                aria-label={it.active ? tr("Désactiver le QR code") : tr("Activer le QR code")}
                title={it.active ? tr("Actif : cliquez pour désactiver") : tr("Désactivé : cliquez pour activer")}
                onClick={onToggle}
                className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", it.active ? "bg-brand" : "bg-fg/15")}
              >
                <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[inset-inline-start]", it.active ? "start-[18px]" : "start-0.5")} />
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-xs text-fg/45">{tr("Statique : scans non suivis")}</p>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" icon="download" onClick={() => onDownload("png")}>
                PNG
              </Button>
            </div>
          </>
        )}
      </div>
    </article>
  );
}

/** Shortcuts shown on the empty library. */
function QuickStart() {
  const picks = ["url", "vcard", "event", "wifi", "location", "links"] as const;
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {picks.map((p) => {
        const t = QR_TYPES.find((x) => x.id === p)!;
        return (
          <Link key={p} to={`/admin/qr/new?type=${p}`} className="flex flex-col items-center gap-2 rounded-2xl border border-fg/[0.07] bg-surface p-4 text-center text-sm font-medium hover:border-brand/40 hover:shadow-lg">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand/[0.07] text-brand">
              <QIcon name={t.icon} className="h-5 w-5" />
            </span>
            {tr(t.label)}
          </Link>
        );
      })}
    </div>
  );
}

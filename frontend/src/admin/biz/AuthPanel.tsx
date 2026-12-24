/**
 * "Authenticité" card of a document page (quotes, invoices…, contracts, HR documents): the verification link encoded in
 * the printed QR, its fingerprint, how many times it was checked, and regenerate / revoke. The token itself is always
 * created by the server (api/_lib/verify.js), never here.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../lib/api";
import { Button, Card, Icon, IconButton, useFeedback } from "../ui";
import { useAdmin } from "../context";
import { tr, uiLocale } from "../i18n";
import { QrSvg, showsAuthQr, verifyUrl } from "./AuthQr";
import { Pill } from "./components";
import type { BizSettings, DocVerify, VerifyDocKind } from "./types";

/** Server timestamps are UTC ("2026-12-19 22:45:07"). */
function when(s?: string | null) {
  if (!s) return "";
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString(uiLocale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const DEVICE: Record<string, string> = { mobile: "Mobile", tablet: "Tablette", desktop: "Ordinateur" };

export function AuthPanel({
  endpoint,
  kind,
  verify,
  print,
  issued,
  onChange,
  issueLabel,
  onIssue,
}: {
  /** e.g. admin/biz/documents/12 (the panel calls <endpoint>/verify) */
  endpoint: string;
  kind: VerifyDocKind;
  verify: DocVerify | null | undefined;
  /** Print settings (is the QR printed on this kind of document?). */
  print: Partial<BizSettings["print"]> | undefined;
  /** The document is issued (not a draft): the server gives it a token on the next read. */
  issued: boolean;
  onChange: (v: DocVerify) => void;
  /** Button that issues a draft (e.g. « Marquer « Envoyé » »). */
  issueLabel?: string;
  onIssue?: () => void;
}) {
  const { can } = useAdmin();
  const fb = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const state = verify?.state ?? "unavailable";

  // A draft issued from elsewhere (status menu, e-mail): fetch its new token.
  useEffect(() => {
    if (!issued || state !== "draft") return;
    let live = true;
    api<{ verify: DocVerify }>(`${endpoint}/verify`)
      .then((r) => live && onChange(r.verify))
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issued, state, endpoint]);

  const run = async (key: string, method: "POST" | "DELETE", message: string) => {
    setBusy(key);
    try {
      const r = await api<{ verify: DocVerify }>(`${endpoint}/verify`, { method });
      onChange(r.verify);
      fb.success(message);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(null);
    }
  };

  const regenerate = async () => {
    if (
      !(await fb.confirm({
        title: "Générer un nouveau QR d’authenticité ?",
        text: "L’ancien QR code ne fonctionnera plus : les exemplaires déjà envoyés afficheront « Document introuvable ou révoqué ». Réimprimez ou renvoyez ensuite le document.",
        confirmLabel: "Générer un nouveau QR",
      }))
    )
      return;
    await run("new", "POST", tr("Nouveau QR d’authenticité généré."));
  };

  const revoke = async () => {
    if (
      !(await fb.confirm({
        title: "Révoquer le QR d’authenticité ?",
        text: "Les exemplaires existants afficheront « Document introuvable ou révoqué » et le document ne portera plus de QR jusqu’à ce que vous en génériez un nouveau.",
        confirmLabel: "Révoquer",
        danger: true,
      }))
    )
      return;
    await run("revoke", "DELETE", tr("QR d’authenticité révoqué."));
  };

  const url = verify?.path ? verifyUrl(verify.path) : "";
  const printed = showsAuthQr(print, kind, verify);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      fb.success(tr("Lien copié."));
    } catch {
      fb.error(new Error("Copie impossible : sélectionnez le lien à la main."));
    }
  };

  return (
    <Card
      title="Authenticité"
      actions={state === "active" ? <Pill tone="green">QR actif</Pill> : state === "revoked" ? <Pill tone="red">Révoqué</Pill> : state === "draft" ? <Pill tone="neutral">Brouillon</Pill> : undefined}
    >
      {state === "active" && verify && (
        <div className="space-y-4">
          <div className="flex items-start gap-4">
            <a href={url} target="_blank" rel="noreferrer" className="shrink-0 rounded-xl border border-fg/10 bg-white p-1.5" title={tr("Ouvrir la page de vérification")}>
              <QrSvg text={url} size={84} quiet={1} />
            </a>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-fg/50">{tr("Lien de vérification")}</p>
              <p className="mt-0.5 break-all font-mono text-[12.5px] leading-snug">
                <bdi dir="ltr">{url.replace(/^https?:\/\//, "")}</bdi>
              </p>
              <div className="mt-1.5 flex items-center gap-1">
                <IconButton icon="copy" label="Copier le lien" onClick={copy} />
                <a href={url} target="_blank" rel="noreferrer" className="grid h-8 w-8 place-items-center rounded-lg text-fg/55 transition-colors hover:bg-fg/5 hover:text-fg" title={tr("Ouvrir la page de vérification")} aria-label={tr("Ouvrir la page de vérification")}>
                  <Icon name="external" className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-fg/[0.04] px-3.5 py-2.5">
            <p className="text-[12px] text-fg/50">{tr("Empreinte imprimée sous le QR")}</p>
            <p className="font-mono text-[15px] font-semibold tracking-wider">
              <bdi dir="ltr">{verify.fingerprint}</bdi>
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-fg/45">{tr("Vérifications")}</dt>
              <dd className="text-lg font-bold tabular-nums">{verify.checks ?? 0}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-fg/45">{tr("Dernière vérification")}</dt>
              <dd className="font-medium">{verify.last_check_at ? when(verify.last_check_at) : tr("Jamais")}</dd>
            </div>
          </dl>

          {!!verify.recent?.length && (
            <ul className="divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.07] text-[13px]">
              {verify.recent.slice(0, 5).map((c, i) => (
                <li key={i} className="flex items-center gap-2 px-3 py-2">
                  <Icon name={c.device === "desktop" ? "monitor" : "devices"} className="h-4 w-4 shrink-0 text-fg/40" />
                  <span className="min-w-0 flex-1 truncate">{when(c.at)}</span>
                  <span className="text-fg/50">
                    {tr(DEVICE[c.device] || "Appareil")}
                    {c.country ? ` · ${c.country}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {!printed && (
            <p className="flex gap-2 rounded-xl bg-amber-500/[0.08] px-3 py-2 text-[13px] text-amber-800 dark:text-amber-300">
              <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {tr("Le QR n’est pas imprimé sur ce type de document.")}{" "}
                {can("bizsettings") && (
                  <Link to="/admin/business-settings#verify" className="font-medium underline">
                    {tr("Paramètres")}
                  </Link>
                )}
              </span>
            </p>
          )}

          <p className="text-[12.5px] leading-relaxed text-fg/50">{tr("Le QR imprimé ouvre une page de notre site, servie depuis notre base de données, qui confirme que le document est authentique.")}</p>

          <div className="flex flex-wrap gap-2 border-t border-fg/[0.06] pt-4">
            <Button size="sm" icon="refresh" loading={busy === "new"} onClick={regenerate}>
              {tr("Nouveau QR")}
            </Button>
            <Button size="sm" variant="ghost" icon="x" loading={busy === "revoke"} onClick={revoke} className="text-brand-600 hover:text-brand-600">
              {tr("Révoquer")}
            </Button>
          </div>
        </div>
      )}

      {state === "draft" && (
        <div className="space-y-3 text-sm">
          <p className="text-fg/65">{tr("Le QR d’authenticité est attribué à l’émission du document : un brouillon n’en porte pas.")}</p>
          {onIssue && issueLabel && (
            <Button size="sm" variant="dark" icon="check" onClick={onIssue}>
              {issueLabel}
            </Button>
          )}
        </div>
      )}

      {state === "revoked" && (
        <div className="space-y-3 text-sm">
          <p className="text-fg/65">
            {verify?.revoked_at ? tr("QR révoqué le {date}.", { date: when(verify.revoked_at) }) : tr("QR révoqué.")}{" "}
            {tr("Les anciens exemplaires affichent « Document introuvable ou révoqué » et le document n’a plus de QR.")}
          </p>
          <Button size="sm" icon="qr" loading={busy === "new"} onClick={() => run("new", "POST", tr("Nouveau QR d’authenticité généré."))}>
            {tr("Générer un nouveau QR")}
          </Button>
        </div>
      )}

      {state === "unavailable" && <p className="text-sm text-fg/55">{tr("Vérification indisponible pour le moment.")}</p>}
    </Card>
  );
}

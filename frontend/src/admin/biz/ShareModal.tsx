/** Partager: PDF, impression, lien public, WhatsApp, e-mail (avec le PDF en pièce jointe). */
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Button, Field, Icon, Input, Modal, Textarea, Toggle, useFeedback } from "../ui";
import { DOC_META, dateFr, money } from "./calc";
import type { DocVariant } from "./DocumentView";
import { blobToBase64, downloadBlob, pdfName, printStage } from "./pdf";
import { useBiz } from "./store";
import type { BizDoc, Party } from "./types";

type Tab = "share" | "whatsapp" | "email";

function fill(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

/** Moroccan numbers: 06… / 07… / 05… → 2126…; keeps international numbers. */
export function waNumber(phone: string) {
  let d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (/^0[5-7]\d{8}$/.test(d)) d = `212${d.slice(1)}`;
  return d.replace(/^212(0)/, "212");
}

export function ShareModal({
  open,
  onClose,
  doc,
  party,
  getPdf,
  setVariant,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  doc: BizDoc;
  party: Partial<Party> | null;
  getPdf: (variant?: DocVariant) => Promise<Blob>;
  setVariant: (v: DocVariant) => void;
  onChanged: (patch: Partial<BizDoc>) => void;
}) {
  const fb = useFeedback();
  const { biz, meta } = useBiz();
  const [tab, setTab] = useState<Tab>("share");
  const [busy, setBusy] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [waText, setWaText] = useState("");
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [attach, setAttach] = useState(true);
  const [withLink, setWithLink] = useState(false);
  const meta0 = DOC_META[doc.type];
  const url = doc.share_token ? `${window.location.origin}/doc/${doc.share_token}` : "";

  const vars = {
    type: meta0.label,
    type_lower: meta0.article,
    number: doc.number,
    company: biz?.company.name || "PSIPROD",
    client: party?.contact_name || party?.name || doc.party_name || "",
    total: money(doc.total, doc.currency),
    due_date: dateFr(doc.due_date),
  };

  useEffect(() => {
    if (!open || !biz) return;
    setTab("share");
    setPhone(party?.phone || "");
    setTo(party?.email || "");
    setCc("");
    setSubject(fill(biz.email.subject, vars));
    setMessage(fill(biz.email.body, vars));
    setWaText(
      `Bonjour ${vars.client},\n\nVoici ${meta0.article} n° ${doc.number} d’un montant de ${vars.total}${doc.due_date && doc.type === "invoice" ? `, échéance le ${vars.due_date}` : ""}.\n\nCordialement,\n${vars.company}`,
    );
    setAttach(true);
    setWithLink(!!doc.share_token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, biz]);

  const ensureLink = async () => {
    if (doc.share_token) return url;
    const r = await api<{ token: string; url: string }>(`admin/biz/documents/${doc.id}/share`, { method: "POST" });
    onChanged({ share_token: r.token });
    return `${window.location.origin}/doc/${r.token}`;
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(null);
    }
  };

  const filename = pdfName(doc.number, doc.party_name);
  const canShareFiles = typeof navigator !== "undefined" && "canShare" in navigator;

  return (
    <Modal open={open} onClose={onClose} size="lg" title={`Partager ${meta0.article} ${doc.number}`}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-fg/[0.03] px-4 py-3 text-sm">
        <div className="min-w-0">
          <p className="truncate font-semibold">{doc.party_name || "—"}</p>
          <p className="text-fg/50">
            {meta0.label} {doc.number} · {dateFr(doc.date)}
          </p>
        </div>
        <p className="text-lg font-bold tabular-nums">{money(doc.total, doc.currency)}</p>
      </div>

      <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-fg/[0.05] p-1">
        {(
          [
            ["share", "Télécharger & lien", "link"],
            ["whatsapp", "WhatsApp", "whatsapp"],
            ["email", "E-mail", "mail"],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn("flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-medium", tab === id ? "bg-surface shadow-sm" : "text-fg/55 hover:text-fg")}
          >
            <Icon name={icon} className="h-4 w-4" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {tab === "share" && (
        <div className="space-y-5">
          <div className="grid gap-2 sm:grid-cols-2">
            <ActionTile
              icon="download"
              title="Télécharger le PDF"
              text="Format A4, prêt à envoyer."
              loading={busy === "pdf"}
              onClick={() => run("pdf", async () => downloadBlob(await getPdf("a4"), filename))}
            />
            <ActionTile icon="printer" title="Imprimer" text="Impression A4 (texte vectoriel)." onClick={() => run("print", async () => {
              setVariant("a4");
              await new Promise((r) => setTimeout(r, 30));
              await printStage("a4");
            })} />
            <ActionTile
              icon="receipt"
              title="Ticket 80 mm"
              text="Impression thermique / compacte."
              onClick={() =>
                run("ticket", async () => {
                  setVariant("ticket");
                  await new Promise((r) => setTimeout(r, 60));
                  await printStage("ticket");
                  setVariant("a4");
                })
              }
            />
            {canShareFiles && (
              <ActionTile
                icon="share"
                title="Partager…"
                text="Menu de partage de l’appareil (mobile)."
                loading={busy === "native"}
                onClick={() =>
                  run("native", async () => {
                    const file = new File([await getPdf("a4")], filename, { type: "application/pdf" });
                    const data: ShareData = { files: [file], title: `${meta0.label} ${doc.number}`, text: `${meta0.label} ${doc.number} — ${vars.company}` };
                    if (navigator.canShare(data)) await navigator.share(data).catch(() => undefined);
                    else downloadBlob(file, filename);
                  })
                }
              />
            )}
          </div>

          <div className="rounded-xl border border-fg/[0.08] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">Lien de consultation en ligne</p>
                <p className="text-[13px] text-fg/50">Votre client consulte, imprime et télécharge le document sans compte. Lien non indexé, désactivable à tout moment.</p>
              </div>
            </div>
            {url ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 font-mono text-[12.5px]" />
                <Button
                  icon="copy"
                  onClick={async () => {
                    await navigator.clipboard.writeText(url).catch(() => undefined);
                    fb.success("Lien copié.");
                  }}
                >
                  Copier
                </Button>
                <Button icon="external" onClick={() => window.open(url, "_blank", "noopener")}>
                  Ouvrir
                </Button>
                <Button
                  variant="ghost"
                  icon="x"
                  loading={busy === "revoke"}
                  onClick={() =>
                    run("revoke", async () => {
                      await api(`admin/biz/documents/${doc.id}/share`, { method: "DELETE" });
                      onChanged({ share_token: null });
                      fb.success("Lien désactivé.");
                    })
                  }
                >
                  Désactiver
                </Button>
              </div>
            ) : (
              <Button className="mt-3" icon="link" loading={busy === "link"} onClick={() => run("link", async () => void (await ensureLink()))}>
                Créer le lien
              </Button>
            )}
          </div>
        </div>
      )}

      {tab === "whatsapp" && (
        <div className="space-y-4">
          <Field label="Numéro WhatsApp" hint="Format international ou marocain (06…, 07…). Laisser vide pour choisir le contact dans WhatsApp.">
            <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+212 6…" />
          </Field>
          <Field label="Message">
            <Textarea rows={7} value={waText} onChange={(e) => setWaText(e.target.value)} />
          </Field>
          <p className="text-[13px] text-fg/50">Le lien de consultation en ligne est ajouté au message (il est créé s’il n’existe pas encore). WhatsApp ne permet pas de joindre un PDF depuis un lien : utilisez « Partager… » sur mobile pour envoyer le fichier.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="primary"
              icon="whatsapp"
              loading={busy === "wa"}
              onClick={() =>
                run("wa", async () => {
                  const link = await ensureLink();
                  const text = `${waText}\n\n${link}`;
                  const n = waNumber(phone);
                  window.open(`https://wa.me/${n}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
                })
              }
            >
              Ouvrir WhatsApp
            </Button>
          </div>
        </div>
      )}

      {tab === "email" && (
        <div className="space-y-4">
          {!meta?.mail && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-sm">
              <p className="font-semibold">Envoi direct non configuré</p>
              <p className="mt-0.5 text-fg/65">Ajoutez SMTP_HOST, SMTP_PORT, SMTP_USER et SMTP_PASS dans Vercel pour envoyer depuis le tableau de bord avec le PDF en pièce jointe. En attendant, ouvrez votre messagerie avec le lien du document.</p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Destinataire(s)" required hint="Séparez plusieurs adresses par une virgule.">
              <Input type="email" multiple value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Field label="Copie (Cc)">
              <Input type="email" multiple value={cc} onChange={(e) => setCc(e.target.value)} />
            </Field>
          </div>
          <Field label="Objet">
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label="Message">
            <Textarea rows={8} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Toggle checked={attach} onChange={setAttach} label="Joindre le PDF" />
            <Toggle checked={withLink} onChange={setWithLink} label="Ajouter le lien en ligne" />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              icon="mail"
              loading={busy === "mailto"}
              onClick={() =>
                run("mailto", async () => {
                  const link = await ensureLink();
                  const body = `${message}\n\n${link}`;
                  window.location.href = `mailto:${encodeURIComponent(to)}?${cc ? `cc=${encodeURIComponent(cc)}&` : ""}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
                })
              }
            >
              Ouvrir ma messagerie
            </Button>
            {meta?.mail && (
              <Button
                variant="primary"
                icon="mail"
                loading={busy === "send"}
                disabled={!to.trim()}
                onClick={() =>
                  run("send", async () => {
                    if (withLink) await ensureLink();
                    const pdf = attach ? await blobToBase64(await getPdf("a4")) : "";
                    await api(`admin/biz/documents/${doc.id}/email`, {
                      method: "POST",
                      json: { to, cc, subject, message, pdf, filename, include_link: withLink },
                    });
                    onChanged({ sent_at: new Date().toISOString(), ...(doc.type === "quote" && doc.status === "draft" ? { status: "sent", effective_status: "sent" } : {}) });
                    fb.success(`E-mail envoyé à ${to}.`);
                    onClose();
                  })
                }
              >
                Envoyer
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function ActionTile({ icon, title, text, onClick, loading }: { icon: string; title: string; text: string; onClick: () => void; loading?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="flex items-center gap-3 rounded-xl border border-fg/[0.08] px-4 py-3 text-left transition-colors hover:border-fg/20 hover:bg-fg/[0.02] disabled:opacity-60"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-fg/[0.05]">
        {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-fg/20 border-t-fg" /> : <Icon name={icon} className="h-5 w-5" />}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-[12.5px] text-fg/50">{text}</span>
      </span>
    </button>
  );
}

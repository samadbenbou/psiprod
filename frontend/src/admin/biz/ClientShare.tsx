/** Share a client card: designed PDF, printing, and a QR code that opens the card online (can be turned off at any time). */
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { tr, uiLang } from "../i18n";
import { qrMatrix } from "../qr";
import { Button, Field, Icon, Input, Loading, Modal, Select, useFeedback } from "../ui";
import { QrSvg } from "./AuthQr";
import { ClientCardView } from "./ClientCardView";
import type { DocLang } from "./doc-i18n";
import { ScaledPaper } from "./DocumentView";
import { PaperStage } from "./paper";
import { downloadBlob, pdfName, printStage, renderPdf } from "./pdf";
import { useBiz } from "./store";
import type { Party } from "./types";

/** QR code as a PNG of about 1000 px, for WhatsApp or printing. */
async function qrPng(text: string): Promise<Blob | null> {
  const m = qrMatrix(text);
  const quiet = 4;
  const n = m.length + quiet * 2;
  const px = Math.ceil(1000 / n);
  const c = document.createElement("canvas");
  c.width = c.height = n * px;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#000";
  m.forEach((row, y) => row.forEach((on, x) => on && ctx.fillRect((x + quiet) * px, (y + quiet) * px, px, px)));
  return new Promise((r) => c.toBlob(r, "image/png"));
}

export function ClientShareModal({ client, onClose, onChanged }: { client: Party | null; onClose: () => void; onChanged: (token: string | null) => void }) {
  return (
    <Modal open={!!client} onClose={onClose} size="xl" title={tr("Partager la fiche client")}>
      {client && <Share client={client} onChanged={onChanged} />}
    </Modal>
  );
}

function Share({ client, onChanged }: { client: Party; onChanged: (token: string | null) => void }) {
  const fb = useFeedback();
  const { biz } = useBiz();
  const stage = useRef<HTMLDivElement>(null);
  const [lang, setLang] = useState<DocLang>(uiLang());
  const [token, setToken] = useState(client.card_token || null);
  const [busy, setBusy] = useState("");
  useEffect(() => setToken(client.card_token || null), [client]);
  if (!biz) return <Loading />;
  const url = token ? `${window.location.origin}/doc/${token}` : "";

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy("");
    }
  };
  const change = (t: string | null) => {
    setToken(t);
    onChanged(t);
  };
  const turnOff = async () => {
    if (!(await fb.confirm({ title: tr("Désactiver ce QR code ?"), text: tr("Le lien et tous les QR codes déjà envoyés ou imprimés ne marcheront plus."), confirmLabel: tr("Désactiver"), danger: true }))) return;
    await run("off", async () => {
      await api(`admin/biz/clients/${client.id}/card`, { method: "DELETE" });
      change(null);
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="order-2 min-w-0 rounded-xl bg-fg/[0.05] p-3 sm:p-5 lg:order-1">
        <div dir="ltr">
          <ScaledPaper>
            <ClientCardView client={client} biz={biz} lang={lang} url={url} className="shadow-lg" />
          </ScaledPaper>
        </div>
        <PaperStage>
          <ClientCardView ref={stage} client={client} biz={biz} lang={lang} url={url} />
        </PaperStage>
      </div>
      <div className="order-1 space-y-6 lg:order-2">
        <section>
          <h4 className="mb-3 font-semibold">{tr("Fiche en PDF")}</h4>
          <Field label={tr("Langue du document")}>
            <Select value={lang} onChange={(e) => setLang(e.target.value as DocLang)}>
              <option value="fr">Français</option>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </Select>
          </Field>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" icon="download" loading={busy === "pdf"} onClick={() =>
                run("pdf", async () => {
                  if (stage.current) downloadBlob(await renderPdf(stage.current), pdfName(client.code || "client", client.name));
                })
              }
            >
              {tr("Télécharger le PDF")}
            </Button>
            <Button icon="printer" onClick={() => void printStage()}>
              {tr("Imprimer")}
            </Button>
          </div>
        </section>
        <section className="border-t border-fg/[0.07] pt-5">
          <h4 className="font-semibold">{tr("QR code de la fiche")}</h4>
          {url ? (
            <>
              <div className="mx-auto my-4 w-fit rounded-xl border border-fg/10 bg-white p-2">
                <QrSvg text={url} size={180} quiet={2} />
              </div>
              <Input readOnly dir="ltr" value={url} onFocus={(e) => e.currentTarget.select()} aria-label={tr("Lien de la fiche")} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  icon="copy"
                  onClick={() =>
                    run("copy", async () => {
                      await navigator.clipboard.writeText(url);
                      fb.success(tr("Lien copié."));
                    })
                  }
                >
                  {tr("Copier")}
                </Button>
                <Button
                  size="sm"
                  icon="download"
                  onClick={() =>
                    run("png", async () => {
                      const png = await qrPng(url);
                      if (png) downloadBlob(png, pdfName(`QR_${client.code || "client"}`, client.name).replace(/\.pdf$/, ".png"));
                    })
                  }
                >
                  {tr("Image PNG")}
                </Button>
                <Button size="sm" icon="external" onClick={() => window.open(url, "_blank", "noopener")}>
                  {tr("Ouvrir")}
                </Button>
                <Button size="sm" variant="danger" loading={busy === "off"} onClick={turnOff}>
                  {tr("Désactiver")}
                </Button>
              </div>
            </>
          ) : (
            <Button className="mt-3" icon="qr" loading={busy === "on"} onClick={() => run("on", async () => change((await api<{ token: string }>(`admin/biz/clients/${client.id}/card`, { method: "POST" })).token))}>
              {tr("Créer le QR code")}
            </Button>
          )}
          <p className="mt-3 flex gap-2 text-xs leading-relaxed text-fg/55">
            <Icon name="lock" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {tr("Toute personne qui scanne ce QR code voit cette fiche : identifiants, adresse, téléphone, e-mail et site web. Les factures, soldes et notes internes n’y sont jamais.")}
          </p>
        </section>
      </div>
    </div>
  );
}

/**
 * Public read-only view of a shared commercial document: /doc/<token>.
 * The token (random, revocable from the admin) is the only credential; the page is noindex.
 */
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { api } from "../lib/api";
import { DOC_META, dateFr, money } from "../admin/biz/calc";
import { DocumentView, PrintStage, ScaledPaper } from "../admin/biz/DocumentView";
import { downloadBlob, pdfName, printStage, renderPdf } from "../admin/biz/pdf";
import type { ClientPayload } from "../admin/biz/SharedClient";
import type { BizDoc, ContractRenderData, DocRenderData, Party } from "../admin/biz/types";

/** Shared contracts use the same /doc/<token> links (payload `kind: "contract"`). */
const SharedContract = lazy(() => import("../admin/biz/SharedContract"));
/** Client cards (QR code) and forms filled in by a client: `kind: "client"` and `kind: "client_form"`. */
const SharedClient = lazy(() => import("../admin/biz/SharedClient"));

type Payload = { document: BizDoc & { lines: DocRenderData["doc"]["lines"] }; party: Partial<Party> | null; biz: DocRenderData["biz"] };

export default function SharedDocument() {
  const { token = "" } = useParams();
  const [data, setData] = useState<DocRenderData | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [contract, setContract] = useState<ContractRenderData | null>(null);
  const [client, setClient] = useState<ClientPayload | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    api<Payload>(`doc/${encodeURIComponent(token)}`)
      .then((r) => {
        if (!live) return;
        const c = r as unknown as ContractRenderData & { kind?: string };
        if (c.kind === "contract") return setContract({ contract: c.contract, party: c.party, biz: c.biz });
        if (c.kind === "client" || c.kind === "client_form") return setClient(r as unknown as ClientPayload);
        setData({ doc: r.document, party: r.party, biz: r.biz });
        document.title = `${DOC_META[r.document.type].label} ${r.document.number} — ${r.biz.company.name}`;
      })
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [token]);

  const download = async () => {
    if (!data || !stage.current) return;
    setBusy(true);
    try {
      downloadBlob(await renderPdf(stage.current), pdfName(data.doc.number, data.party?.name));
    } finally {
      setBusy(false);
    }
  };

  if (error)
    return (
      <main className="grid min-h-screen place-items-center bg-[#f4f4f5] p-6 text-center text-[#18181b]">
        <div>
          <p className="text-5xl font-bold">404</p>
          <h1 className="mt-3 text-lg font-semibold">Document introuvable</h1>
          <p className="mt-1 max-w-sm text-sm text-[#71717a]">Ce lien de partage a expiré ou a été désactivé. Demandez un nouveau lien à votre interlocuteur.</p>
        </div>
      </main>
    );

  if (contract)
    return (
      <Suspense fallback={<main className="min-h-screen bg-[#ececef]" />}>
        <SharedContract data={contract} />
      </Suspense>
    );

  if (client)
    return (
      <Suspense fallback={<main className="min-h-screen bg-[#f4f4f5]" />}>
        <SharedClient data={client} token={token} />
      </Suspense>
    );

  const d = data?.doc;
  return (
    <main className="min-h-screen bg-[#ececef] text-[#18181b]">
      <header className="sticky top-0 z-10 border-b border-black/[0.06] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[900px] flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{d ? `${DOC_META[d.type].label} ${d.number}` : "Chargement…"}</p>
            {d && data && (
              <p className="truncate text-xs text-[#71717a]">
                {data.biz.company.name} · {dateFr(d.date)} · {money(d.total, d.currency)}
                {d.type === "invoice" && d.remaining > 0.005 && d.remaining < d.total - 0.005 && ` · reste ${money(d.remaining, d.currency)}`}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={!data} onClick={() => printStage("a4")} className="inline-flex h-9 items-center rounded-lg border border-black/10 bg-white px-3 text-sm font-medium hover:bg-black/[0.03] disabled:opacity-50">
              Imprimer
            </button>
            <button type="button" disabled={!data || busy} onClick={download} className="inline-flex h-9 items-center rounded-lg bg-[#18181b] px-3.5 text-sm font-medium text-white hover:bg-black disabled:opacity-60">
              {busy ? "Préparation…" : "Télécharger le PDF"}
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[900px] px-3 py-6 sm:px-4 sm:py-10">
        {data ? (
          <ScaledPaper>
            <DocumentView data={data} className="shadow-xl" />
          </ScaledPaper>
        ) : (
          <div className="mx-auto aspect-[210/297] w-full max-w-[794px] animate-pulse rounded bg-white" />
        )}
        {data && (
          <p className="mt-6 text-center text-xs text-[#71717a]">
            Document émis par {data.biz.company.name}
            {data.biz.company.email && (
              <>
                {" "}
                ·{" "}
                <a className="underline" href={`mailto:${data.biz.company.email}?subject=${encodeURIComponent(`${DOC_META[data.doc.type].label} ${data.doc.number}`)}`}>
                  {data.biz.company.email}
                </a>
              </>
            )}
            {data.biz.company.phone && ` · ${data.biz.company.phone}`}
          </p>
        )}
      </div>
      <PrintStage ref={stage} data={data} />
    </main>
  );
}

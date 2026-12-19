/** Public read-only view of a shared contract (/doc/<token>), loaded by pages/SharedDocument when the payload is a contract. */
import { useEffect, useRef, useState } from "react";
import { CONTRACT_PAGE_FOOTER, ContractView, contractPrintCss } from "./ContractView";
import { CONTRACT_TITLE } from "./contract-clauses";
import { dateL } from "./doc-i18n";
import { ScaledPaper } from "./DocumentView";
import { PaperStage } from "./paper";
import { downloadBlob, pdfName, printStage, renderPdf } from "./pdf";
import type { ContractRenderData } from "./types";

const UI = {
  fr: { print: "Imprimer", pdf: "Télécharger le PDF", busy: "Préparation…", issued: "Document émis par", contract: "Contrat" },
  ar: { print: "طباعة", pdf: "تحميل PDF", busy: "جارٍ التحضير…", issued: "وثيقة صادرة عن", contract: "عقد" },
  en: { print: "Print", pdf: "Download PDF", busy: "Preparing…", issued: "Document issued by", contract: "Agreement" },
};

export default function SharedContract({ data }: { data: ContractRenderData }) {
  const k = data.contract;
  const t = UI[k.lang] || UI.fr;
  const stage = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const initials = k.options?.show_initials ?? data.biz.contract.show_initials;
  useEffect(() => {
    document.title = `${k.title || CONTRACT_TITLE[k.lang]} ${k.number} — ${data.biz.company.name}`;
  }, [k, data.biz.company.name]);

  const download = async () => {
    if (!stage.current) return;
    setBusy(true);
    try {
      const f = CONTRACT_PAGE_FOOTER[k.lang];
      const blob = await renderPdf(stage.current, "a4", { margins: { top: 14, bottom: 16 }, footer: (i, n) => ({ start: initials ? f.initials : undefined, end: f.page(i, n) }), rtl: k.lang === "ar" });
      downloadBlob(blob, pdfName(k.number, data.party?.name));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#ececef] text-[#18181b]">
      <header className="sticky top-0 z-10 border-b border-black/[0.06] bg-white/90 backdrop-blur" dir={k.lang === "ar" ? "rtl" : "ltr"}>
        <div className="mx-auto flex max-w-[900px] flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {t.contract} <bdi>{k.number}</bdi>
            </p>
            <p className="truncate text-xs text-[#71717a]">
              {data.biz.company.name} · {dateL(k.lang, k.date)}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void printStage("a4", contractPrintCss(k.lang, initials))} className="inline-flex h-9 items-center rounded-lg border border-black/10 bg-white px-3 text-sm font-medium hover:bg-black/[0.03]">
              {t.print}
            </button>
            <button type="button" disabled={busy} onClick={() => void download()} className="inline-flex h-9 items-center rounded-lg bg-[#18181b] px-3.5 text-sm font-medium text-white hover:bg-black disabled:opacity-60">
              {busy ? t.busy : t.pdf}
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[900px] px-3 py-6 sm:px-4 sm:py-10">
        <ScaledPaper>
          <ContractView data={data} className="shadow-xl" />
        </ScaledPaper>
        <p className="mt-6 text-center text-xs text-[#71717a]">
          {t.issued} {data.biz.company.name}
          {data.biz.company.email && (
            <>
              {" · "}
              <a className="underline" href={`mailto:${data.biz.company.email}?subject=${encodeURIComponent(`${t.contract} ${k.number}`)}`}>
                {data.biz.company.email}
              </a>
            </>
          )}
          {data.biz.company.phone && ` · ${data.biz.company.phone}`}
        </p>
      </div>
      <PaperStage>
        <ContractView ref={stage} data={data} />
      </PaperStage>
    </main>
  );
}

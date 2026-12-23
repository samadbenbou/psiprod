/** "Mon compte" card for administrators: does the free AI really work? (POST /api/admin/ai/check) */
import { useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { tr } from "../i18n";
import { Button, Card, Icon, errorText, useFeedback } from "../ui";

/** For each use: "" when it works, otherwise an error code. */
type Check = { text: string; photo: string; voice: string };

const USES: [keyof Check, string][] = [
  ["text", "Correction des articles, SEO et assistant"],
  ["photo", "Lecture des CIN"],
  ["voice", "Commandes à la voix"],
];

const A = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">
    {children}
  </a>
);

export function AiCheckCard() {
  const fb = useFeedback();
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Check | null>(null);

  const run = async () => {
    setBusy(true);
    try {
      setR(await api<Check>("admin/ai/check", { method: "POST", json: {} }));
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };

  const errors = r ? [...new Set(USES.map(([k]) => r[k]).filter(Boolean))] : [];

  return (
    <Card title="IA gratuite (Vercel)" description="Vérifie que l’IA répond. Aucune clé à créer : le site utilise le crédit gratuit de votre compte Vercel.">
      <div id="ia" className="space-y-4 text-[13px] leading-relaxed">
        <Button icon="sparkles" loading={busy} onClick={() => void run()}>
          {tr("Tester l’IA")}
        </Button>
        {r && (
          <div role="status" className={cn("space-y-1 rounded-xl p-3 font-medium", errors.length ? "bg-amber-500/10 text-amber-700" : "bg-emerald-500/10 text-emerald-700")}>
            {errors.length ? errors.map((code) => <p key={code}>{errorText(code)}</p>) : tr("L’IA fonctionne.")}
          </div>
        )}
        {r && (
          <ul className="space-y-1.5">
            {USES.map(([k, label]) => (
              <li key={k} className="flex items-center gap-2">
                <Icon name={r[k] ? "x" : "check"} className={cn("h-4 w-4", r[k] ? "text-brand" : "text-emerald-700")} /> {tr(label)}
              </li>
            ))}
          </ul>
        )}
        {(!r || errors.length > 0) && (
          <ol className="list-decimal space-y-1.5 ps-5 text-fg/70">
            <li>
              {tr("Ouvrez AI Gateway dans Vercel et ajoutez une carte bancaire si Vercel la demande :")} <A href="https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway&title=Go+to+AI+Gateway">AI Gateway</A>
            </li>
            <li>{tr("N’achetez pas de crédits et laissez « Auto-reload » désactivé : l’IA reste alors gratuite et s’arrête quand le crédit du mois est épuisé.")}</li>
            <li>{tr("Revenez ici et testez.")}</li>
          </ol>
        )}
      </div>
    </Card>
  );
}

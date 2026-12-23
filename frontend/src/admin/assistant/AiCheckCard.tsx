/** "Mon compte" card for administrators: is the free AI key in place, and does it really work? (POST /api/admin/ai/check) */
import { useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { tr } from "../i18n";
import { Button, Card, Icon, errorText, useFeedback } from "../ui";

type Check = { key: boolean; looks_right: boolean; ok: boolean; error: string; models: { text: boolean; photo: boolean; voice: boolean } };

const KEYS_URL = "https://console.groq.com/keys";
const VERCEL_URL = "https://vercel.com/samadbenbou/psiprod";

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

  const uses: [boolean, string][] = r
    ? [
        [r.ok && r.models.text, "Correction des articles, SEO et assistant"],
        [r.models.photo, "Lecture des CIN"],
        [r.models.voice, "Commandes à la voix"],
      ]
    : [];

  return (
    <Card title="IA gratuite (Groq)" description="Vérifie que la clé GROQ_API_KEY est en place et que l’IA répond.">
      <div id="ia" className="space-y-4 text-[13px] leading-relaxed">
        <Button icon="sparkles" loading={busy} onClick={() => void run()}>
          {tr("Tester l’IA")}
        </Button>
        {r && (
          <div role="status" className={cn("rounded-xl p-3 font-medium", r.ok ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-700")}>
            {r.ok ? tr("L’IA fonctionne.") : !r.key ? tr("Le site ne trouve pas la clé GROQ_API_KEY.") : !r.looks_right ? tr("Cette clé ne vient pas de Groq : elle doit commencer par « gsk_ ».") : errorText(r.error)}
          </div>
        )}
        {r?.key && r.error !== "ai_key_invalid" && r.error !== "ai_unreachable" && (
          <ul className="space-y-1.5">
            {uses.map(([on, label]) => (
              <li key={label} className="flex items-center gap-2">
                <Icon name={on ? "check" : "x"} className={cn("h-4 w-4", on ? "text-emerald-700" : "text-brand")} /> {tr(label)}
              </li>
            ))}
          </ul>
        )}
        {(!r || !r.ok) && (
          <ol className="list-decimal space-y-1.5 ps-5 text-fg/70">
            <li>
              {tr("Créez une clé gratuite, sans carte bancaire :")} <A href={KEYS_URL}>console.groq.com/keys</A>
            </li>
            <li>
              {tr("Ajoutez-la dans Vercel sous le nom GROQ_API_KEY, pour Production :")} <A href={`${VERCEL_URL}/settings/environment-variables`}>{tr("Variables Vercel")}</A>
            </li>
            <li>
              {tr("Redéployez la dernière version (⋯ → Redeploy), sinon la clé n’est pas prise en compte :")} <A href={`${VERCEL_URL}/deployments`}>{tr("Déploiements Vercel")}</A>
            </li>
            <li>{tr("Revenez ici et testez.")}</li>
          </ol>
        )}
      </div>
    </Card>
  );
}

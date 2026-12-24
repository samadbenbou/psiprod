import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { tr } from "../i18n";
import { Badge, Button, formatDate, useFeedback } from "../ui";
import { problem } from "./ReceivingCard";

type Quota = { used: number; limit: number } | null;
type Check = {
  missing: { id: string; from: string; to: string[]; subject: string; created_at: string }[];
  refused: { id: string; from: string; to: string[]; status: string; created_at: string }[];
  daily: Quota;
  monthly: Quota;
};

const REFUSED: Record<string, string> = {
  bounced: "Adresse refusée",
  failed: "Échec de l'envoi",
  suppressed: "Adresse bloquée",
  complained: "Signalé comme spam",
};

/** Are all the e-mails really received and sent? Compares the mail service with the mailboxes. */
export function CheckCard({ onRecovered }: { onRecovered: () => void }) {
  const fb = useFeedback();
  const [state, setState] = useState<Check | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const check = async () => {
    setBusy(true);
    setError("");
    try {
      setState(await api<Check>("admin/mail-accounts/check"));
    } catch (e) {
      setError(tr(problem(e)));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => void check(), []);

  const recover = async () => {
    setBusy(true);
    try {
      const r = await api<{ recovered: number }>("admin/mail-accounts/check", { method: "POST" });
      fb.success(tr("{n} message(s) remis dans les boîtes", { n: r.recovered }));
      onRecovered();
      await check();
    } catch (e) {
      fb.error(tr(problem(e)));
      setBusy(false);
    }
  };

  const full = [state?.daily, state?.monthly].some((q) => q && q.used >= q.limit);
  const fine = !!state && !state.missing.length && !full;

  return (
    <section className="mt-6 rounded-2xl border border-fg/[0.07] bg-surface p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{tr("Contrôle des e-mails")}</h2>
          <p className="mt-0.5 text-sm text-fg/60">{tr("Les 100 derniers e-mails reçus et envoyés, comparés avec les boîtes.")}</p>
        </div>
        {state && <Badge tone={fine ? "green" : "amber"}>{tr(fine ? "Tout est arrivé" : "À vérifier")}</Badge>}
        <Button loading={busy} onClick={() => void check()}>
          {tr("Vérifier")}
        </Button>
      </div>
      {error && <p className="mt-3 text-sm text-brand-600">{error}</p>}
      {state && (state.daily || state.monthly) && (
        <p className="mt-3 text-sm text-fg/60">
          {state.daily && tr("Aujourd'hui : {used} sur {limit} e-mails.", state.daily)} {state.monthly && tr("Ce mois : {used} sur {limit}.", state.monthly)}
        </p>
      )}
      {full && <p className="mt-2 text-sm text-amber-700">{tr("La limite de Resend est atteinte : les e-mails sont bloqués jusqu'à ce qu'elle soit remise à zéro.")}</p>}
      {!!state?.missing.length && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">{tr("Reçus, mais dans aucune boîte")}</h3>
            <Button variant="primary" size="sm" loading={busy} onClick={() => void recover()}>
              {tr("Remettre dans les boîtes")}
            </Button>
          </div>
          <p className="mt-1 text-xs text-fg/50">{tr("Perdus en route, ou supprimés définitivement par leur destinataire avant la mise en place de ce contrôle.")}</p>
          <Lines items={state.missing.map((m) => ({ ...m, note: m.subject }))} />
        </div>
      )}
      {!!state?.refused.length && (
        <div className="mt-4">
          <h3 className="text-sm font-medium">{tr("Envoyés, mais non remis")}</h3>
          <Lines items={state.refused.map((m) => ({ ...m, note: tr(REFUSED[m.status] ?? m.status) }))} />
        </div>
      )}
    </section>
  );
}

function Lines({ items }: { items: { id: string; from: string; to: string[]; note: string; created_at: string }[] }) {
  return (
    <ul className="mt-2 divide-y divide-fg/[0.06] rounded-xl bg-fg/[0.04] px-4 text-sm">
      {items.map((m) => (
        <li key={m.id} className="py-2.5">
          <p className="break-words" dir="ltr">
            {m.from} → {m.to.join(", ")}
          </p>
          <p className="mt-0.5 break-words text-xs text-fg/55">
            {formatDate(m.created_at)} · {m.note}
          </p>
        </li>
      ))}
    </ul>
  );
}

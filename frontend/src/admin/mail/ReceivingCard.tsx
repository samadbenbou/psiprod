import { useEffect, useState } from "react";
import { ApiError, api } from "../../lib/api";
import { tr } from "../i18n";
import { Badge, Button, IconButton, useFeedback } from "../ui";

type Receiving = {
  mailbox: boolean;
  connected: boolean;
  record: { value: string; priority: number; verified: boolean } | null;
  mx: { value: string; priority: number }[];
  pointed: boolean;
};

const PROBLEMS: Record<string, string> = {
  mail_not_configured: "Ajoutez d'abord RESEND_API_KEY dans Vercel.",
  needs_full_access: "La clé RESEND_API_KEY ne permet que l'envoi. Remplacez-la dans Vercel par une clé « Full access » de Resend.",
  resend_domain_missing: "Le domaine psiprod.com n'est pas dans le compte Resend de cette clé.",
  resend_failed: "Resend n'a pas répondu comme prévu. Réessayez dans un instant.",
};
export const problem = (e: unknown) => (e instanceof ApiError && PROBLEMS[String(e.data?.error)]) || PROBLEMS.resend_failed;

/** Receiving outside e-mail in the mailboxes: done from here, except the MX record. */
export function ReceivingCard({ mailboxes }: { mailboxes: number }) {
  const fb = useFeedback();
  const [state, setState] = useState<Receiving | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (method: "GET" | "POST") => {
    setBusy(true);
    setError("");
    try {
      setState(await api<Receiving>("admin/mail-accounts/receiving", { method }));
    } catch (e) {
      setError(tr(problem(e)));
    } finally {
      setBusy(false);
    }
  };
  // Read again when a mailbox is added or removed.
  useEffect(() => void run("GET"), [mailboxes]);

  const copy = (value: string) => {
    void navigator.clipboard?.writeText(value);
    fb.success(tr("Copié"));
  };
  const done = !!state && state.connected && state.pointed && !!state.record?.verified;

  return (
    <section className="mt-6 rounded-2xl border border-fg/[0.07] bg-surface p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{tr("Réception des e-mails")}</h2>
          <p className="mt-0.5 text-sm text-fg/60">{tr("Les e-mails envoyés à une adresse @psiprod.com arrivent dans mail.psiprod.com.")}</p>
        </div>
        {state && <Badge tone={done ? "green" : "amber"}>{tr(done ? "Active" : "À terminer")}</Badge>}
        {state && !done && (
          <Button variant="primary" loading={busy} onClick={() => void run("POST")}>
            {tr(state.connected ? "Vérifier" : "Activer la réception")}
          </Button>
        )}
        {error && (
          <Button loading={busy} onClick={() => void run("GET")}>
            {tr("Réessayer")}
          </Button>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-brand-600">{error}</p>}
      {state && !state.mailbox && <p className="mt-3 text-sm text-amber-700">{tr("La boîte contact@psiprod.com n'existe pas encore. Créez-la avec « Nouveau compte ».")}</p>}
      {state?.connected && state.record && !state.pointed && (
        <div className="mt-4 space-y-3 text-sm">
          <p>{tr("Dernière étape : dans Vercel, Domains, psiprod.com, supprimez les enregistrements MX actuels et ajoutez celui-ci. Revenez ensuite ici et cliquez sur « Vérifier ».")}</p>
          <dl className="grid gap-x-6 gap-y-2 rounded-xl bg-fg/[0.04] p-4 sm:grid-cols-[auto_1fr]">
            <dt className="text-fg/55">Type</dt>
            <dd>MX</dd>
            <dt className="text-fg/55">Name</dt>
            <dd>{tr("laisser vide")}</dd>
            <dt className="text-fg/55">Value</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <code className="truncate" dir="ltr">{state.record.value}</code>
              <IconButton icon="copy" label={tr("Copier")} onClick={() => copy(state.record!.value)} />
            </dd>
            <dt className="text-fg/55">Priority</dt>
            <dd>{state.record.priority}</dd>
          </dl>
          {state.mx.length > 0 && (
            <p className="text-fg/60">
              {tr("MX actuels :")} <span dir="ltr">{state.mx.map((m) => `${m.priority} ${m.value}`).join(", ")}</span>. {tr("Les boîtes qui utilisent encore ce service ne recevront plus de nouveaux messages.")}
            </p>
          )}
        </div>
      )}
      {state?.connected && state.pointed && !state.record?.verified && <p className="mt-3 text-sm text-fg/60">{tr("L'enregistrement MX est visible. Resend le vérifie : cliquez sur « Vérifier » dans quelques minutes.")}</p>}
    </section>
  );
}

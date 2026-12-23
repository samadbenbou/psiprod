/** Links to the form a client fills in (/doc/<token>): create and send one, follow the open ones, check what clients sent. */
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { intlPhone } from "../../lib/phone";
import { formatDate, Button, Field, IconButton, Input, Modal, Select, useFeedback } from "../ui";
import { tr, trn, uiLang } from "../i18n";
import { Alert } from "./components";
import type { ClientInfo } from "./client-fields";
import { countryCode } from "./company-ids";
import type { DocLang } from "./doc-i18n";
import { waNumber } from "./ShareModal";
import type { Party } from "./types";

export type ClientFormLink = { id: number; url: string; client_id: number | null; client_name: string | null; label: string; lang: DocLang; status: "open" | "submitted"; data: ClientInfo | null; created_at: string; expires_at: string; submitted_at: string | null };

const MESSAGE: Record<DocLang, (url: string) => string> = {
  fr: (u) => `Bonjour,\n\nMerci de remplir vous-même les informations de votre société avec ce lien sécurisé, pour éviter toute erreur sur vos devis et factures :\n${u}\n\nPSIPROD`,
  en: (u) => `Hello,\n\nPlease fill in your company details yourself with this secure link, to avoid any mistake on your quotes and invoices:\n${u}\n\nPSIPROD`,
  ar: (u) => `السلام عليكم،\n\nالمرجو ملء معلومات شركتكم بأنفسكم عبر هذا الرابط الآمن، لتفادي أي خطأ في عروض الأسعار والفواتير:\n${u}\n\nPSIPROD`,
};

/** `client`: the link updates this client; without it, the link creates a new one. */
export function ClientFormModal({ open, client, onClose, onChanged }: { open: boolean; client?: Party | null; onClose: () => void; onChanged?: () => void }) {
  const fb = useFeedback();
  const [lang, setLang] = useState<DocLang>(uiLang());
  const [label, setLabel] = useState("");
  const [link, setLink] = useState<ClientFormLink | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setLink(null);
    setLabel("");
  }, [open]);

  const create = async () => {
    setBusy(true);
    try {
      setLink((await api<{ item: ClientFormLink }>("admin/biz/clients/forms", { method: "POST", json: { client_id: client?.id ?? null, label, lang } })).item);
      onChanged?.();
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={client ? tr("Demander au client de vérifier ses informations") : tr("Faire remplir la fiche par le client")}>
      <p className="mb-4 text-sm leading-relaxed text-fg/65">
        {client
          ? tr("Le client ouvre le lien, corrige ses informations et les envoie. Vous les vérifiez avant de les enregistrer.")
          : tr("Le client ouvre le lien et saisit lui-même ses informations. Vous recevez une notification et vous les vérifiez avant de les enregistrer.")}
      </p>
      {link ? (
        <>
          <Input readOnly dir="ltr" value={link.url} onFocus={(e) => e.currentTarget.select()} aria-label={tr("Lien du formulaire")} />
          <SendButtons link={link} phone={intlPhone(client?.phone, countryCode(client?.country))} />
          <p className="mt-4 text-xs text-fg/50">{tr("Le lien sert une seule fois et expire dans 14 jours.")}</p>
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {!client && (
            <Field label={tr("Pour qui ?")} hint={tr("Facultatif, pour vous y retrouver.")}>
              <Input value={label} onChange={(e) => setLabel(e.target.value)} />
            </Field>
          )}
          <Field label={tr("Langue du formulaire")}>
            <Select value={lang} onChange={(e) => setLang(e.target.value as DocLang)}>
              <option value="fr">Français</option>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </Select>
          </Field>
          <div className="flex justify-end sm:col-span-2">
            <Button variant="primary" icon="link" loading={busy} onClick={create}>
              {tr("Créer le lien")}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function SendButtons({ link, phone }: { link: ClientFormLink; phone?: string }) {
  const fb = useFeedback();
  const text = MESSAGE[link.lang](link.url);
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <Button
        icon="copy"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link.url);
            fb.success(tr("Lien copié."));
          } catch (e) {
            fb.error(e);
          }
        }}
      >
        {tr("Copier")}
      </Button>
      <Button icon="whatsapp" onClick={() => window.open(`https://wa.me/${phone ? waNumber(phone) : ""}?text=${encodeURIComponent(text)}`, "_blank", "noopener")}>
        {tr("WhatsApp")}
      </Button>
    </div>
  );
}

/** Above the client list: forms to check, then links still waiting for the client. */
export function ClientFormsPanel({ forms, onReview, onChanged }: { forms: ClientFormLink[]; onReview: (f: ClientFormLink) => void; onChanged: () => void }) {
  const fb = useFeedback();
  const sent = forms.filter((f) => f.status === "submitted");
  const waiting = forms.filter((f) => f.status === "open");
  const remove = async (f: ClientFormLink) => {
    const received = f.status === "submitted";
    if (!(await fb.confirm({ title: received ? tr("Supprimer ces informations ?") : tr("Annuler ce lien ?"), text: received ? tr("Ce que le client a envoyé sera perdu.") : tr("Le client ne pourra plus l’ouvrir."), confirmLabel: tr("Supprimer"), danger: true }))) return;
    try {
      await api(`admin/biz/clients/forms/${f.id}`, { method: "DELETE" });
      onChanged();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <>
      {sent.length > 0 && (
        <Alert tone="blue" icon="clients" title={trn(sent.length, "{n} fiche remplie par un client, à vérifier", "{n} fiches remplies par des clients, à vérifier")}>
          <ul className="mt-2 space-y-2">
            {sent.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">
                  <b>{f.data?.name}</b> · {f.client_id ? tr("mise à jour") : tr("nouveau client")} · {formatDate(f.submitted_at)}
                </span>
                <Button size="sm" variant="primary" onClick={() => onReview(f)}>
                  {tr("Vérifier")}
                </Button>
                <IconButton icon="trash" label={tr("Supprimer")} onClick={() => void remove(f)} />
              </li>
            ))}
          </ul>
        </Alert>
      )}
      {waiting.length > 0 && (
        <details className="mb-4 rounded-xl border border-fg/[0.08] bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">{trn(waiting.length, "{n} formulaire en attente du client", "{n} formulaires en attente des clients")}</summary>
          <ul className="mt-2 divide-y divide-fg/[0.06]">
            {waiting.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  {f.client_name || f.label || tr("Nouveau client")} <span className="text-fg/50">· {tr("expire le {date}", { date: formatDate(f.expires_at, false) })}</span>
                </span>
                <IconButton
                  icon="copy"
                  label={tr("Copier le lien")}
                  onClick={() =>
                    navigator.clipboard.writeText(f.url).then(
                      () => fb.success(tr("Lien copié.")),
                      (e) => fb.error(e),
                    )
                  }
                />
                <IconButton icon="trash" label={tr("Supprimer")} onClick={() => void remove(f)} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

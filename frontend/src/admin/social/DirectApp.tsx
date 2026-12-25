/** The keys of PSIPROD's own app at a network: with them accounts connect straight to it, free and without a limit of accounts. */
import { useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { tr } from "../i18n";
import { Button, Field, IconButton, Input, Modal, useFeedback } from "../ui";

type Setup = { label: string; portal: string; id: string; secret: string; text: string };
export const SETUP: Record<string, Setup> = {
  meta: { label: "Facebook et Instagram", portal: "https://developers.facebook.com/apps/", id: "App ID", secret: "App secret", text: "Dans votre application Meta : App settings > Basic pour les deux clés, Facebook Login for Business > Settings pour l’adresse de retour." },
  youtube: { label: "YouTube", portal: "https://console.cloud.google.com/apis/credentials", id: "Client ID", secret: "Client secret", text: "Dans Google Cloud : activez YouTube Data API v3, puis ajoutez l’adresse de retour à votre client OAuth." },
  linkedin: { label: "LinkedIn", portal: "https://www.linkedin.com/developers/apps", id: "Client ID", secret: "Client secret", text: "Dans votre application LinkedIn, onglet Auth. Elle publie sur le profil ; la page entreprise demande l’accord de LinkedIn." },
  tiktok: { label: "TikTok", portal: "https://developers.tiktok.com/apps", id: "Client key", secret: "Client secret", text: "Dans votre application TikTok, mode Sandbox : ajoutez Login Kit et Content Posting API, l’adresse de retour, puis vos comptes dans Target users. Les publications arrivent en brouillon dans TikTok." },
};

export function DirectApp({ provider, redirect, onClose, onSaved }: { provider: string; redirect: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const fb = useFeedback();
  const [keys, setKeys] = useState({ id: "", secret: "", config: "" });
  const [saving, setSaving] = useState(false);
  const s = SETUP[provider];
  const set = (v: Partial<typeof keys>) => setKeys((k) => ({ ...k, ...v }));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api("admin/social/connect/app", { method: "POST", json: { provider, ...keys } });
      fb.success("C’est prêt : connectez vos réseaux");
      await onSaved();
    } catch (err) {
      fb.error(err);
      setSaving(false);
    }
  };
  return (
    <Modal open center title={tr("Connexion directe : {network}", { network: tr(s.label) })} onClose={onClose}>
      <form onSubmit={(e) => void save(e)} className="space-y-4">
        <p className="text-sm text-fg/70">{tr(s.text)}</p>
        <a href={s.portal} target="_blank" rel="noreferrer" className="inline-block text-sm font-semibold text-brand underline">
          {tr("Ouvrir la page des applications")}
        </a>
        <Field label="Adresse de retour à copier" htmlFor="da-redirect">
          <div className="flex gap-2">
            <Input id="da-redirect" readOnly dir="ltr" value={redirect} onFocus={(e) => e.target.select()} className="min-w-0 flex-1" />
            <IconButton icon="copy" label="Copier" onClick={() => void navigator.clipboard.writeText(redirect).then(() => fb.success("Adresse copiée"), fb.error)} />
          </div>
        </Field>
        <Field label={s.id} htmlFor="da-id">
          <Input id="da-id" dir="ltr" required autoComplete="off" value={keys.id} onChange={(e) => set({ id: e.target.value })} />
        </Field>
        <Field label={s.secret} htmlFor="da-secret" hint="Gardée chiffrée, elle ne s’affiche plus.">
          <Input id="da-secret" type="password" dir="ltr" required autoComplete="off" value={keys.secret} onChange={(e) => set({ secret: e.target.value })} />
        </Field>
        {provider === "meta" && (
          <Field label="Configuration ID" htmlFor="da-config" hint="Facultatif : seulement si Meta demande une configuration de connexion.">
            <Input id="da-config" dir="ltr" inputMode="numeric" autoComplete="off" value={keys.config} onChange={(e) => set({ config: e.target.value })} />
          </Field>
        )}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" loading={saving} disabled={!keys.id.trim() || !keys.secret.trim()}>
            {tr("Enregistrer")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

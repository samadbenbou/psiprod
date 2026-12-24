import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { sanitizeHtml } from "../../webmail/sanitize";
import { tr, uiLang } from "../i18n";
import { Badge, Button, Loading, Modal, Select, Toggle, useFeedback, useLoad } from "../ui";
import { signaturePieces, type SignaturePieces } from "./signature-art";

type Person = { id: number; name: string; title: string; phone: string; photo: string };
type Box = { id: number; email: string; owner: number | null; installed: number | null };

/** Replaced in the preview by the pictures drawn in the browser, which are only uploaded when the signature is installed. */
const PREVIEW = "https://psiprod.com/preview/";
const KEYS = ["photo", "name", "phone", "email", "address"] as const;

/** Signatures made from the profiles, put in the mailboxes of the team. */
export function TeamSignatures({ onClose }: { onClose: () => void }) {
  const fb = useFeedback();
  const { data, loading, reload } = useLoad<{ people: Person[]; mailboxes: Box[]; address: string }>(`admin/mail-accounts/signatures?lang=${uiLang()}`);
  const [owners, setOwners] = useState<Record<number, number | null>>({});
  const [shown, setShown] = useState<number | null>(null);
  const [withPhoto, setWithPhoto] = useState(true);
  const [html, setHtml] = useState("");
  const [busy, setBusy] = useState(false);

  const boxes = data?.mailboxes ?? [];
  const ownerOf = (b: Box) => (b.id in owners ? owners[b.id] : b.owner);
  const personOf = (b: Box) => data?.people.find((p) => p.id === ownerOf(b));
  const chosen = boxes.filter((b) => ownerOf(b) !== null);
  const current = chosen.find((b) => b.id === shown) ?? chosen[0];
  const currentOwner = current ? ownerOf(current) : null;
  const person = current && personOf(current);
  const missing = person ? [!person.phone && tr("téléphone"), !person.title && tr("fonction")].filter(Boolean) : [];

  const draw = (b: Box, p: Person) => signaturePieces({ ...p, photo: withPhoto ? p.photo : "", email: b.email, address: data?.address ?? "" });
  const make = (b: Box, pieces: SignaturePieces, preview: boolean) =>
    api<{ html: string }>("admin/mail-accounts/signatures", { method: "POST", json: { account_id: b.id, user_id: ownerOf(b), pieces, preview, lang: uiLang() } });

  useEffect(() => {
    if (!current || !person) return setHtml("");
    let live = true;
    void (async () => {
      try {
        const drawn = await draw(current, person);
        const r = await make(current, Object.fromEntries(KEYS.map((k) => [k, PREVIEW + k])) as SignaturePieces, true);
        if (live) setHtml(sanitizeHtml(KEYS.reduce((h, k) => h.replace(PREVIEW + k, drawn[k]), r.html)));
      } catch (e) {
        if (live) fb.error(e);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, currentOwner, withPhoto]);

  const install = async () => {
    setBusy(true);
    try {
      for (const b of chosen) {
        const p = personOf(b);
        if (!p) continue;
        const drawn = await draw(b, p);
        const urls = await Promise.all(
          KEYS.map(async (k) => {
            const body = await (await fetch(drawn[k])).blob();
            const r = await api<{ url: string }>("admin/mail-accounts/signatures/piece", { method: "POST", body, headers: { "Content-Type": "image/jpeg", "X-File-Name": `signature-${b.id}-${k}.jpg` } });
            return [k, r.url];
          }),
        );
        await make(b, Object.fromEntries(urls) as SignaturePieces, false);
      }
      fb.success(tr("{n} signature(s) installée(s)", { n: chosen.length }));
      onClose();
    } catch (e) {
      fb.error(e);
      void reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={tr("Signatures e-mail de l'équipe")}
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>{tr("Annuler")}</Button>
          <Button variant="primary" loading={busy} disabled={!chosen.length} onClick={() => void install()}>
            {tr("Installer ({n})", { n: chosen.length })}
          </Button>
        </>
      }
    >
      {loading && !data ? (
        <Loading />
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-fg/60">
            {tr("Chaque signature est faite avec le profil de la personne (Mon compte) et les réseaux sociaux du site. Elle s'ajoute aux nouveaux messages ; les signatures personnelles sont gardées.")}
          </p>
          <Toggle checked={withPhoto} onChange={setWithPhoto} label={tr("Montrer la photo de la personne")} hint={tr("Sans photo, le logo PSIPROD est affiché.")} />
          <ul className="space-y-1">
            {boxes.map((b) => (
              <li key={b.id} className={cn("flex flex-col gap-2 rounded-2xl p-2 sm:flex-row sm:items-center", b.id === current?.id && "bg-brand/10 dark:bg-brand/20")}>
                <button type="button" aria-label={tr("Voir la signature de {email}", { email: b.email })} onClick={() => setShown(b.id)} className="flex min-w-0 flex-1 items-center gap-2 px-1 text-start text-sm font-medium">
                  <bdi className="truncate">{b.email}</bdi>
                  {b.installed !== null && <Badge tone="green">{tr("Installée")}</Badge>}
                </button>
                <div className="sm:w-56">
                  <Select
                    aria-label={tr("Signature de {email}", { email: b.email })}
                    className="w-full"
                    value={ownerOf(b) ?? ""}
                    onChange={(e) => {
                      setOwners({ ...owners, [b.id]: e.target.value === "" ? null : Number(e.target.value) });
                      setShown(b.id);
                    }}
                  >
                    <option value="">{tr("Ne pas changer")}</option>
                    {data?.people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.id ? p.name : tr("PSIPROD (sans nom)")}
                      </option>
                    ))}
                  </Select>
                </div>
              </li>
            ))}
          </ul>
          {current && html && (
            <div className="overflow-x-auto rounded-2xl border border-fg/[0.08] p-4 max-sm:p-2">
              <p className="mb-3 truncate text-xs text-fg/50">
                <bdi>{current.email}</bdi>
              </p>
              <div inert dir="ltr" dangerouslySetInnerHTML={{ __html: html }} />
              {missing.length > 0 && <p className="mt-3 text-xs text-brand">{tr("Il manque dans le profil : {list}", { list: missing.join(", ") })}</p>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

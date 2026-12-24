/**
 * "Carte de visite" in Mon compte: the signed-in user shows the QR code, the client scans it and the phone offers to
 * save the contact. Everything on it comes from the profile. The code holds the contact itself (it works without
 * internet); the link that "Partager" sends opens the same card online, with the photo.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { tr } from "./i18n";
import { qrSvgPath } from "./qr";
import { siteOrigin, vcardText } from "./qr/types";
import { Avatar } from "./security-ui";
import { Button, Card, useFeedback } from "./ui";

export type CardContent = Record<"first_name" | "last_name" | "org" | "title" | "mobile" | "email" | "website" | "address" | "zip" | "city" | "country" | "photo", string>;

export function MyCard({ card }: { card: CardContent }) {
  const fb = useFeedback();
  const [code, setCode] = useState<string | null>(null);
  // The main details only, at level L: fewer, larger squares, which a camera reads easily. The address is on the online card.
  const qr = useMemo(() => qrSvgPath(vcardText({ ...card, address: "", zip: "", city: "", country: "" }, siteOrigin()), 4, { ecc: "L" }), [card]);
  // Opening the card saves it in the QR codes page and gives its link.
  useEffect(() => {
    api<{ code: string | null }>("admin/account/card", { method: "POST", json: {} }).then(
      (r) => setCode(r.code),
      () => {}, // the QR code works without it
    );
  }, [card]);
  const name = [card.first_name, card.last_name].filter(Boolean).join(" ");

  const share = async () => {
    const link = `${siteOrigin()}/q/${code}`;
    const { Share } = await import("@capacitor/share");
    if ((await Share.canShare()).value) {
      await Share.share({ title: name, url: link }).catch(() => {}); // closing the share sheet is reported as an error
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      fb.success("Lien copié");
    } catch {
      window.prompt(tr("Copier le lien"), link);
    }
  };

  return (
    <Card>
      <div className="flex flex-col items-center text-center">
        <Avatar name={name} src={card.photo} size={84} />
        <h2 className="mt-3 text-xl font-bold">
          <bdi>{name}</bdi>
        </h2>
        <p className="mt-0.5 text-sm text-fg/55">
          <bdi>{[card.title, card.org].filter(Boolean).join(" · ")}</bdi>
        </p>
        <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="mt-5 w-full max-w-[340px] rounded-2xl bg-white ring-1 ring-fg/10" role="img" aria-label={tr("QR code du contact de {name}", { name })} shapeRendering="crispEdges">
          <path d={qr.d} fill="#000" />
        </svg>
        <p className="mt-4 max-w-sm text-sm text-fg/60">{tr("Le client vise ce code avec l'appareil photo de son téléphone, puis enregistre le contact.")}</p>
        <ul className="mt-4 space-y-1 text-sm text-fg/70">
          {[card.mobile, card.email].filter(Boolean).map((v) => (
            <li key={v}>
              <bdi dir="ltr">{v}</bdi>
            </li>
          ))}
        </ul>
        {!card.mobile && (
          <Link to="/admin/account?s=profile" className="mt-2 text-sm font-semibold text-brand hover:underline">
            {tr("Ajoutez votre téléphone dans Profil")}
          </Link>
        )}
        <Button className="mt-5" variant="primary" icon="share" disabled={!code} onClick={() => void share()}>
          {tr("Partager ma carte")}
        </Button>
      </div>
    </Card>
  );
}

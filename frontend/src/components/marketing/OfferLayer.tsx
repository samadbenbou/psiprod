import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { api } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { OfferPopup } from "./OfferPopup";
import { ReferralModal } from "./ReferralModal";
import { fill, readInvite, saveInvite } from "./offers";

/** Everything promotional on the public website. Mounted once, in the site layout. */
export default function OfferLayer() {
  const { settings } = useSiteData();
  const promo = settings.promo;
  if (!promo) return null;
  return (
    <>
      {promo.referral && <InviteNotice />}
      {promo.referral && <ReferralModal friend={promo.referral.friend_percent} reward={promo.referral.reward_percent} />}
      {promo.popup && <OfferPopup popup={promo.popup} />}
    </>
  );
}

/** A visit through a friend's link (?invite=CODE): remember it for the booking and say so. */
function InviteNotice() {
  const { t, path } = useI18n();
  const { search } = useLocation();
  const code = new URLSearchParams(search).get("invite") || "";
  const [text, setText] = useState("");

  useEffect(() => {
    if (!code || readInvite()?.code === code.toUpperCase()) return;
    api<{ name: string; friend_percent: number }>(`referral/${encodeURIComponent(code)}`)
      .then((r) => {
        saveInvite({ code: code.toUpperCase(), name: r.name, percent: r.friend_percent });
        setText(fill(t("referral.notice"), { name: r.name || t("referral.a_friend"), friend: `${r.friend_percent}%` }));
      })
      .catch(() => {
        /* unknown or closed link: a normal visit */
      });
  }, [code, t]);

  return (
    <AnimatePresence>
      {text && (
        <motion.div role="status" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="fixed inset-x-4 top-24 z-[78] mx-auto flex max-w-xl flex-wrap items-center gap-x-5 gap-y-3 rounded-[20px] bg-white px-5 py-4 text-ink shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
          <p className="min-w-[200px] flex-1 font-medium">{text}</p>
          <Link to={path("/order")} onClick={() => setText("")} className="rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink">
            {t("order.title")}
          </Link>
          <button type="button" onClick={() => setText("")} className="py-2.5 text-sm text-ink/60 hover:text-ink">
            {t("nav.close")}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

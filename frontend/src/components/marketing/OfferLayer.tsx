import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { ApiError, api } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { Countdown, TimeLeft, useTimeLeft } from "./Countdown";
import { OfferPopup } from "./OfferPopup";
import { ReferralModal } from "./ReferralModal";
import { INVITE_EVENT, fill, forgetInvite, readInvite, saveInvite } from "./offers";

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

/**
 * A visit through a friend's link (?invite=CODE): remember it for the booking, say so with the time left, and keep a small
 * reminder on every page until the visitor books or the link expires.
 */
function InviteNotice() {
  const { t, path } = useI18n();
  const { search, pathname } = useLocation();
  const param = (new URLSearchParams(search).get("invite") || "").toUpperCase();
  const [invite, setInvite] = useState(readInvite);
  const [open, setOpen] = useState(false);
  /** First name on a link that is over ("" = unknown), null = no such link. */
  const [expired, setExpired] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setInvite(readInvite());
    window.addEventListener(INVITE_EVENT, update);
    return () => window.removeEventListener(INVITE_EVENT, update);
  }, []);

  // The server knows the real deadline: ask it for a new link, and for invitations saved before links expired.
  const saved = readInvite();
  const code = param || (saved && !saved.until ? saved.code : "");
  useEffect(() => {
    if (!code) return;
    const known = readInvite();
    if (known?.code === code && known.until) return;
    api<{ name: string; friend_percent: number; left: number; days: number }>(`referral/${encodeURIComponent(code)}`)
      .then((r) => {
        saveInvite({ code, name: r.name, percent: r.friend_percent, until: Date.now() + r.left * 1000, days: r.days });
        setExpired(null);
        setOpen(true);
      })
      .catch((e) => {
        if (!(e instanceof ApiError) || e.status !== 410) return; // unknown or closed link: a normal visit
        if (known?.code === code) forgetInvite();
        if (param) setExpired(String(e.data.name ?? ""));
      });
  }, [code, param]);

  const booking = pathname.replace(/\/$/, "") === path("/order");
  const live = invite?.until ? { ...invite, until: invite.until } : null;
  return (
    <>
      <AnimatePresence>
        {((open && live) || expired !== null) && (
          <motion.div role="status" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="fixed inset-x-4 top-24 z-[78] mx-auto max-w-md rounded-[24px] bg-white p-6 text-ink shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
            <p className="text-lg font-semibold leading-snug">
              {live && expired === null ? fill(t("referral.notice"), { name: live.name || t("referral.a_friend"), friend: `${live.percent}%` }) : fill(t("referral.expired"), { name: expired || t("referral.a_friend") })}
            </p>
            {live && expired === null && <Countdown until={live.until} total={(live.days ?? 0) * 86_400_000} light className="mt-4" />}
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
              {expired === null && (
                <Link to={path("/order")} onClick={() => setOpen(false)} className="rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-ink">
                  {t("order.title")}
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setExpired(null);
                }}
                className="py-2.5 text-sm text-ink/60 hover:text-ink"
              >
                {t("nav.close")}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {live && !open && !booking && <InviteReminder until={live.until} percent={live.percent} to={path("/order")} />}
    </>
  );
}

function InviteReminder({ until, percent, to }: { until: number; percent: number; to: string }) {
  const { t } = useI18n();
  if (!useTimeLeft(until)) return null;
  return (
    <Link to={to} aria-label={`${t("referral.applied")} ${percent}%, ${t("order.title")}`} className="fixed bottom-[calc(env(safe-area-inset-bottom)+20px)] start-5 z-[70] flex h-14 items-center gap-3 rounded-full bg-white pe-5 ps-2 text-ink shadow-[0_14px_34px_rgba(0,0,0,0.4)] transition-transform hover:scale-[1.03]">
      <span className="grid h-10 min-w-10 place-items-center rounded-full bg-brand px-2 text-sm font-bold text-white">
        <bdi dir="ltr">-{percent}%</bdi>
      </span>
      <span className="text-sm font-semibold">
        <TimeLeft until={until} />
      </span>
    </Link>
  );
}

import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { cn } from "../lib/utils";
import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, useLocation, useOutlet, useParams } from "react-router";
import { I18nProvider, isLang, preferredLang } from "../lib/i18n";
import { useSite } from "../lib/site";
import { Cursor } from "./Cursor";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { SiteTracking } from "./marketing/Tracking";
import { OptionalPart } from "./PageError";
import { Preloader } from "./Preloader";
import { SmoothScroll, scrollToTop, useLenis } from "./SmoothScroll";

const EASE = [0.76, 0, 0.24, 1] as const;

/** Live chat widget: its own chunk, loaded once the site data is ready. */
const LiveChat = lazy(() => import("./LiveChat"));
/** Offer popup, invitations and the referral window. */
const Offers = lazy(() => import("./marketing/OfferLayer"));

export const IntroContext = { done: false };

export function SiteLayout() {
  const { lang } = useParams();
  const location = useLocation();
  if (!isLang(lang)) {
    const target = `/${preferredLang()}${location.pathname === "/" ? "" : location.pathname}${location.search}`;
    return <Navigate to={target} replace />;
  }
  return (
    <I18nProvider lang={lang}>
      <SmoothScroll>
        <Shell lang={lang} />
      </SmoothScroll>
    </I18nProvider>
  );
}

/**
 * Panel that closes over the page that leaves and opens on the next one. Safari on iPhone colors its
 * status bar after any fixed panel at the top of the screen, even one scaled to nothing, so it is
 * taken out of the page once open, and painted as an image rather than a background color.
 */
function Curtain({ color, className, openDelay, closeDelay }: { color: string; className: string; openDelay: number; closeDelay: number }) {
  const present = useIsPresent();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setOpen(true), (openDelay + 0.75) * 1000);
    return () => window.clearTimeout(timer);
  }, [openDelay]);
  return (
    <motion.div
      aria-hidden="true"
      className={cn("pointer-events-none fixed inset-0", className)}
      style={{ backgroundImage: `linear-gradient(${color}, ${color})`, display: open && present ? "none" : "block" }}
      initial={{ scaleY: 1, originY: 0 }}
      animate={{ scaleY: 0, originY: 0, transition: { duration: 0.7, ease: EASE, delay: openDelay } }}
      exit={{ scaleY: 1, originY: 1, transition: { duration: 0.55, ease: EASE, delay: closeDelay } }}
    />
  );
}

function Shell({ lang }: { lang: string }) {
  const location = useLocation();
  const outlet = useOutlet();
  const lenis = useLenis();
  const { ready } = useSite();
  const [introDone, setIntroDone] = useState(IntroContext.done);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  useEffect(() => {
    if (!introDone) lenis.current?.stop();
    else lenis.current?.start();
  }, [introDone, lenis]);

  return (
    <>
      <Cursor />
      {!IntroContext.done && (
        <Preloader
          ready={ready}
          onDone={() => {
            IntroContext.done = true;
            setIntroDone(true);
            window.dispatchEvent(new Event("psi:intro"));
          }}
        />
      )}
      <Header />
      {ready && <SiteTracking />}
      <AnimatePresence mode="wait" initial={false} onExitComplete={() => scrollToTop(lenis.current)}>
        <motion.div key={location.pathname} className="relative">
          <Curtain color="var(--color-ink)" className="z-[90]" openDelay={0.15} closeDelay={0.08} />
          <Curtain color="var(--color-brand)" className="z-[89]" openDelay={0.3} closeDelay={0} />
          <main id="main">{ready ? outlet : <div className="min-h-screen" />}</main>
          {ready && <Footer />}
        </motion.div>
      </AnimatePresence>
      {ready && (
        <Suspense fallback={null}>
          <OptionalPart>
            <LiveChat />
          </OptionalPart>
          <OptionalPart>
            <Offers />
          </OptionalPart>
        </Suspense>
      )}
      <div className="grain" aria-hidden="true" />
    </>
  );
}

/** True once the preloader has finished (so hero animations can start). */
export function useIntroDone() {
  const [done, setDone] = useState(IntroContext.done);
  useEffect(() => {
    if (done) return;
    const on = () => setDone(true);
    window.addEventListener("psi:intro", on);
    return () => window.removeEventListener("psi:intro", on);
  }, [done]);
  return done;
}

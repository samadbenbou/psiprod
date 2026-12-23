import { AnimatePresence, motion } from "motion/react";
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
          <motion.div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[90] bg-ink"
            initial={{ scaleY: 1, originY: 0 }}
            animate={{ scaleY: 0, originY: 0, transition: { duration: 0.7, ease: EASE, delay: 0.15 } }}
            exit={{ scaleY: 1, originY: 1, transition: { duration: 0.55, ease: EASE, delay: 0.08 } }}
          />
          <motion.div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[89] bg-brand"
            initial={{ scaleY: 1, originY: 0 }}
            animate={{ scaleY: 0, originY: 0, transition: { duration: 0.7, ease: EASE, delay: 0.3 } }}
            exit={{ scaleY: 1, originY: 1, transition: { duration: 0.55, ease: EASE } }}
          />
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

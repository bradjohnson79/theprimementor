import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@clerk/react";
import { motion, useReducedMotion } from "framer-motion";
import {
  HIGHER_SELF_INTENSIVE_AUTOCHECKOUT_PATH,
  HIGHER_SELF_INTENSIVE_CHECKOUT_PATH,
  HIGHER_SELF_INTENSIVE_EVENT_ID,
  HIGHER_SELF_INTENSIVE_HOME_HIGHLIGHTS,
  HIGHER_SELF_INTENSIVE_THANK_YOU_PATH,
  HIGHER_SELF_INTENSIVE_TITLE,
  getHigherSelfIntensivePublicCatalog,
} from "@wisdom/utils";
import AdronisWebinarCheckoutButton from "./AdronisWebinarCheckoutButton";
import { trackEventOnce } from "../../lib/analytics";
import { PURCHASE_REASSURANCE } from "../../lib/purchaseReassurance";
import { fetchPublicWebinar, fetchWebinarMe, type WebinarPublicCatalog } from "../../lib/webinarApi";

const CTA_CLASS = "inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#D7B454] to-[#F2D88A] px-6 py-3 text-sm font-semibold text-[#07111C] shadow-[0_18px_45px_rgba(215,180,84,0.18)] transition hover:-translate-y-0.5 hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:w-auto";

export default function HigherSelfIntensiveHomeSection() {
  const { isSignedIn, getToken } = useAuth();
  const reduceMotion = useReducedMotion();
  const [catalog, setCatalog] = useState<WebinarPublicCatalog>(getHigherSelfIntensivePublicCatalog);
  const [owned, setOwned] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchPublicWebinar(HIGHER_SELF_INTENSIVE_EVENT_ID).then((next) => {
      if (!cancelled) setCatalog((current) => ({ ...current, ...next }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isSignedIn) {
      setOwned(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const token = await getToken();
        const state = await fetchWebinarMe(HIGHER_SELF_INTENSIVE_EVENT_ID, token);
        if (!cancelled) {
          setOwned(state.joinEligible);
          setCatalog((current) => ({ ...current, ...state }));
        }
      } catch {
        if (!cancelled) setOwned(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getToken, isSignedIn]);

  useEffect(() => {
    if (catalog.registrationOpen || owned) {
      trackEventOnce("analytics:higher-self-intensive:home-impression", "cta_click", {
        source: "home_higher_self_intensive",
        label: "webinar_card_viewed",
        eventId: HIGHER_SELF_INTENSIVE_EVENT_ID,
      });
    }
  }, [catalog.registrationOpen, owned]);

  if (!catalog.registrationOpen && !owned) return null;

  return (
    <section
      id="higher-self-intensive"
      aria-labelledby="higher-self-intensive-heading"
      className="relative overflow-hidden px-4 py-8 sm:px-6 sm:py-10"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(215,180,84,0.16),transparent_36%),radial-gradient(circle_at_82%_18%,rgba(56,189,248,0.16),transparent_40%),radial-gradient(circle_at_50%_100%,rgba(99,102,241,0.14),transparent_42%)]" />
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.45 }}
        className="relative mx-auto grid max-w-6xl overflow-hidden rounded-[2rem] border border-cyan-200/15 bg-[#07111f]/88 shadow-[0_0_0_1px_rgba(215,180,84,0.16),0_28px_90px_rgba(0,0,0,0.38)] backdrop-blur-xl lg:grid-cols-[minmax(16rem,28rem)_minmax(0,1fr)]"
      >
        <div className="relative bg-slate-950">
          <img
            src={catalog.portraitPosterPath ?? catalog.posterPath}
            alt={catalog.posterAlt}
            width={576}
            height={1024}
            className="mx-auto h-auto w-full max-w-[26rem] object-contain"
            loading="eager"
            decoding="async"
          />
        </div>
        <div className="flex flex-col justify-center space-y-5 p-6 sm:p-8 lg:p-10">
          <div className="space-y-3">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.34em] text-amber-100/80">Upcoming live webinar</p>
            <h2 id="higher-self-intensive-heading" className="max-w-3xl text-3xl font-semibold tracking-[-0.04em] text-white sm:text-4xl">
              {catalog.title}
            </h2>
            <p className="text-sm text-amber-100/80">{catalog.displayDate}</p>
            <p className="text-sm text-white/70">{catalog.displayTime} · Live on Zoom</p>
            <p className="text-lg font-semibold text-[#F0D78A]">{catalog.displayPrice}</p>
            <p className="max-w-2xl text-sm leading-7 text-white/72 sm:text-base">{catalog.homeSummary}</p>
          </div>
          <ul className="space-y-2 text-sm leading-6 text-white/70">
            {(catalog.homeHighlights?.length ? catalog.homeHighlights : HIGHER_SELF_INTENSIVE_HOME_HIGHLIGHTS).map((item) => (
              <li key={item} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-200/80" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              {owned ? (
                <AdronisWebinarCheckoutButton
                  source="home_higher_self_intensive"
                  eventId={HIGHER_SELF_INTENSIVE_EVENT_ID}
                  title={HIGHER_SELF_INTENSIVE_TITLE}
                  autocheckoutPath={HIGHER_SELF_INTENSIVE_AUTOCHECKOUT_PATH}
                  thankYouPath={HIGHER_SELF_INTENSIVE_THANK_YOU_PATH}
                  owned={owned}
                  registrationOpen={catalog.registrationOpen}
                  onError={setError}
                  className={CTA_CLASS}
                >
                  Access Webinar Registration
                </AdronisWebinarCheckoutButton>
              ) : (
                <AdronisWebinarCheckoutButton
                  source="home_higher_self_intensive"
                  eventId={HIGHER_SELF_INTENSIVE_EVENT_ID}
                  title={HIGHER_SELF_INTENSIVE_TITLE}
                  autocheckoutPath={HIGHER_SELF_INTENSIVE_AUTOCHECKOUT_PATH}
                  thankYouPath={HIGHER_SELF_INTENSIVE_THANK_YOU_PATH}
                  owned={owned}
                  registrationOpen={catalog.registrationOpen}
                  onError={setError}
                  className={CTA_CLASS}
                >
                  {`Register — ${catalog.displayPrice}`}
                </AdronisWebinarCheckoutButton>
              )}
              <Link
                to={HIGHER_SELF_INTENSIVE_CHECKOUT_PATH}
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/15 px-6 py-3 text-sm font-semibold text-white transition hover:border-amber-200/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
              >
                Event details
              </Link>
            </div>
            {!owned ? <p className="text-sm text-white/55">{PURCHASE_REASSURANCE}</p> : null}
            {error ? <p className="text-sm text-amber-100">{error}</p> : null}
          </div>
        </div>
      </motion.div>
    </section>
  );
}

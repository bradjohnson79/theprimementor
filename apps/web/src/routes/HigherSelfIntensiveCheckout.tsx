import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@clerk/react";
import {
  HIGHER_SELF_INTENSIVE_EVENT_ID,
  HIGHER_SELF_INTENSIVE_FEATURE_BULLETS,
  HIGHER_SELF_INTENSIVE_POSTER_PATH,
  HIGHER_SELF_INTENSIVE_THANK_YOU_PATH,
  HIGHER_SELF_INTENSIVE_TITLE,
  getHigherSelfIntensivePublicCatalog,
} from "@wisdom/utils";
import HigherSelfIntensiveRegisterButton, { HIGHER_SELF_GUEST_NOTE } from "../components/webinars/HigherSelfIntensiveRegisterButton";
import { usePageMeta } from "../hooks/usePageMeta";
import { fetchPublicWebinar, fetchWebinarMe, type WebinarPublicCatalog } from "../lib/webinarApi";
import { pageCanonical } from "../lib/siteMeta";

const CTA_CLASS_NAME = "inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#D7B454] to-[#F2D88A] px-6 py-3 text-sm font-semibold text-[#07111C] shadow-[0_10px_32px_rgba(215,180,84,0.22)] transition hover:-translate-y-px hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/80 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto";

export default function HigherSelfIntensiveCheckout() {
  const { isSignedIn, getToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [catalog, setCatalog] = useState<WebinarPublicCatalog>(getHigherSelfIntensivePublicCatalog);
  const [owned, setOwned] = useState(false);
  const shouldAutocheckout = searchParams.get("autocheckout") === "1";

  usePageMeta({
    title: `${HIGHER_SELF_INTENSIVE_TITLE} | Live Webinar | The Prime Mentor`,
    description: catalog.homeSummary ?? catalog.description,
    canonical: pageCanonical(catalog.checkoutPath),
    ogImage: `https://theprimementor.com${HIGHER_SELF_INTENSIVE_POSTER_PATH}`,
    jsonLd: [{
      "@context": "https://schema.org",
      "@type": "Event",
      name: catalog.title,
      description: catalog.description,
      startDate: catalog.startsAt,
      eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
      eventStatus: "https://schema.org/EventScheduled",
      location: {
        "@type": "VirtualLocation",
        url: pageCanonical(catalog.checkoutPath),
      },
      image: [`https://theprimementor.com${HIGHER_SELF_INTENSIVE_POSTER_PATH}`],
      organizer: {
        "@type": "Organization",
        name: "The Prime Mentor",
        url: "https://theprimementor.com",
      },
      offers: {
        "@type": "Offer",
        price: (catalog.priceCents / 100).toFixed(2),
        priceCurrency: catalog.currency,
        url: pageCanonical(catalog.checkoutPath),
        availability: catalog.registrationOpen
          ? "https://schema.org/InStock"
          : "https://schema.org/SoldOut",
      },
    }],
  });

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
    if (!isSignedIn) return;
    let cancelled = false;
    void (async () => {
      try {
        const token = await getToken();
        const state = await fetchWebinarMe(HIGHER_SELF_INTENSIVE_EVENT_ID, token);
        if (cancelled) return;
        setCatalog((current) => ({ ...current, ...state }));
        if (state.joinEligible) {
          setOwned(true);
          if (shouldAutocheckout) {
            navigate(HIGHER_SELF_INTENSIVE_THANK_YOU_PATH, { replace: true });
          }
        }
      } catch {
        if (!cancelled) setOwned(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getToken, isSignedIn, navigate, shouldAutocheckout]);

  return (
    <div className="relative isolate min-h-full overflow-hidden text-[#F8FAFC]">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_10%,rgba(24,80,120,0.34),transparent_34%),radial-gradient(circle_at_85%_18%,rgba(43,125,142,0.22),transparent_32%),radial-gradient(circle_at_50%_70%,rgba(80,40,130,0.18),transparent_42%)]"
        aria-hidden="true"
      />
      <section className="relative px-4 pb-20 pt-12 sm:px-6 sm:pt-16 lg:px-8">
        <div className="relative mx-auto w-full max-w-[76rem] space-y-10">
          <div className="space-y-5">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.34em] text-[#E5C267]">Live Webinar</p>
            <h1 className="hero-headline max-w-4xl text-4xl font-semibold tracking-[-0.04em] text-[#F8FAFC] sm:text-5xl lg:text-6xl">
              {catalog.title}
            </h1>
            <p className="text-sm font-medium uppercase tracking-[0.18em] text-[#67E8F9]">{catalog.presenter}</p>
            <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
              <p className="text-2xl font-semibold text-[#F0D78A]">{catalog.displayPrice}</p>
              <p className="pb-0.5 text-base text-[#94A3B8]">{catalog.displayDate}</p>
            </div>
            <p className="text-base text-[#CBD5E1]">{catalog.displayTime} · Live on Zoom</p>
            <div className="space-y-3 pt-2">
              {owned ? (
                <Link to={HIGHER_SELF_INTENSIVE_THANK_YOU_PATH} className={CTA_CLASS_NAME}>
                  Access Webinar Registration
                </Link>
              ) : catalog.registrationOpen ? (
                <HigherSelfIntensiveRegisterButton
                  className={CTA_CLASS_NAME}
                  label={`Register — ${catalog.displayPrice}`}
                  priceLabel={catalog.displayPrice}
                  defaultOpen={shouldAutocheckout}
                />
              ) : (
                <p className="text-sm text-[#F0D78A]">Registration is closed.</p>
              )}
              {!owned && catalog.registrationOpen ? <p className="text-sm text-[#94A3B8]">{HIGHER_SELF_GUEST_NOTE}</p> : null}
            </div>
          </div>

          <figure className="overflow-hidden rounded-3xl border border-white/[0.09] bg-[#050a12] shadow-[0_30px_90px_rgba(0,0,0,0.48),0_0_55px_rgba(215,180,84,0.08)]">
            <img
              src={catalog.portraitPosterPath ?? catalog.posterPath}
              alt={catalog.posterAlt}
              width={576}
              height={1024}
              className="mx-auto h-auto w-full max-w-[28rem] object-contain sm:max-w-[32rem]"
              loading="eager"
              decoding="async"
            />
          </figure>

          <div className="glass-card space-y-5 p-6 sm:p-8">
            {(catalog.descriptionParagraphs?.length
              ? catalog.descriptionParagraphs
              : [catalog.description]
            ).map((paragraph) => (
              <p key={paragraph} className="text-base leading-8 text-[#CBD5E1] sm:text-lg">{paragraph}</p>
            ))}
            <ul className="space-y-2 text-sm leading-7 text-[#CBD5E1] sm:text-base">
              {(catalog.featureBullets?.length ? catalog.featureBullets : HIGHER_SELF_INTENSIVE_FEATURE_BULLETS).map((bullet) => (
                <li key={bullet} className="flex gap-3">
                  <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E5C267]" aria-hidden />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}

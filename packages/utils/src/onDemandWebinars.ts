import {
  HIGHER_SELF_INTENSIVE_EVENT_ID,
  HIGHER_SELF_INTENSIVE_FEATURE_BULLETS,
  HIGHER_SELF_INTENSIVE_POSTER_PATH,
  HIGHER_SELF_INTENSIVE_PRESENTER,
  HIGHER_SELF_INTENSIVE_TITLE,
  PRIME_ALCHEMY_WEBINAR_EVENT_ID,
  PRIME_ALCHEMY_WEBINAR_FEATURE_BULLETS,
  PRIME_ALCHEMY_WEBINAR_LANDSCAPE_POSTER_PATH,
  PRIME_ALCHEMY_WEBINAR_PRESENTER,
  PRIME_ALCHEMY_WEBINAR_TITLE,
  STAR_FAMILY_WEBINAR_EVENT_ID,
  STAR_FAMILY_WEBINAR_LANDSCAPE_POSTER_PATH,
  STAR_FAMILY_WEBINAR_PRESENTER,
  STAR_FAMILY_WEBINAR_TITLE,
} from "./webinarEvents.js";

export const HIGHER_SELF_ON_DEMAND_WEBINAR_ID = "adronis-higher-self-intensive-on-demand";
export const HIGHER_SELF_ON_DEMAND_WEBINAR_TITLE = HIGHER_SELF_INTENSIVE_TITLE;
export const HIGHER_SELF_ON_DEMAND_PRICE_CENTS = 999;
export const HIGHER_SELF_ON_DEMAND_CURRENCY = "CAD";
export const HIGHER_SELF_ON_DEMAND_LIVE_STRIPE_PRICE_ID = "price_1UniCOAd5V3LaCqjqGSj6bPY";
export const HIGHER_SELF_ON_DEMAND_PLAYBACK_ID = "AP7GzAWvbZ3oREmRjK025bzXo8JP9KHfwN4W6DbJ4MII";
export const HIGHER_SELF_ON_DEMAND_DURATION_SECONDS = 9813;
export const HIGHER_SELF_ON_DEMAND_MUX_ASSET_ID = "bQ7wAbaUOoF7D7oeKyxgGmirwHLUQ694gKoVyiS02OHk";
export const HIGHER_SELF_ON_DEMAND_POSTER_PATH = HIGHER_SELF_INTENSIVE_POSTER_PATH;
export const HIGHER_SELF_ON_DEMAND_LANDSCAPE_POSTER_PATH = HIGHER_SELF_INTENSIVE_POSTER_PATH;
export const HIGHER_SELF_ON_DEMAND_POSTER_ALT =
  "Adronis: The Higher Self Intensive on-demand webinar with Brad Johnson and Adronis. Available now for $9.99.";
export const HIGHER_SELF_ON_DEMAND_CHECKOUT_PATH = "/webinars/adronis-higher-self-intensive/on-demand";
export const HIGHER_SELF_ON_DEMAND_THANK_YOU_PATH = "/webinars/adronis-higher-self-intensive/on-demand/thank-you";
export const HIGHER_SELF_ON_DEMAND_PLAYER_PATH = `/dashboard/webinars/${HIGHER_SELF_ON_DEMAND_WEBINAR_ID}`;
export const HIGHER_SELF_ON_DEMAND_AUTOCHECKOUT_PATH = `${HIGHER_SELF_ON_DEMAND_CHECKOUT_PATH}?autocheckout=1`;
export const HIGHER_SELF_ON_DEMAND_PRESENTER = HIGHER_SELF_INTENSIVE_PRESENTER;
export const HIGHER_SELF_ON_DEMAND_TEST_PRICE_ENV_KEY = "STRIPE_PRICE_HIGHER_SELF_ON_DEMAND";
export const HIGHER_SELF_ON_DEMAND_LIVE_PRICE_ENV_KEY = "STRIPE_LIVE_PRICE_HIGHER_SELF_ON_DEMAND";
export const HIGHER_SELF_ON_DEMAND_INCLUDED_EVENT_ID = HIGHER_SELF_INTENSIVE_EVENT_ID;

export const HIGHER_SELF_ON_DEMAND_DESCRIPTION = [
  "Watch the recorded Adronis: The Higher Self Intensive with Brad Johnson and Adronis.",
  "Adronis teaches how to connect with the Higher Self and how to invite signs, reflections, and synchronicities as confirmation of that contact, including a guided practice for a physical confirmation.",
].join(" ");

export const HIGHER_SELF_ON_DEMAND_PLAYER_SUMMARY = HIGHER_SELF_ON_DEMAND_DESCRIPTION;

export const HIGHER_SELF_ON_DEMAND_FEATURE_BULLETS = [
  ...HIGHER_SELF_INTENSIVE_FEATURE_BULLETS.filter((bullet) => !bullet.startsWith("Live on Zoom") && !bullet.startsWith("Sunday,")),
  "The full recorded Higher Self Intensive with Brad Johnson and Adronis",
] as const;

export const PRIME_ALCHEMY_ON_DEMAND_WEBINAR_ID = "prime-alchemy-teachings-on-demand";
export const PRIME_ALCHEMY_ON_DEMAND_WEBINAR_TITLE = PRIME_ALCHEMY_WEBINAR_TITLE;
export const PRIME_ALCHEMY_ON_DEMAND_PRICE_CENTS = 999;
export const PRIME_ALCHEMY_ON_DEMAND_CURRENCY = "CAD";
export const PRIME_ALCHEMY_ON_DEMAND_LIVE_STRIPE_PRICE_ID = "price_1UYUf3Ad5V3LaCqjiA6f44lT";
export const PRIME_ALCHEMY_ON_DEMAND_PLAYBACK_ID = "Cisc2JUoM02iRKyHcAKUzXptWO1QKY1mqG5r8IFoNNMA";
export const PRIME_ALCHEMY_ON_DEMAND_DURATION_SECONDS = 10029;
export const PRIME_ALCHEMY_ON_DEMAND_MUX_ASSET_ID = "bk8C02Amo33yArTmdPNL9N9HMZrswBSSb59chCB00zxPc";
export const PRIME_ALCHEMY_ON_DEMAND_POSTER_PATH = PRIME_ALCHEMY_WEBINAR_LANDSCAPE_POSTER_PATH;
export const PRIME_ALCHEMY_ON_DEMAND_LANDSCAPE_POSTER_PATH = PRIME_ALCHEMY_WEBINAR_LANDSCAPE_POSTER_PATH;
export const PRIME_ALCHEMY_ON_DEMAND_POSTER_ALT =
  "Mentoring Circle: Prime Alchemy Teachings on-demand webinar with Brad Johnson. Available now for $9.99.";
export const PRIME_ALCHEMY_ON_DEMAND_CHECKOUT_PATH = "/webinars/prime-alchemy-teachings/on-demand";
export const PRIME_ALCHEMY_ON_DEMAND_THANK_YOU_PATH = "/webinars/prime-alchemy-teachings/on-demand/thank-you";
export const PRIME_ALCHEMY_ON_DEMAND_PLAYER_PATH = `/dashboard/webinars/${PRIME_ALCHEMY_ON_DEMAND_WEBINAR_ID}`;
export const PRIME_ALCHEMY_ON_DEMAND_AUTOCHECKOUT_PATH = `${PRIME_ALCHEMY_ON_DEMAND_CHECKOUT_PATH}?autocheckout=1`;
export const PRIME_ALCHEMY_ON_DEMAND_PRESENTER = PRIME_ALCHEMY_WEBINAR_PRESENTER;
export const PRIME_ALCHEMY_ON_DEMAND_TEST_PRICE_ENV_KEY = "STRIPE_PRICE_PRIME_ALCHEMY_ON_DEMAND";
export const PRIME_ALCHEMY_ON_DEMAND_LIVE_PRICE_ENV_KEY = "STRIPE_LIVE_PRICE_PRIME_ALCHEMY_ON_DEMAND";
export const PRIME_ALCHEMY_ON_DEMAND_INCLUDED_EVENT_ID = PRIME_ALCHEMY_WEBINAR_EVENT_ID;

const PRIME_ALCHEMY_ON_DEMAND_CATALOG_HOME_SUMMARY =
  "Watch the recorded Mentoring Circle with Brad Johnson on Prime Alchemy, assumption-based manifestation, and practical methods for transforming your inner state.";

export const PRIME_ALCHEMY_ON_DEMAND_DESCRIPTION = [
  "Watch the full recorded Mentoring Circle: Prime Alchemy Teachings with Brad Johnson.",
  "This on-demand session explores assumption-based manifestation, Prime Alchemy practices, natal-chart readings, and the live Q&A from the November 1 teaching.",
].join(" ");

export const PRIME_ALCHEMY_ON_DEMAND_PLAYER_SUMMARY = PRIME_ALCHEMY_ON_DEMAND_DESCRIPTION;

export const PRIME_ALCHEMY_ON_DEMAND_FEATURE_BULLETS = [
  ...PRIME_ALCHEMY_WEBINAR_FEATURE_BULLETS,
  "The complete recorded Mentoring Circle session with Brad Johnson",
] as const;

export const ADRONIS_ON_DEMAND_WEBINAR_ID = "adronis-disclosure-to-contact-on-demand";
export const ADRONIS_ON_DEMAND_WEBINAR_TITLE = "Adronis: From Disclosure to Contact";
export const ADRONIS_ON_DEMAND_WEBINAR_KIND = "on_demand_recording" as const;
export const ADRONIS_ON_DEMAND_PRICE_CENTS = 799;
export const ADRONIS_ON_DEMAND_CURRENCY = "CAD";
export const ADRONIS_ON_DEMAND_LIVE_STRIPE_PRICE_ID = "price_1UFd7kAd5V3LaCqjFX6qZeRU";
export const ADRONIS_ON_DEMAND_PLAYBACK_ID = "iEwnjRE3o8jKpy7n1Uw2gLYGS5CdTTRLfOxHM00ScWpc";
export const ADRONIS_ON_DEMAND_DURATION_SECONDS = 8331;
export const ADRONIS_ON_DEMAND_POSTER_PATH = "/images/adronis-from-disclosure-to-contact-on-demand.jpg";
export const ADRONIS_ON_DEMAND_LANDSCAPE_POSTER_PATH = "/images/adronis-from-disclosure-to-contact-on-demand-16x9.jpg";
export const ADRONIS_ON_DEMAND_POSTER_ALT =
  "Adronis: From Disclosure to Contact on-demand webinar. Available now on demand for $7.99.";
export const ADRONIS_ON_DEMAND_CHECKOUT_PATH = "/webinars/adronis-disclosure-to-contact/on-demand";
export const ADRONIS_ON_DEMAND_THANK_YOU_PATH = "/webinars/adronis-disclosure-to-contact/on-demand/thank-you";
export const ADRONIS_ON_DEMAND_PLAYER_PATH = `/dashboard/webinars/${ADRONIS_ON_DEMAND_WEBINAR_ID}`;
export const ADRONIS_ON_DEMAND_AUTOCHECKOUT_PATH = `${ADRONIS_ON_DEMAND_CHECKOUT_PATH}?autocheckout=1`;
export const ADRONIS_ON_DEMAND_CANCEL_PATH = "/";
export const ADRONIS_ON_DEMAND_PRESENTER = "Brad Johnson channeling Adronis";
export const ADRONIS_ON_DEMAND_TEST_PRICE_ENV_KEY = "STRIPE_PRICE_ADRONIS_ON_DEMAND";
export const ADRONIS_ON_DEMAND_LIVE_PRICE_ENV_KEY = "STRIPE_LIVE_PRICE_ADRONIS_ON_DEMAND";

export const STAR_FAMILY_ON_DEMAND_WEBINAR_ID = "adronis-star-family-communion-on-demand";
export const STAR_FAMILY_ON_DEMAND_WEBINAR_TITLE = STAR_FAMILY_WEBINAR_TITLE;
export const STAR_FAMILY_ON_DEMAND_PRICE_CENTS = 799;
export const STAR_FAMILY_ON_DEMAND_CURRENCY = "CAD";
export const STAR_FAMILY_ON_DEMAND_LIVE_STRIPE_PRICE_ID = "price_1USO12Ad5V3LaCqjHzoL40n6";
export const STAR_FAMILY_ON_DEMAND_PLAYBACK_ID = "WO9hJuhYfwaTyvLTZ9gd5oKSyoL00GeLc4maVBiCU00hY";
export const STAR_FAMILY_ON_DEMAND_DURATION_SECONDS = 6261;
export const STAR_FAMILY_ON_DEMAND_MUX_ASSET_ID = "00QcQZ400SkagLtoMc6TistYIHwfxCFyOlJrwJIm8TM7I";
export const STAR_FAMILY_ON_DEMAND_POSTER_PATH = STAR_FAMILY_WEBINAR_LANDSCAPE_POSTER_PATH;
export const STAR_FAMILY_ON_DEMAND_LANDSCAPE_POSTER_PATH = STAR_FAMILY_WEBINAR_LANDSCAPE_POSTER_PATH;
export const STAR_FAMILY_ON_DEMAND_POSTER_ALT =
  "Adronis: Star Family Communion on-demand webinar. A guided recording with Brad Johnson and Adronis, available for $7.99.";
export const STAR_FAMILY_ON_DEMAND_CHECKOUT_PATH = "/webinars/adronis-star-family-communion/on-demand";
export const STAR_FAMILY_ON_DEMAND_THANK_YOU_PATH = "/webinars/adronis-star-family-communion/on-demand/thank-you";
export const STAR_FAMILY_ON_DEMAND_PLAYER_PATH = `/dashboard/webinars/${STAR_FAMILY_ON_DEMAND_WEBINAR_ID}`;
export const STAR_FAMILY_ON_DEMAND_AUTOCHECKOUT_PATH = `${STAR_FAMILY_ON_DEMAND_CHECKOUT_PATH}?autocheckout=1`;
export const STAR_FAMILY_ON_DEMAND_PRESENTER = STAR_FAMILY_WEBINAR_PRESENTER;
export const STAR_FAMILY_ON_DEMAND_TEST_PRICE_ENV_KEY = "STRIPE_PRICE_STAR_FAMILY_ON_DEMAND";
export const STAR_FAMILY_ON_DEMAND_LIVE_PRICE_ENV_KEY = "STRIPE_LIVE_PRICE_STAR_FAMILY_ON_DEMAND";
export const STAR_FAMILY_ON_DEMAND_INCLUDED_EVENT_ID = STAR_FAMILY_WEBINAR_EVENT_ID;

export const ADRONIS_ON_DEMAND_DESCRIPTION = [
  "Watch the recorded Adronis webinar with Brad Johnson on humanity’s path from disclosure toward global first contact.",
  "This is the full on-demand recording, including the original question-and-answer session and a simple practice for Higher Self connection.",
].join(" ");

export const ADRONIS_ON_DEMAND_PLAYER_SUMMARY = [
  "Brad Johnson channels Adronis on humanity’s path from the current phase of disclosure toward global first contact — and what may follow in its aftermath.",
  "This recording includes the original question-and-answer session and a simple practice for Higher Self connection.",
].join(" ");

export const ADRONIS_ON_DEMAND_FEATURE_BULLETS = [
  "Deep insights from Adronis on disclosure leading into global contact",
  "How the transition into first contact may occur",
  "What humanity may experience following global first contact",
  "The recorded question-and-answer session with Adronis",
  "A simple and powerful practice for Higher Self connection",
] as const;

export const STAR_FAMILY_ON_DEMAND_HOME_SUMMARY =
  "Brad Johnson and Adronis guide a recorded journey into the theta state. Open and align your chakra centers and psychic channels, then explore inner communication with your star family, spirit guides, angelic beings, and loved ones in Spirit.";

export const STAR_FAMILY_ON_DEMAND_DESCRIPTION = [
  "Brad Johnson and Adronis provide a powerful guided journey into the theta state, where you will open your chakra centers and psychic channels to explore communication with your star family, spirit guides, angelic beings and loved ones in Spirit.",
  "Learn how to establish inner contact, request permission for a physical sighting or contact experience, and deepen your intuitive connection.",
].join(" ");

export const STAR_FAMILY_ON_DEMAND_PLAYER_SUMMARY = STAR_FAMILY_ON_DEMAND_DESCRIPTION;

export const STAR_FAMILY_ON_DEMAND_FEATURE_BULLETS = [
  "A guided theta-state meditation with Adronis",
  "Opening and aligning the chakra centers",
  "Activating and sensitizing the body’s psychic channels",
  "Establishing inner mental contact with a star-family liaison",
  "Exploring connection with spirit guides, angelic beings, and loved ones in Spirit",
  "How to check for permission before requesting a physical contact experience or sighting",
  "The full recorded session with Brad Johnson and Adronis",
] as const;

export type OnDemandWebinarKind = typeof ADRONIS_ON_DEMAND_WEBINAR_KIND;

export interface OnDemandWebinarCatalogEntry {
  webinarId: string;
  title: string;
  presenter: string;
  kind: OnDemandWebinarKind;
  description: string;
  homeSummary: string;
  playerSummary: string;
  featureBullets: string[];
  priceCents: number;
  currency: string;
  liveStripePriceId: string;
  testStripePriceEnvKey: string;
  liveStripePriceEnvKey: string;
  playbackId: string;
  durationSeconds: number;
  posterPath: string;
  landscapePosterPath: string;
  posterAlt: string;
  checkoutPath: string;
  thankYouPath: string;
  playerPath: string;
  autocheckoutPath: string;
  includedWithEventId?: string;
  published: boolean;
}

export interface OnDemandWebinarMediaReadiness {
  assetReady: boolean;
  playbackProtected: boolean;
  muxAssetId?: string | null;
}

export const ON_DEMAND_WEBINARS: readonly OnDemandWebinarCatalogEntry[] = [
  {
    webinarId: HIGHER_SELF_ON_DEMAND_WEBINAR_ID,
    title: HIGHER_SELF_ON_DEMAND_WEBINAR_TITLE,
    presenter: HIGHER_SELF_ON_DEMAND_PRESENTER,
    kind: ADRONIS_ON_DEMAND_WEBINAR_KIND,
    description: HIGHER_SELF_ON_DEMAND_DESCRIPTION,
    homeSummary: HIGHER_SELF_ON_DEMAND_DESCRIPTION,
    playerSummary: HIGHER_SELF_ON_DEMAND_PLAYER_SUMMARY,
    featureBullets: [...HIGHER_SELF_ON_DEMAND_FEATURE_BULLETS],
    priceCents: HIGHER_SELF_ON_DEMAND_PRICE_CENTS,
    currency: HIGHER_SELF_ON_DEMAND_CURRENCY,
    liveStripePriceId: HIGHER_SELF_ON_DEMAND_LIVE_STRIPE_PRICE_ID,
    testStripePriceEnvKey: HIGHER_SELF_ON_DEMAND_TEST_PRICE_ENV_KEY,
    liveStripePriceEnvKey: HIGHER_SELF_ON_DEMAND_LIVE_PRICE_ENV_KEY,
    playbackId: HIGHER_SELF_ON_DEMAND_PLAYBACK_ID,
    durationSeconds: HIGHER_SELF_ON_DEMAND_DURATION_SECONDS,
    posterPath: HIGHER_SELF_ON_DEMAND_POSTER_PATH,
    landscapePosterPath: HIGHER_SELF_ON_DEMAND_LANDSCAPE_POSTER_PATH,
    posterAlt: HIGHER_SELF_ON_DEMAND_POSTER_ALT,
    checkoutPath: HIGHER_SELF_ON_DEMAND_CHECKOUT_PATH,
    thankYouPath: HIGHER_SELF_ON_DEMAND_THANK_YOU_PATH,
    playerPath: HIGHER_SELF_ON_DEMAND_PLAYER_PATH,
    autocheckoutPath: HIGHER_SELF_ON_DEMAND_AUTOCHECKOUT_PATH,
    includedWithEventId: HIGHER_SELF_ON_DEMAND_INCLUDED_EVENT_ID,
    published: true,
  },
  {
    webinarId: PRIME_ALCHEMY_ON_DEMAND_WEBINAR_ID,
    title: PRIME_ALCHEMY_ON_DEMAND_WEBINAR_TITLE,
    presenter: PRIME_ALCHEMY_ON_DEMAND_PRESENTER,
    kind: ADRONIS_ON_DEMAND_WEBINAR_KIND,
    description: PRIME_ALCHEMY_ON_DEMAND_DESCRIPTION,
    homeSummary: PRIME_ALCHEMY_ON_DEMAND_CATALOG_HOME_SUMMARY,
    playerSummary: PRIME_ALCHEMY_ON_DEMAND_PLAYER_SUMMARY,
    featureBullets: [...PRIME_ALCHEMY_ON_DEMAND_FEATURE_BULLETS],
    priceCents: PRIME_ALCHEMY_ON_DEMAND_PRICE_CENTS,
    currency: PRIME_ALCHEMY_ON_DEMAND_CURRENCY,
    liveStripePriceId: PRIME_ALCHEMY_ON_DEMAND_LIVE_STRIPE_PRICE_ID,
    testStripePriceEnvKey: PRIME_ALCHEMY_ON_DEMAND_TEST_PRICE_ENV_KEY,
    liveStripePriceEnvKey: PRIME_ALCHEMY_ON_DEMAND_LIVE_PRICE_ENV_KEY,
    playbackId: PRIME_ALCHEMY_ON_DEMAND_PLAYBACK_ID,
    durationSeconds: PRIME_ALCHEMY_ON_DEMAND_DURATION_SECONDS,
    posterPath: PRIME_ALCHEMY_ON_DEMAND_POSTER_PATH,
    landscapePosterPath: PRIME_ALCHEMY_ON_DEMAND_LANDSCAPE_POSTER_PATH,
    posterAlt: PRIME_ALCHEMY_ON_DEMAND_POSTER_ALT,
    checkoutPath: PRIME_ALCHEMY_ON_DEMAND_CHECKOUT_PATH,
    thankYouPath: PRIME_ALCHEMY_ON_DEMAND_THANK_YOU_PATH,
    playerPath: PRIME_ALCHEMY_ON_DEMAND_PLAYER_PATH,
    autocheckoutPath: PRIME_ALCHEMY_ON_DEMAND_AUTOCHECKOUT_PATH,
    includedWithEventId: PRIME_ALCHEMY_ON_DEMAND_INCLUDED_EVENT_ID,
    published: true,
  },
  {
    webinarId: STAR_FAMILY_ON_DEMAND_WEBINAR_ID,
    title: STAR_FAMILY_ON_DEMAND_WEBINAR_TITLE,
    presenter: STAR_FAMILY_ON_DEMAND_PRESENTER,
    kind: ADRONIS_ON_DEMAND_WEBINAR_KIND,
    description: STAR_FAMILY_ON_DEMAND_DESCRIPTION,
    homeSummary: STAR_FAMILY_ON_DEMAND_HOME_SUMMARY,
    playerSummary: STAR_FAMILY_ON_DEMAND_PLAYER_SUMMARY,
    featureBullets: [...STAR_FAMILY_ON_DEMAND_FEATURE_BULLETS],
    priceCents: STAR_FAMILY_ON_DEMAND_PRICE_CENTS,
    currency: STAR_FAMILY_ON_DEMAND_CURRENCY,
    liveStripePriceId: STAR_FAMILY_ON_DEMAND_LIVE_STRIPE_PRICE_ID,
    testStripePriceEnvKey: STAR_FAMILY_ON_DEMAND_TEST_PRICE_ENV_KEY,
    liveStripePriceEnvKey: STAR_FAMILY_ON_DEMAND_LIVE_PRICE_ENV_KEY,
    playbackId: STAR_FAMILY_ON_DEMAND_PLAYBACK_ID,
    durationSeconds: STAR_FAMILY_ON_DEMAND_DURATION_SECONDS,
    posterPath: STAR_FAMILY_ON_DEMAND_POSTER_PATH,
    landscapePosterPath: STAR_FAMILY_ON_DEMAND_LANDSCAPE_POSTER_PATH,
    posterAlt: STAR_FAMILY_ON_DEMAND_POSTER_ALT,
    checkoutPath: STAR_FAMILY_ON_DEMAND_CHECKOUT_PATH,
    thankYouPath: STAR_FAMILY_ON_DEMAND_THANK_YOU_PATH,
    playerPath: STAR_FAMILY_ON_DEMAND_PLAYER_PATH,
    autocheckoutPath: STAR_FAMILY_ON_DEMAND_AUTOCHECKOUT_PATH,
    includedWithEventId: STAR_FAMILY_ON_DEMAND_INCLUDED_EVENT_ID,
    published: true,
  },
  {
    webinarId: ADRONIS_ON_DEMAND_WEBINAR_ID,
    title: ADRONIS_ON_DEMAND_WEBINAR_TITLE,
    presenter: ADRONIS_ON_DEMAND_PRESENTER,
    kind: ADRONIS_ON_DEMAND_WEBINAR_KIND,
    description: ADRONIS_ON_DEMAND_DESCRIPTION,
    homeSummary: ADRONIS_ON_DEMAND_PLAYER_SUMMARY,
    playerSummary: ADRONIS_ON_DEMAND_PLAYER_SUMMARY,
    featureBullets: [...ADRONIS_ON_DEMAND_FEATURE_BULLETS],
    priceCents: ADRONIS_ON_DEMAND_PRICE_CENTS,
    currency: ADRONIS_ON_DEMAND_CURRENCY,
    liveStripePriceId: ADRONIS_ON_DEMAND_LIVE_STRIPE_PRICE_ID,
    testStripePriceEnvKey: ADRONIS_ON_DEMAND_TEST_PRICE_ENV_KEY,
    liveStripePriceEnvKey: ADRONIS_ON_DEMAND_LIVE_PRICE_ENV_KEY,
    playbackId: ADRONIS_ON_DEMAND_PLAYBACK_ID,
    durationSeconds: ADRONIS_ON_DEMAND_DURATION_SECONDS,
    posterPath: ADRONIS_ON_DEMAND_POSTER_PATH,
    landscapePosterPath: ADRONIS_ON_DEMAND_LANDSCAPE_POSTER_PATH,
    posterAlt: ADRONIS_ON_DEMAND_POSTER_ALT,
    checkoutPath: ADRONIS_ON_DEMAND_CHECKOUT_PATH,
    thankYouPath: ADRONIS_ON_DEMAND_THANK_YOU_PATH,
    playerPath: ADRONIS_ON_DEMAND_PLAYER_PATH,
    autocheckoutPath: ADRONIS_ON_DEMAND_AUTOCHECKOUT_PATH,
    published: true,
  },
];

export function getOnDemandWebinarById(webinarId: string) {
  return ON_DEMAND_WEBINARS.find((entry) => entry.webinarId === webinarId) ?? null;
}

export function listPublishedOnDemandWebinars() {
  return ON_DEMAND_WEBINARS.filter((entry) => entry.published);
}

export function listOnDemandAccessIds(
  webinar: Pick<OnDemandWebinarCatalogEntry, "webinarId" | "includedWithEventId">,
) {
  return webinar.includedWithEventId
    ? [webinar.webinarId, webinar.includedWithEventId]
    : [webinar.webinarId];
}

export function getPublishedOnDemandWebinarForLiveEvent(eventId: string) {
  return listPublishedOnDemandWebinars().find((entry) =>
    entry.webinarId === eventId || entry.includedWithEventId === eventId,
  ) ?? null;
}

export function isOnDemandWebinarSaleable(
  webinar: Pick<OnDemandWebinarCatalogEntry, "published">,
  readiness: Pick<OnDemandWebinarMediaReadiness, "assetReady" | "playbackProtected">,
) {
  return webinar.published === true
    && readiness.assetReady === true
    && readiness.playbackProtected === true;
}

export function formatOnDemandWebinarPrice(
  cents = ADRONIS_ON_DEMAND_PRICE_CENTS,
  currency = ADRONIS_ON_DEMAND_CURRENCY,
) {
  const amount = new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
  return `${amount} ${currency}`;
}

export function formatOnDemandWebinarDuration(durationSeconds: number) {
  const safeSeconds = Math.max(0, Math.floor(durationSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

export function boundOnDemandProgressSeconds(positionSeconds: number, durationSeconds: number) {
  if (!Number.isFinite(positionSeconds) || !Number.isFinite(durationSeconds)) {
    return 0;
  }
  const max = Math.max(0, Math.floor(durationSeconds));
  return Math.min(max, Math.max(0, Math.floor(positionSeconds)));
}

export function getOnDemandWebinarPublicCatalog(
  webinar: OnDemandWebinarCatalogEntry,
  readiness: OnDemandWebinarMediaReadiness,
) {
  return {
    webinarId: webinar.webinarId,
    title: webinar.title,
    presenter: webinar.presenter,
    kind: webinar.kind,
    description: webinar.description,
    homeSummary: webinar.homeSummary,
    playerSummary: webinar.playerSummary,
    featureBullets: [...webinar.featureBullets],
    priceCents: webinar.priceCents,
    currency: webinar.currency,
    displayPrice: formatOnDemandWebinarPrice(webinar.priceCents, webinar.currency),
    durationSeconds: webinar.durationSeconds,
    displayDuration: formatOnDemandWebinarDuration(webinar.durationSeconds),
    posterPath: webinar.posterPath,
    landscapePosterPath: webinar.landscapePosterPath,
    posterAlt: webinar.posterAlt,
    checkoutPath: webinar.checkoutPath,
    thankYouPath: webinar.thankYouPath,
    playerPath: webinar.playerPath,
    autocheckoutPath: webinar.autocheckoutPath,
    published: webinar.published,
    assetReady: readiness.assetReady,
    playbackProtected: readiness.playbackProtected,
    saleable: isOnDemandWebinarSaleable(webinar, readiness),
    muxAssetId: readiness.muxAssetId ?? null,
  };
}

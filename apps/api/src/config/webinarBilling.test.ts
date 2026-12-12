import {
  getPrimeAlchemyWebinarPublicCatalog,
  getStarFamilyWebinarPublicCatalog,
  getHigherSelfIntensivePublicCatalog,
  getStarInitiationWebinarPublicCatalog,
  isHigherSelfIntensiveHomeSectionVisible,
  isStarFamilyWebinarHomeVisible,
} from "@wisdom/utils";
import assert from "node:assert/strict";
import test from "node:test";
import {
  ADRONIS_WEBINAR_LIVE_PRICE_ENV_KEY,
  ADRONIS_WEBINAR_PRICE_ENV_KEY,
  assertWebinarRegistrationOpen,
  resolveWebinarStripePriceId,
} from "./webinarBilling.js";
import {
  ADRONIS_WEBINAR_EVENT,
  ADRONIS_WEBINAR_STRIPE_PRICE_ID,
  PRIME_ALCHEMY_WEBINAR_EVENT,
  STAR_FAMILY_WEBINAR_EVENT,
  STAR_FAMILY_WEBINAR_STRIPE_PRICE_ID,
  HIGHER_SELF_INTENSIVE_EVENT,
  STAR_INITIATION_WEBINAR_EVENT,
  resolveWebinarZoomRegistrationUrl,
} from "./webinarEvents.js";

const ORIGINAL_ENV = { ...process.env };

test.afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

test("webinar checkout uses the server-owned Stripe Price ID", () => {
  process.env.STRIPE_SECRET_KEY = "sk_live_example";
  delete process.env[ADRONIS_WEBINAR_LIVE_PRICE_ENV_KEY];
  delete process.env[ADRONIS_WEBINAR_PRICE_ENV_KEY];

  assert.deepEqual(resolveWebinarStripePriceId(ADRONIS_WEBINAR_EVENT), {
    priceId: ADRONIS_WEBINAR_STRIPE_PRICE_ID,
    envKey: ADRONIS_WEBINAR_LIVE_PRICE_ENV_KEY,
    event: ADRONIS_WEBINAR_EVENT,
    source: "event",
  });
});

test("webinar live price prefers the environment override", () => {
  process.env.STRIPE_SECRET_KEY = "sk_live_example";
  process.env[ADRONIS_WEBINAR_LIVE_PRICE_ENV_KEY] = "price_live_override";

  assert.equal(resolveWebinarStripePriceId(ADRONIS_WEBINAR_EVENT).priceId, "price_live_override");
  assert.equal(resolveWebinarStripePriceId(ADRONIS_WEBINAR_EVENT).source, "env");
});

test("webinar test mode uses the non-live environment key when present", () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_example";
  process.env[ADRONIS_WEBINAR_PRICE_ENV_KEY] = "price_test_configured";

  assert.deepEqual(resolveWebinarStripePriceId(ADRONIS_WEBINAR_EVENT), {
    priceId: "price_test_configured",
    envKey: ADRONIS_WEBINAR_PRICE_ENV_KEY,
    event: ADRONIS_WEBINAR_EVENT,
    source: "env",
  });
});

test("webinar registration is rejected after the owner cutoff", () => {
  assert.throws(
    () => assertWebinarRegistrationOpen(ADRONIS_WEBINAR_EVENT, new Date("2026-09-12T09:00:00-07:00")),
    /Registration for this webinar has closed/i,
  );
});

test("webinar registration remains open before the owner cutoff", () => {
  assert.doesNotThrow(() => {
    assertWebinarRegistrationOpen(ADRONIS_WEBINAR_EVENT, new Date("2026-09-12T08:59:59-07:00"));
  });
});

test("star family test mode never falls back to the live price", () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_example";
  delete process.env.STRIPE_PRICE_ADRONIS_STAR_FAMILY_COMMUNION;
  process.env.STRIPE_LIVE_PRICE_ADRONIS_STAR_FAMILY_COMMUNION = STAR_FAMILY_WEBINAR_STRIPE_PRICE_ID;
  assert.throws(
    () => resolveWebinarStripePriceId(STAR_FAMILY_WEBINAR_EVENT),
    /Live price IDs are never used in test mode/i,
  );
});

test("star family checkout uses its own test price and not the disclosure price", () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_example";
  process.env.STRIPE_PRICE_ADRONIS_STAR_FAMILY_COMMUNION = "price_star_family_test";
  process.env.STRIPE_PRICE_ADRONIS_WEBINAR = "price_disclosure_test";
  const resolved = resolveWebinarStripePriceId(STAR_FAMILY_WEBINAR_EVENT);
  assert.equal(resolved.priceId, "price_star_family_test");
  assert.notEqual(resolved.priceId, ADRONIS_WEBINAR_STRIPE_PRICE_ID);
  assert.notEqual(resolved.priceId, "price_disclosure_test");
  assert.equal(resolved.event.priceCents, 1499);
  assert.equal(resolved.event.currency, "CAD");
});

test("star family live mode uses the supplied live price", () => {
  process.env.STRIPE_SECRET_KEY = "sk_live_example";
  delete process.env.STRIPE_LIVE_PRICE_ADRONIS_STAR_FAMILY_COMMUNION;
  assert.equal(resolveWebinarStripePriceId(STAR_FAMILY_WEBINAR_EVENT).priceId, STAR_FAMILY_WEBINAR_STRIPE_PRICE_ID);
});

test("star family registration closes one hour before the Pacific start", () => {
  assert.doesNotThrow(() => assertWebinarRegistrationOpen(STAR_FAMILY_WEBINAR_EVENT, new Date("2026-10-17T08:59:59-07:00")));
  assert.throws(
    () => assertWebinarRegistrationOpen(STAR_FAMILY_WEBINAR_EVENT, new Date("2026-10-17T09:00:00-07:00")),
    /closed/i,
  );
});

test("star family homepage section leaves at 9:30am Pacific on October 17", () => {
  assert.equal(isStarFamilyWebinarHomeVisible(new Date("2026-10-17T09:29:59-07:00")), true);
  assert.equal(isStarFamilyWebinarHomeVisible(new Date("2026-10-17T09:30:00-07:00")), false);
});

test("star family public catalog omits the zoom registration url", () => {
  const catalog = getStarFamilyWebinarPublicCatalog(new Date("2026-10-03T12:00:00-07:00"));
  const serialized = JSON.stringify(catalog);
  assert.equal(catalog.registrationOpen, true);
  assert.equal(catalog.startsAt, "2026-10-17T10:00:00-07:00");
  assert.doesNotMatch(serialized, /zoom\.us|eTHsHKnRQ16W0yoB5HaR6Q|price_1UMYJi/i);
});

test("star family zoom url stays on the server resolver and can be overridden", () => {
  delete process.env.ZOOM_REGISTRATION_URL_ADRONIS_STAR_FAMILY_COMMUNION;
  assert.match(resolveWebinarZoomRegistrationUrl(STAR_FAMILY_WEBINAR_EVENT), /eTHsHKnRQ16W0yoB5HaR6Q/);
  process.env.ZOOM_REGISTRATION_URL_ADRONIS_STAR_FAMILY_COMMUNION = "https://zoom.example/register/override";
  assert.equal(resolveWebinarZoomRegistrationUrl(STAR_FAMILY_WEBINAR_EVENT), "https://zoom.example/register/override");
  assert.equal(resolveWebinarZoomRegistrationUrl(ADRONIS_WEBINAR_EVENT), ADRONIS_WEBINAR_EVENT.zoomRegistrationUrl);
});

test("prime alchemy live checkout uses its own price and stays open until 9am Pacific", () => {
  process.env.STRIPE_SECRET_KEY = "sk_live_example";
  delete process.env.STRIPE_LIVE_PRICE_PRIME_ALCHEMY_TEACHINGS;
  assert.equal(resolveWebinarStripePriceId(PRIME_ALCHEMY_WEBINAR_EVENT).priceId, "price_1USOJjAd5V3LaCqjMsii8snO");
  assert.equal(PRIME_ALCHEMY_WEBINAR_EVENT.priceCents, 1999);
  assert.equal(PRIME_ALCHEMY_WEBINAR_EVENT.grantsComplimentaryRecording, true);
  assert.doesNotThrow(() => assertWebinarRegistrationOpen(PRIME_ALCHEMY_WEBINAR_EVENT, new Date("2026-11-01T08:59:59-08:00")));
  assert.throws(
    () => assertWebinarRegistrationOpen(PRIME_ALCHEMY_WEBINAR_EVENT, new Date("2026-11-01T09:00:00-08:00")),
    /closed/i,
  );
});

test("prime alchemy public catalog omits the zoom registration url", () => {
  const catalog = getPrimeAlchemyWebinarPublicCatalog(new Date("2026-10-19T12:00:00-07:00"));
  const serialized = JSON.stringify(catalog);
  assert.equal(catalog.registrationOpen, true);
  assert.equal(catalog.startsAt, "2026-11-01T10:00:00-08:00");
  assert.equal(catalog.displayTime, "10:00 AM Pacific / 1:00 PM Eastern");
  assert.equal(catalog.portraitPosterPath, "/images/webinars/prime-alchemy-teachings-9x16.jpg");
  assert.equal(catalog.onDemandDisplayDate, "Available now");
  assert.doesNotMatch(serialized, /zoom\.us|W3SbW8mdQACjSbbU-YrHQg|price_1USOJj/i);
});

test("prime alchemy test mode never falls back to the live price", () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_example";
  delete process.env.STRIPE_PRICE_PRIME_ALCHEMY_TEACHINGS;
  process.env.STRIPE_LIVE_PRICE_PRIME_ALCHEMY_TEACHINGS = "price_1USOJjAd5V3LaCqjMsii8snO";
  assert.throws(
    () => resolveWebinarStripePriceId(PRIME_ALCHEMY_WEBINAR_EVENT),
    /Live price IDs are never used in test mode/i,
  );
});

test("star initiation live checkout uses its own price, capacity, and cutoff", () => {
  process.env.STRIPE_SECRET_KEY = "sk_live_example";
  delete process.env.STRIPE_LIVE_PRICE_ADRONIS_STAR_INITIATION;
  assert.equal(resolveWebinarStripePriceId(STAR_INITIATION_WEBINAR_EVENT).priceId, "price_1UYV9ZAd5V3LaCqjZ1U7Gy1I");
  assert.equal(STAR_INITIATION_WEBINAR_EVENT.priceCents, 1999);
  assert.equal(STAR_INITIATION_WEBINAR_EVENT.maxAttendees, 24);
  assert.equal(STAR_INITIATION_WEBINAR_EVENT.grantsComplimentaryRecording, false);
  assert.match(STAR_INITIATION_WEBINAR_EVENT.zoomRegistrationUrl, /9beILHXDRbad1Zlg3QuE6g/);
  assert.throws(
    () => assertWebinarRegistrationOpen(STAR_INITIATION_WEBINAR_EVENT, new Date("2026-11-21T08:59:59-08:00")),
    /closed/i,
  );
  assert.throws(
    () => assertWebinarRegistrationOpen(STAR_INITIATION_WEBINAR_EVENT, new Date("2026-11-21T09:00:00-08:00")),
    /closed/i,
  );
});

test("star initiation public catalog omits the zoom registration url and stripe price", () => {
  const catalog = getStarInitiationWebinarPublicCatalog(new Date("2026-11-05T12:00:00-08:00"));
  const serialized = JSON.stringify(catalog);
  assert.equal(catalog.registrationOpen, false);
  assert.equal(catalog.soldOut, true);
  assert.equal(catalog.maxAttendees, 24);
  assert.equal(catalog.displayDate, "Saturday, November 21, 2026");
  assert.equal(catalog.displayPrice, "$19.99 CAD");
  assert.equal(catalog.posterPath, "/images/webinars/adronis-star-initiation-9x16.jpg");
  assert.equal(catalog.portraitPosterPath, "/images/webinars/adronis-star-initiation-9x16.jpg");
  assert.equal(catalog.landscapePosterPath, "/images/webinars/adronis-star-initiation-16x9.jpg");
  assert.doesNotMatch(serialized, /zoom\.us|9beILHXDRbad1Zlg3QuE6g|price_1UYV9Z/i);
});

test("higher self intensive live checkout uses its price and stays open before the cutoff", () => {
  process.env.STRIPE_SECRET_KEY = "sk_live_example";
  delete process.env.STRIPE_LIVE_PRICE_ADRONIS_HIGHER_SELF_INTENSIVE;
  delete process.env.ZOOM_REGISTRATION_URL_ADRONIS_HIGHER_SELF_INTENSIVE;
  assert.equal(resolveWebinarStripePriceId(HIGHER_SELF_INTENSIVE_EVENT).priceId, "price_1UhKZqAd5V3LaCqjgYnaHcgh");
  assert.equal(HIGHER_SELF_INTENSIVE_EVENT.priceCents, 1999);
  assert.equal(HIGHER_SELF_INTENSIVE_EVENT.grantsComplimentaryRecording, false);
  assert.equal(
    resolveWebinarZoomRegistrationUrl(HIGHER_SELF_INTENSIVE_EVENT),
    "https://us02web.zoom.us/meeting/register/g0wD3vIrT9ijJodkuE0-HA",
  );
  assert.doesNotThrow(() => assertWebinarRegistrationOpen(HIGHER_SELF_INTENSIVE_EVENT, new Date("2026-12-13T08:59:00-07:00")));
  assert.throws(
    () => assertWebinarRegistrationOpen(HIGHER_SELF_INTENSIVE_EVENT, new Date("2026-12-13T09:00:00-07:00")),
    /closed/i,
  );
  const catalog = getHigherSelfIntensivePublicCatalog(new Date("2026-11-29T12:00:00-07:00"));
  assert.equal(catalog.registrationOpen, true);
  assert.equal(catalog.displayDate, "Sunday, December 13, 2026");
  assert.equal(catalog.displayTime, "10:00 AM Mountain / 9:00 AM Pacific / 12:00 PM Eastern");
  assert.equal(catalog.displayPrice, "$19.99 CAD");
  assert.equal(catalog.posterPath, "/images/webinars/adronis-higher-self-intensive-9x16.jpg");
  assert.doesNotMatch(JSON.stringify(catalog), /zoom\.us|price_1UhKZq|g0wD3vIrT9ijJodkuE0-HA/i);
  assert.equal(isHigherSelfIntensiveHomeSectionVisible(new Date("2026-12-13T09:54:00-07:00")), true);
  assert.equal(isHigherSelfIntensiveHomeSectionVisible(new Date("2026-12-13T09:55:00-07:00")), false);
});

test("star initiation test mode never falls back to the live price", () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_example";
  delete process.env.STRIPE_PRICE_ADRONIS_STAR_INITIATION;
  process.env.STRIPE_LIVE_PRICE_ADRONIS_STAR_INITIATION = "price_1UYV9ZAd5V3LaCqjZ1U7Gy1I";
  assert.throws(
    () => resolveWebinarStripePriceId(STAR_INITIATION_WEBINAR_EVENT),
    /Live price IDs are never used in test mode/i,
  );
});

import {
  REPORT_PRODUCTS,
  isCasualReportProduct,
  isPremiumReportProduct,
  type ReportProductKey,
  type ReportTierId,
} from "@wisdom/utils";

/**
 * Stripe Checkout must use Price IDs from the Dashboard — never hardcode amounts.
 * Map each configured price ID to product slug + interpretation tier for webhooks / fulfillment.
 *
 * With `sk_live_*`, prefers `STRIPE_LIVE_PRICE_DIVIN8_*` then built-in live fallbacks (same pattern as
 * `stripePrices.ts` / `membershipBilling.ts`). Test keys use `STRIPE_PRICE_DIVIN8_*` only.
 */
const REPORT_TIER_STRIPE_CONFIG: Record<
  ReportTierId,
  { standardEnvKey: string; liveEnvKey: string; product: string }
> = {
  intro: {
    standardEnvKey: "STRIPE_PRICE_DIVIN8_INTRO_REPORT",
    liveEnvKey: "STRIPE_LIVE_PRICE_DIVIN8_INTRO_REPORT",
    product: "divin8_introductory_report",
  },
  deep_dive: {
    standardEnvKey: "STRIPE_PRICE_DIVIN8_DEEP_DIVE_REPORT",
    liveEnvKey: "STRIPE_LIVE_PRICE_DIVIN8_DEEP_DIVE_REPORT",
    product: "divin8_deep_dive_report",
  },
  initiate: {
    standardEnvKey: "STRIPE_PRICE_DIVIN8_INITIATE_REPORT",
    liveEnvKey: "STRIPE_LIVE_PRICE_DIVIN8_INITIATE_REPORT",
    product: "divin8_initiate_report",
  },
};

/** Live-mode Price IDs (Products: Divin8 Introductory / Deep Dive / Initiate Report in Stripe). */
const LIVE_DIVIN8_REPORT_PRICE_FALLBACKS: Record<ReportTierId, string> = {
  intro: "price_1UlWjZAd5V3LaCqj5RFU9tii",
  deep_dive: "price_1UlWjaAd5V3LaCqjuVpvpLyF",
  initiate: "price_1UlWjaAd5V3LaCqjMkwPKih1",
};

/** Previous live prices. Kept so a checkout started before the price change still fulfills. */
const LEGACY_DIVIN8_REPORT_PRICE_IDS: Record<string, ReportProductKey> = {
  price_1TTljNAd5V3LaCqjN48BQLs0: "three_questions",
  price_1TTllrAd5V3LaCqjz1oi4ta4: "compatibility",
  price_1TTlobAd5V3LaCqjXh5Y5CcS: "annual_12_month",
  price_1TKY26Ad5V3LaCqjgSS36qtr: "intro",
  price_1TKY3FAd5V3LaCqjhkqTPo59: "deep_dive",
  price_1TKY4GAd5V3LaCqjK2TjZMyp: "initiate",
};

export type StripeReportPriceMapEntry = {
  product: string;
  reportType: ReportProductKey;
  tier: ReportTierId;
};

export const STRIPE_REPORT_PRICE_ENTRIES: Array<{
  reportType: ReportProductKey;
  tier: ReportTierId;
  envKey: string;
  liveEnvKey: string;
  product: string;
}> = (Object.entries(REPORT_TIER_STRIPE_CONFIG) as Array<
  [ReportTierId, (typeof REPORT_TIER_STRIPE_CONFIG)[ReportTierId]]
>).map(([tier, cfg]) => ({
  reportType: tier,
  tier,
  envKey: cfg.standardEnvKey,
  liveEnvKey: cfg.liveEnvKey,
  product: cfg.product,
}));

function isLiveStripeMode() {
  return process.env.STRIPE_SECRET_KEY?.trim().startsWith("sk_live_") ?? false;
}

/** priceId → { product, tier } for test env, live env, and live fallbacks (webhook / fulfillment). */
export function getStripeReportPriceMap(): Record<string, StripeReportPriceMapEntry> {
  const map: Record<string, StripeReportPriceMapEntry> = {};
  for (const tier of Object.keys(REPORT_TIER_STRIPE_CONFIG) as ReportTierId[]) {
    const cfg = REPORT_TIER_STRIPE_CONFIG[tier];
    const entry: StripeReportPriceMapEntry = { product: cfg.product, reportType: tier, tier };
    const standard = process.env[cfg.standardEnvKey]?.trim();
    const live = process.env[cfg.liveEnvKey]?.trim();
    const fallback = LIVE_DIVIN8_REPORT_PRICE_FALLBACKS[tier];
    if (standard) {
      map[standard] = entry;
    }
    if (live) {
      map[live] = entry;
    }
    if (fallback) {
      map[fallback] = entry;
    }
  }

  for (const product of Object.values(REPORT_PRODUCTS)) {
    if (!isCasualReportProduct(product)) {
      continue;
    }
    map[product.stripePriceId] = {
      product: product.id,
      reportType: product.key,
      tier: "intro",
    };
  }

  for (const [priceId, reportType] of Object.entries(LEGACY_DIVIN8_REPORT_PRICE_IDS)) {
    if (map[priceId]) continue;
    const product = REPORT_PRODUCTS[reportType];
    map[priceId] = {
      product: product.id,
      reportType,
      tier: isPremiumReportProduct(product) ? product.tier : "intro",
    };
  }

  return map;
}

/**
 * Snapshot at module load: Stripe Price ID → product slug + report tier.
 * Prefer `getStripeReportPriceMap()` when `process.env` may change (e.g. tests). Do not use Stripe amounts for UI — use `@wisdom/utils` report pricing.
 */
export const STRIPE_REPORT_PRICE_MAP: Record<string, StripeReportPriceMapEntry> = getStripeReportPriceMap();

export function resolveReportTierFromStripePriceId(priceId: string): StripeReportPriceMapEntry | null {
  return getStripeReportPriceMap()[priceId] ?? null;
}

export function getReportTypeFromPriceId(priceId: string): ReportProductKey | null {
  return getStripeReportPriceMap()[priceId]?.reportType ?? null;
}

export function getReportStripePriceId(reportType: ReportProductKey) {
  const product = REPORT_PRODUCTS[reportType];
  if (isCasualReportProduct(product)) {
    return product.stripePriceId;
  }
  if (!isPremiumReportProduct(product)) {
    throw new Error(`Unsupported report product: ${reportType}`);
  }

  const tier = product.tier;
  const cfg = REPORT_TIER_STRIPE_CONFIG[tier];
  const livePriceId = process.env[cfg.liveEnvKey]?.trim();
  const standardPriceId = process.env[cfg.standardEnvKey]?.trim();
  const priceId = isLiveStripeMode()
    ? livePriceId || LIVE_DIVIN8_REPORT_PRICE_FALLBACKS[tier]
    : standardPriceId;

  if (!priceId) {
    throw new Error(`Missing Stripe price ID for report type: ${reportType}`);
  }

  return priceId;
}

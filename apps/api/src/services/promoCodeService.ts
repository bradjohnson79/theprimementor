import Stripe from "stripe";
import {
  bookingTypes,
  bookings,
  mentorTrainingOrders,
  payments,
  promoCodeChangesLog,
  promoCodes,
  promoCodeUsages,
  reports,
  shopProducts,
  subscriptions,
  type Database,
} from "@wisdom/db";
import {
  DIVIN8_REPORT_PRICE_CENTS_BY_PRODUCT,
  MEMBER_PRICING,
  MENTOR_TRAINING_PACKAGES,
  EXPRESS_SERVICE_IDS,
  PROMO_TARGETS,
  PROMO_TARGET_VALUES,
  buildExpressPromoTarget,
  buildShopPromoTarget,
  type ExpressServiceId,
  logger,
  normalizePromoCode,
  type MentorTrainingPackageType,
  type PromoBillingScope,
  type PromoTarget,
  type ReportProductKey,
  type ReportTierId,
} from "@wisdom/utils";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { createHttpError } from "./booking/errors.js";
import { resolveMembershipPriceId } from "../config/membershipBilling.js";
import { getMentorTrainingStripePriceId } from "../config/mentorTrainingPackages.js";
import { getReportStripePriceId } from "../config/stripeReportPrices.js";
import { getBookingTypeStripePriceId } from "../config/stripePrices.js";
import { expressLivePriceId } from "./express/expressStripe.js";
import { getActiveMentoringCirclePurchaseEvent, getMentoringCircleEventOrThrow } from "./mentoringCircleService.js";

// Promo pipeline audit:
// Admin CRUD creates local promo rows and Stripe coupon/promotion resources here.
// Checkout validation returns local estimates, while paymentService still passes
// the Stripe promotion code to Checkout so Stripe executes the actual discount.
// Webhook redemption tracking remains recordPromoUsage below.
type CheckoutType = "session" | "report" | "subscription" | "mentor_training" | "mentoring_circle" | "shop";
type SyncDirection = "db_to_stripe" | "stripe_to_db";
type PromoSyncStatus = "synced" | "needs_sync" | "broken";
type PromoDiscountType = "percentage" | "fixed_amount";
const DEFAULT_PROMO_CURRENCY = "cad";
const MAX_FIXED_PROMO_AMOUNT_CENTS = 1_000_000;

interface PromoContextInput {
  userId: string;
  type?: CheckoutType;
  bookingId?: string;
  bookingTypeId?: string;
  reportId?: string;
  membershipId?: string;
  trainingOrderId?: string;
  eventId?: string;
  shopProductId?: string;
  shopSlug?: string;
  sessionType?: string | null;
  reportTier?: ReportTierId | null;
  membershipTier?: "seeker" | "initiate" | null;
  billingInterval?: "monthly" | "annual" | null;
  packageType?: MentorTrainingPackageType | null;
}

interface PromoValidationInput extends PromoContextInput {
  code: string;
}

interface PromoMutationInput {
  code: string;
  discountType?: PromoDiscountType;
  discountValue: number;
  discountCurrency?: string | null;
  durationMonths?: number | null;
  active: boolean;
  expiresAt: string | null;
  usageLimit: number | null;
  appliesTo: PromoTarget[] | null;
  appliesToBilling: PromoBillingScope | null;
  minAmountCents: number | null;
  firstTimeOnly: boolean;
  oncePerCustomer?: unknown;
  campaign: string | null;
}

interface PromoUpdateInput {
  code?: string;
  discountType?: PromoDiscountType;
  discountValue?: number;
  discountCurrency?: string | null;
  active?: boolean;
  durationMonths?: number | null;
  expiresAt?: string | null;
  usageLimit?: number | null;
  appliesTo?: PromoTarget[] | null;
  appliesToBilling?: PromoBillingScope | null;
  minAmountCents?: number | null;
  firstTimeOnly?: boolean;
  oncePerCustomer?: unknown;
  campaign?: string | null;
  archive?: boolean;
}

interface StripePromotionSnapshot {
  coupon: Stripe.Coupon | Stripe.DeletedCoupon | null;
  promotionCode: Stripe.PromotionCode | null;
}

interface StripeValidationResult {
  existsInStripe: boolean;
  couponValid: boolean;
  promotionCodeValid: boolean;
  discountMatch: boolean;
  discountTypeMatch: boolean;
  currencyMatch: boolean;
  durationMatch: boolean;
  activeMatch: boolean;
  expiryMatch: boolean;
  usageMatch: boolean;
  issues: string[];
}

interface PromoCheckoutContext {
  type: CheckoutType;
  amountCents: number;
  currency: string;
  targets: PromoTarget[];
  billingScope: PromoBillingScope | null;
  userId: string;
}

type PromoRow = typeof promoCodes.$inferSelect;

export interface PromoCodeListItem {
  id: string;
  code: string;
  discountType: PromoDiscountType;
  discountValue: number;
  percentOff: number | null;
  amountOffCents: number | null;
  currency: string | null;
  durationMonths: number | null;
  active: boolean;
  expiresAt: string | null;
  usageLimit: number | null;
  timesUsed: number;
  appliesTo: PromoTarget[] | null;
  appliesToBilling: PromoBillingScope | null;
  minAmountCents: number | null;
  firstTimeOnly: boolean;
  oncePerCustomer: boolean;
  campaign: string | null;
  stripeCouponId: string;
  stripePromotionCodeId: string;
  syncStatus: PromoSyncStatus;
  lastValidatedAt: string | null;
  lastValidationOk: boolean | null;
  lastValidationSnapshot: StripeValidationResult | null;
  validationFailureCode: string | null;
  validationFailureMessage: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
  lifecycleStatus: "active" | "inactive" | "expired" | "archived";
  performance: {
    usageCount: number;
    revenueImpactedCents: number;
    averageOrderValueCents: number | null;
  };
  syncRecommendation: SyncDirection | null;
}

export interface PromoCodeValidationResponse {
  valid: boolean;
  message?: string;
  code?: string;
  promoCodeId?: string;
  stripePromotionCodeId?: string;
  estimatedDiscount: number | null;
  finalEstimate: number | null;
  estimatedDiscountCents: number | null;
  finalEstimateCents: number | null;
  currency: string | null;
}

export interface PromoCodeTestCheckoutResponse {
  pass: boolean;
  promoCode: string;
  priceAmount: number | null;
  discountAmount: number | null;
  finalAmount: number | null;
  currency: string | null;
  message: string;
}

export interface ActivePromoVerificationResponse {
  checked: number;
  passed: number;
  failed: number;
  results: Array<{
    promoCodeId: string;
    code: string;
    success: boolean;
    status?: PromoSyncStatus;
    error?: string;
  }>;
}

let stripeInstance: Stripe | null = null;

function getStripe() {
  if (!stripeInstance) {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key) {
      throw new Error("STRIPE_SECRET_KEY not set");
    }
    stripeInstance = new Stripe(key);
  }
  return stripeInstance;
}

function normalizeOptionalText(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function normalizePromoTargets(value: PromoTarget[] | null | undefined) {
  if (!value || value.length === 0) {
    return null;
  }
  const unique = Array.from(new Set(value.filter((entry) => PROMO_TARGET_VALUES.includes(entry))));
  return unique.length > 0 ? unique : null;
}

function normalizeExpiresAt(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw createHttpError(400, "expiresAt must be a valid datetime");
  }
  return date;
}

function normalizeDiscountValue(value: number) {
  if (!Number.isInteger(value) || value <= 0 || value > 100) {
    throw createHttpError(400, "discountValue must be an integer between 1 and 100");
  }
  return value;
}

function normalizeDiscountCurrency(value: string | null | undefined) {
  const normalized = (value ?? DEFAULT_PROMO_CURRENCY).trim().toLowerCase();
  if (!/^[a-z]{3}$/.test(normalized)) {
    throw createHttpError(400, "discountCurrency must be a three-letter currency code");
  }
  return normalized;
}

function normalizeFixedAmountCents(value: number) {
  if (!Number.isInteger(value) || value <= 0 || value > MAX_FIXED_PROMO_AMOUNT_CENTS) {
    throw createHttpError(400, "discountValue must be a positive integer amount in cents");
  }
  return value;
}

function normalizeUsageLimit(value: number | null | undefined) {
  if (value == null) return null;
  if (!Number.isInteger(value) || value <= 0) {
    throw createHttpError(400, "usageLimit must be a positive integer");
  }
  return value;
}

function normalizeMinAmountCents(value: number | null | undefined) {
  if (value == null) return null;
  if (!Number.isInteger(value) || value <= 0) {
    throw createHttpError(400, "minAmountCents must be a positive integer");
  }
  return value;
}

function normalizeDurationMonths(value: number | null | undefined) {
  if (value == null) return null;
  if (!Number.isInteger(value) || value <= 0 || value > 36) {
    throw createHttpError(400, "durationMonths must be a positive integer between 1 and 36");
  }
  return value;
}

function normalizeOptionalBoolean(value: unknown, fieldName: string) {
  if (value === undefined) return false;
  if (typeof value !== "boolean") {
    throw createHttpError(400, `${fieldName} must be a boolean`);
  }
  return value;
}

export function validateBillingScope(appliesToBilling: PromoBillingScope | null, appliesTo: PromoTarget[] | null) {
  if (!appliesToBilling) {
    return;
  }
  if (!appliesTo || appliesTo.length === 0) {
    throw createHttpError(400, "appliesToBilling requires subscription-specific promo targets");
  }
  const nonSubscriptionTarget = appliesTo.some((target) => !target.startsWith("subscription:"));
  if (nonSubscriptionTarget) {
    throw createHttpError(400, "appliesToBilling can only be used for subscription promo targets");
  }
}

function toIso(value: Date | null | undefined) {
  return value ? value.toISOString() : null;
}

function toUnixTimestamp(value: Date | null) {
  return value ? Math.floor(value.getTime() / 1000) : undefined;
}

export function buildStripePromotionCodeCreateParams(input: {
  couponId: string;
  code: string;
  active: boolean;
  expiresAt: Date | null;
  usageLimit: number | null;
  firstTimeOnly: boolean;
  campaign: string | null;
}) {
  return {
    promotion: {
      type: "coupon",
      coupon: input.couponId,
    },
    code: input.code,
    active: input.active,
    expires_at: toUnixTimestamp(input.expiresAt),
    max_redemptions: input.usageLimit ?? undefined,
    restrictions: input.firstTimeOnly ? { first_time_transaction: true } : undefined,
    metadata: {
      promoCode: input.code,
      promo_code: input.code,
      platform: "prime_mentor",
      campaign: input.campaign ?? "",
    },
  };
}

export function computeEstimatedDiscountCents(amountCents: number, percentage: number) {
  return Math.round(amountCents * (percentage / 100));
}

export function computePromoDiscountCents(amountCents: number, discountType: PromoDiscountType, discountValue: number) {
  if (discountType === "fixed_amount") {
    return Math.min(amountCents, discountValue);
  }
  return computeEstimatedDiscountCents(amountCents, discountValue);
}

export function promoCurrencyMatchesCheckout(promoCurrency: string | null, checkoutCurrency: string) {
  return !promoCurrency || promoCurrency.toLowerCase() === checkoutCurrency.toLowerCase();
}

function centsToAmount(value: number | null) {
  return value == null ? null : Number((value / 100).toFixed(2));
}

function deriveLifecycleStatus(row: PromoRow): PromoCodeListItem["lifecycleStatus"] {
  if (row.archived_at) return "archived";
  if (row.expires_at && row.expires_at.getTime() <= Date.now()) return "expired";
  if (!row.active) return "inactive";
  return "active";
}

export function shouldVerifyActivePromo(row: { active: boolean; archived_at: Date | null; expires_at: Date | null }, now = new Date()) {
  return row.active && !row.archived_at && (!row.expires_at || row.expires_at.getTime() > now.getTime());
}

export function shouldCountPromoUsagePaymentStatus(status: string) {
  return status === "paid";
}

export function deriveSyncStatus(validation: StripeValidationResult): PromoSyncStatus {
  if (!validation.existsInStripe || !validation.couponValid || !validation.promotionCodeValid) {
    return "broken";
  }
  if (validation.issues.length > 0) {
    return "needs_sync";
  }
  return "synced";
}

function deriveFixSyncRecommendation(validation: StripeValidationResult | null): SyncDirection | null {
  if (!validation) return null;
  if (!validation.existsInStripe || !validation.couponValid || !validation.promotionCodeValid) {
    return "db_to_stripe";
  }
  if (validation.issues.length > 0) {
    return "db_to_stripe";
  }
  return null;
}

async function getPromoById(db: Database, promoCodeId: string) {
  const [row] = await db
    .select()
    .from(promoCodes)
    .where(eq(promoCodes.id, promoCodeId))
    .limit(1);
  if (!row) {
    throw createHttpError(404, "Promo code not found");
  }
  return row;
}

async function getPromoByCode(db: Database, code: string) {
  const normalizedCode = normalizePromoCode(code);
  const [row] = await db
    .select()
    .from(promoCodes)
    .where(eq(promoCodes.code, normalizedCode))
    .limit(1);
  return row ?? null;
}

export function buildTargetsFromSessionType(sessionType: string): PromoTarget[] {
  switch (sessionType) {
    case "qa_session":
      return [PROMO_TARGETS.QA_SESSION];
    case "focus":
      return [PROMO_TARGETS.FOCUS_SESSION];
    case "mentoring":
      return [PROMO_TARGETS.MENTORING_SESSION];
    case "regeneration":
      return [PROMO_TARGETS.REGEN_SESSION];
    case "prime_body_healing":
      return [PROMO_TARGETS.PRIME_BODY_HEALING];
    case "email_session":
      return [PROMO_TARGETS.EMAIL_SESSION];
    case "past_life_akashic":
      return [PROMO_TARGETS.PAST_LIFE_AKASHIC];
    default:
      throw createHttpError(400, "Unsupported session type for promo validation");
  }
}

export function buildTargetsFromBookingSession(
  sessionType: string,
  bookingTypeId: string | null,
  durationMinutes: number | null,
): PromoTarget[] {
  const targets = buildTargetsFromSessionType(sessionType);
  if (sessionType === "qa_session") {
    if (bookingTypeId === "qa-session-30" || durationMinutes === 30) {
      return [...targets, PROMO_TARGETS.QA_SESSION_30];
    }
    if (bookingTypeId === "qa-session-45" || durationMinutes === 45) {
      return [...targets, PROMO_TARGETS.QA_SESSION_45];
    }
    if (bookingTypeId === "qa-session-60" || durationMinutes === 60) {
      return [...targets, PROMO_TARGETS.QA_SESSION_60];
    }
    return targets;
  }
  if (sessionType === "focus" && (bookingTypeId === "focus-session-45" || durationMinutes === 45)) {
    return [...targets, PROMO_TARGETS.MENTORING_SESSION_45];
  }
  if (sessionType === "prime_body_healing") {
    if (
      bookingTypeId === "prime-body-healing-level-1-live"
      || bookingTypeId === "prime-body-healing-level-1-prerecorded"
    ) {
      return [...targets, PROMO_TARGETS.PRIME_BODY_HEALING_LEVEL_1];
    }
    if (bookingTypeId === "prime-body-healing-level-2") {
      return [...targets, PROMO_TARGETS.PRIME_BODY_HEALING_LEVEL_2];
    }
    return targets;
  }
  if (sessionType !== "mentoring") {
    return targets;
  }

  if (bookingTypeId === "mentoring-session-45" || durationMinutes === 45) {
    return [...targets, PROMO_TARGETS.MENTORING_SESSION_45];
  }

  if (bookingTypeId === "wisdom-mentoring-90" || durationMinutes === 90) {
    return [...targets, PROMO_TARGETS.MENTORING_SESSION_90];
  }

  return targets;
}

export function buildTargetFromReportTier(tier: ReportTierId): PromoTarget {
  return buildTargetFromReportProduct(tier);
}

export function buildTargetFromReportProduct(reportType: ReportProductKey): PromoTarget {
  switch (reportType) {
    case "three_questions":
      return PROMO_TARGETS.REPORT_THREE_QUESTIONS;
    case "compatibility":
      return PROMO_TARGETS.REPORT_COMPATIBILITY;
    case "annual_12_month":
      return PROMO_TARGETS.REPORT_ANNUAL_12_MONTH;
    case "intro":
      return PROMO_TARGETS.REPORT_INTRO;
    case "deep_dive":
      return PROMO_TARGETS.REPORT_DEEP_DIVE;
    case "initiate":
      return PROMO_TARGETS.REPORT_INITIATE;
  }
}

function getReportAmountCents(reportType: ReportProductKey) {
  return DIVIN8_REPORT_PRICE_CENTS_BY_PRODUCT[reportType];
}

function normalizeReportProductKey(value: string): ReportProductKey | null {
  switch (value) {
    case "three_questions":
    case "compatibility":
    case "annual_12_month":
    case "intro":
    case "deep_dive":
    case "initiate":
      return value;
    default:
      return null;
  }
}

function buildTargetFromMembershipTier(tier: "seeker" | "initiate"): PromoTarget {
  return tier === "seeker" ? PROMO_TARGETS.SUB_SEEKER : PROMO_TARGETS.SUB_INITIATE;
}

function buildTargetFromTrainingPackage(packageType: MentorTrainingPackageType): PromoTarget {
  switch (packageType) {
    case "entry":
      return PROMO_TARGETS.MENTOR_TRAINING_ENTRY;
    case "seeker":
      return PROMO_TARGETS.MENTOR_TRAINING_SEEKER;
    case "initiate":
      return PROMO_TARGETS.MENTOR_TRAINING_INITIATE;
  }
}

async function resolvePromoCheckoutContext(db: Database, input: PromoContextInput): Promise<PromoCheckoutContext> {
  const type = input.type ?? "session";

  if (type === "session") {
    if (input.bookingId?.trim()) {
      const [row] = await db
        .select({
          userId: bookings.user_id,
          sessionType: bookings.session_type,
          bookingTypeId: bookings.booking_type_id,
          durationMinutes: bookingTypes.duration_minutes,
          amountCents: bookingTypes.price_cents,
          currency: bookingTypes.currency,
        })
        .from(bookings)
        .innerJoin(bookingTypes, eq(bookings.booking_type_id, bookingTypes.id))
        .where(eq(bookings.id, input.bookingId.trim()))
        .limit(1);
      if (!row || row.userId !== input.userId) {
        throw createHttpError(404, "Booking not found");
      }
      return {
        type,
        amountCents: row.amountCents,
        currency: row.currency,
        targets: buildTargetsFromBookingSession(row.sessionType, row.bookingTypeId, row.durationMinutes),
        billingScope: "one_time",
        userId: input.userId,
      };
    }

    if (input.bookingTypeId?.trim()) {
      const [row] = await db
        .select({
          id: bookingTypes.id,
          sessionType: bookingTypes.session_type,
          durationMinutes: bookingTypes.duration_minutes,
          priceCents: bookingTypes.price_cents,
          currency: bookingTypes.currency,
        })
        .from(bookingTypes)
        .where(and(
          eq(bookingTypes.id, input.bookingTypeId.trim()),
          eq(bookingTypes.is_active, true),
        ))
        .limit(1);
      if (!row) {
        throw createHttpError(404, "Booking type not found");
      }
      if (input.sessionType?.trim() && row.sessionType !== input.sessionType.trim()) {
        throw createHttpError(400, "Booking type does not match session type");
      }
      return {
        type,
        amountCents: row.priceCents,
        currency: row.currency,
        targets: buildTargetsFromBookingSession(row.sessionType, row.id, row.durationMinutes),
        billingScope: "one_time",
        userId: input.userId,
      };
    }

    if (!input.sessionType?.trim()) {
      throw createHttpError(400, "sessionType is required");
    }
    const [row] = await db
      .select({
        priceCents: bookingTypes.price_cents,
        currency: bookingTypes.currency,
      })
      .from(bookingTypes)
      .where(and(
        eq(bookingTypes.session_type, input.sessionType.trim() as typeof bookingTypes.$inferSelect.session_type),
        eq(bookingTypes.is_active, true),
      ))
      .limit(1);
    if (!row) {
      throw createHttpError(404, "Session type not found");
    }
    return {
      type,
      amountCents: row.priceCents,
      currency: row.currency,
      targets: buildTargetsFromSessionType(input.sessionType.trim()),
      billingScope: "one_time",
      userId: input.userId,
    };
  }

  if (type === "report") {
    const reportType = input.reportTier ?? await (async () => {
      if (!input.reportId?.trim()) {
        throw createHttpError(400, "reportId or reportTier is required");
      }
      const [row] = await db
        .select({
          userId: reports.user_id,
          reportType: reports.interpretation_tier,
        })
        .from(reports)
        .where(eq(reports.id, input.reportId.trim()))
        .limit(1);
      if (!row || row.userId !== input.userId) {
        throw createHttpError(404, "Report not found");
      }
      const normalizedReportType = normalizeReportProductKey(row.reportType);
      if (!normalizedReportType) {
        throw createHttpError(400, "Invalid report type");
      }
      return normalizedReportType;
    })();
    return {
      type,
      amountCents: getReportAmountCents(reportType),
      currency: "CAD",
      targets: [buildTargetFromReportProduct(reportType)],
      billingScope: "one_time",
      userId: input.userId,
    };
  }

  if (type === "subscription") {
    let tier = input.membershipTier ?? null;
    let billingInterval = input.billingInterval ?? null;
    if (!tier || !billingInterval) {
      if (!input.membershipId?.trim()) {
        throw createHttpError(400, "membershipId or membership tier details are required");
      }
      const [row] = await db
        .select({
          userId: subscriptions.user_id,
          tier: subscriptions.tier,
          metadata: subscriptions.metadata,
        })
        .from(subscriptions)
        .where(eq(subscriptions.id, input.membershipId.trim()))
        .limit(1);
      if (!row || row.userId !== input.userId) {
        throw createHttpError(404, "Membership not found");
      }
      if (row.tier !== "seeker" && row.tier !== "initiate") {
        throw createHttpError(400, "Invalid membership tier");
      }
      tier = row.tier;
      const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
        ? row.metadata as Record<string, unknown>
        : {};
      billingInterval = metadata.billingInterval === "annual" ? "annual" : "monthly";
    }
    return {
      type,
      amountCents: Math.round(MEMBER_PRICING[tier][billingInterval].amountCad * 100),
      currency: "CAD",
      targets: [buildTargetFromMembershipTier(tier)],
      billingScope: billingInterval === "annual" || billingInterval === "monthly" ? "recurring" : null,
      userId: input.userId,
    };
  }

  if (type === "mentor_training") {
    const packageType = input.packageType ?? await (async () => {
      if (!input.trainingOrderId?.trim()) {
        throw createHttpError(400, "trainingOrderId or packageType is required");
      }
      const [row] = await db
        .select({
          userId: mentorTrainingOrders.user_id,
          packageType: mentorTrainingOrders.package_type,
        })
        .from(mentorTrainingOrders)
        .where(eq(mentorTrainingOrders.id, input.trainingOrderId.trim()))
        .limit(1);
      if (!row || row.userId !== input.userId) {
        throw createHttpError(404, "Mentor training order not found");
      }
      return row.packageType;
    })();
    return {
      type,
      amountCents: Math.round(MENTOR_TRAINING_PACKAGES[packageType].priceCad * 100),
      currency: "CAD",
      targets: [buildTargetFromTrainingPackage(packageType)],
      billingScope: "one_time",
      userId: input.userId,
    };
  }

  if (type === "shop") {
    const productId = input.shopProductId?.trim();
    const slug = input.shopSlug?.trim();
    if (!productId && !slug) {
      throw createHttpError(400, "shopProductId or shopSlug is required");
    }
    const [row] = await db
      .select({
        id: shopProducts.id,
        slug: shopProducts.slug,
        priceCents: shopProducts.price_cents,
        currency: shopProducts.currency,
        isActive: shopProducts.is_active,
        status: shopProducts.status,
      })
      .from(shopProducts)
      .where(productId ? eq(shopProducts.id, productId) : eq(shopProducts.slug, slug!))
      .limit(1);
    if (!row || !row.isActive || row.status !== "active") {
      throw createHttpError(404, "Shop product not found");
    }
    const target = buildShopPromoTarget(row.slug);
    if (!target) {
      throw createHttpError(400, "This Shop product does not support promo codes yet.");
    }
    return {
      type,
      amountCents: row.priceCents,
      currency: row.currency,
      targets: [target],
      billingScope: "one_time",
      userId: input.userId,
    };
  }

  const event = input.eventId?.trim()
    ? getMentoringCircleEventOrThrow(input.eventId.trim())
    : getActiveMentoringCirclePurchaseEvent();
  if (!event) {
    throw createHttpError(409, "No Mentoring Circle event is currently available for purchase.");
  }

  return {
    type: "mentoring_circle",
    amountCents: event.priceCents,
    currency: event.currency,
    targets: [PROMO_TARGETS.MENTORING_CIRCLE],
    billingScope: "one_time",
    userId: input.userId,
  };
}

async function userHasPriorPaidPurchase(db: Database, userId: string) {
  const [row] = await db
    .select({ id: payments.id })
    .from(payments)
    .where(and(
      eq(payments.user_id, userId),
      eq(payments.status, "paid"),
    ))
    .limit(1);
  return Boolean(row);
}

async function userHasSuccessfulPromoUsage(db: Database, promoCodeId: string, userId: string) {
  const [row] = await db
    .select({ id: promoCodeUsages.id })
    .from(promoCodeUsages)
    .innerJoin(payments, eq(promoCodeUsages.payment_id, payments.id))
    .where(and(
      eq(promoCodeUsages.promo_code_id, promoCodeId),
      eq(payments.user_id, userId),
      eq(payments.status, "paid"),
    ))
    .limit(1);
  return Boolean(row);
}

async function fetchStripePromotionSnapshot(promo: PromoRow): Promise<StripePromotionSnapshot> {
  const stripe = getStripe();
  const [couponResult, promotionResult] = await Promise.allSettled([
    stripe.coupons.retrieve(promo.stripe_coupon_id),
    stripe.promotionCodes.retrieve(promo.stripe_promotion_code_id),
  ]);

  const coupon = couponResult.status === "fulfilled" ? couponResult.value : null;
  const promotionCode = promotionResult.status === "fulfilled" ? promotionResult.value : null;
  return { coupon, promotionCode };
}

function compareExpiry(dbValue: Date | null, stripeValue: number | null | undefined) {
  if (!dbValue && !stripeValue) return true;
  if (!dbValue || !stripeValue) return false;
  return Math.floor(dbValue.getTime() / 1000) === stripeValue;
}

function compareUsageLimit(dbValue: number | null, stripeValue: number | null | undefined) {
  return (dbValue ?? null) === (stripeValue ?? null);
}

function compareCouponDuration(promo: PromoRow, coupon: Stripe.Coupon) {
  if (promo.discount_duration_months != null) {
    return coupon.duration === "repeating" && coupon.duration_in_months === promo.discount_duration_months;
  }

  const expectedDuration = promo.applies_to_billing === "recurring" ? "forever" : "once";
  return coupon.duration === expectedDuration && (coupon.duration_in_months ?? null) === null;
}

function getCouponDiscountType(coupon: Stripe.Coupon): PromoDiscountType | null {
  if (typeof coupon.percent_off === "number") return "percentage";
  if (typeof coupon.amount_off === "number") return "fixed_amount";
  return null;
}

function getPromoCurrency(promo: PromoRow) {
  return promo.discount_type === "fixed_amount"
    ? (promo.discount_currency ?? DEFAULT_PROMO_CURRENCY).toLowerCase()
    : promo.discount_currency?.toLowerCase() ?? null;
}

function isStripeCoupon(value: Stripe.Coupon | Stripe.DeletedCoupon | null): value is Stripe.Coupon {
  return Boolean(value && !("deleted" in value && value.deleted));
}

function getPromotionCouponId(promotionCode: Stripe.PromotionCode) {
  const raw = promotionCode as Stripe.PromotionCode & { coupon?: string | Stripe.Coupon };
  return typeof raw.coupon === "string" ? raw.coupon : raw.coupon?.id;
}

function couponMatchesPromoDiscount(coupon: Stripe.Coupon, promo: PromoRow) {
  const couponType = getCouponDiscountType(coupon);
  const discountTypeMatch = couponType === promo.discount_type;
  const currencyMatch = promo.discount_type === "fixed_amount"
    ? coupon.currency?.toLowerCase() === getPromoCurrency(promo)
    : true;
  const discountMatch = promo.discount_type === "fixed_amount"
    ? coupon.amount_off === promo.discount_value && currencyMatch
    : coupon.percent_off === promo.discount_value;
  const durationMatch = compareCouponDuration(promo, coupon);

  return {
    discountMatch: Boolean(discountMatch),
    discountTypeMatch,
    currencyMatch,
    durationMatch,
  };
}

export async function verifyPromoCodeWithStripe(db: Database, promoCodeId: string) {
  const promo = await getPromoById(db, promoCodeId);
  const snapshot = await fetchStripePromotionSnapshot(promo);
  const coupon = snapshot.coupon;
  const promotionCode = snapshot.promotionCode;

  const couponDeleted = coupon && "deleted" in coupon && coupon.deleted;
  const existsInStripe = Boolean(coupon && !couponDeleted && promotionCode);
  const couponValid = Boolean(coupon && !couponDeleted);
  const promotionCodeValid = Boolean(promotionCode);
  const discountValidation = coupon && !couponDeleted
    ? couponMatchesPromoDiscount(coupon, promo)
    : { discountMatch: false, discountTypeMatch: false, currencyMatch: false, durationMatch: false };
  const { discountMatch, discountTypeMatch, currencyMatch, durationMatch } = discountValidation;
  const activeMatch = Boolean(promotionCode && promotionCode.active === promo.active);
  const expiryMatch = Boolean(promotionCode && compareExpiry(promo.expires_at, promotionCode.expires_at));
  const usageMatch = Boolean(promotionCode && compareUsageLimit(promo.usage_limit, promotionCode.max_redemptions));

  const issues: string[] = [];
  if (!existsInStripe) issues.push("Promo code resources could not be found in Stripe.");
  if (!couponValid) issues.push("Stripe coupon is missing or invalid.");
  if (!promotionCodeValid) issues.push("Stripe promotion code is missing or invalid.");
  if (couponValid && !discountTypeMatch) issues.push("Discount type does not match Stripe.");
  if (couponValid && !currencyMatch) issues.push("Discount currency does not match Stripe.");
  if (couponValid && !discountMatch) issues.push("Discount value does not match Stripe.");
  if (couponValid && !durationMatch) issues.push("Discount duration does not match Stripe.");
  if (promotionCodeValid && !activeMatch) issues.push("Active status does not match Stripe.");
  if (promotionCodeValid && !expiryMatch) issues.push("Expiration date does not match Stripe.");
  if (promotionCodeValid && !usageMatch) issues.push("Usage limit does not match Stripe.");

  const validation: StripeValidationResult = {
    existsInStripe,
    couponValid,
    promotionCodeValid,
    discountMatch,
    discountTypeMatch,
    currencyMatch,
    durationMatch,
    activeMatch,
    expiryMatch,
    usageMatch,
    issues,
  };

  const syncStatus = deriveSyncStatus(validation);
  await db
    .update(promoCodes)
    .set({
      sync_status: syncStatus,
      last_validated_at: new Date(),
      last_validation_ok: issues.length === 0,
      last_validation_snapshot: validation,
      validation_failure_code: issues.length > 0 ? syncStatus : null,
      validation_failure_message: issues.length > 0 ? issues.join(" ") : null,
      updated_at: new Date(),
    })
    .where(eq(promoCodes.id, promoCodeId));

  return validation;
}

async function createStripeResources(input: {
  code: string;
  discountType: PromoDiscountType;
  discountValue: number;
  discountCurrency: string | null;
  active: boolean;
  expiresAt: Date | null;
  usageLimit: number | null;
  appliesToBilling: PromoBillingScope | null;
  durationMonths: number | null;
  firstTimeOnly: boolean;
  campaign: string | null;
}) {
  const stripe = getStripe();
  const metadata = {
    promoCode: input.code,
    promo_code: input.code,
    platform: "prime_mentor",
    campaign: input.campaign ?? "",
  };
  const durationParams = input.durationMonths != null
    ? { duration: "repeating" as const, duration_in_months: input.durationMonths }
    : { duration: input.appliesToBilling === "recurring" ? "forever" as const : "once" as const };
  const coupon = await stripe.coupons.create({
    ...(input.discountType === "fixed_amount"
      ? {
          amount_off: input.discountValue,
          currency: input.discountCurrency ?? DEFAULT_PROMO_CURRENCY,
        }
      : {
          percent_off: input.discountValue,
        }),
    ...durationParams,
    metadata,
  });

  const promotionCode = await stripe.promotionCodes.create(buildStripePromotionCodeCreateParams({
    couponId: coupon.id,
    code: input.code,
    active: input.active,
    expiresAt: input.expiresAt,
    usageLimit: input.usageLimit,
    firstTimeOnly: input.firstTimeOnly,
    campaign: input.campaign,
  }) as any);

  return {
    stripeCouponId: coupon.id,
    stripePromotionCodeId: promotionCode.id,
  };
}

async function syncPromotionMetadataAndActive(
  promotionCode: Stripe.PromotionCode,
  input: {
    active: boolean;
    code: string;
    campaign: string | null;
  },
) {
  if (promotionCode.active === input.active
    && promotionCode.metadata?.platform === "prime_mentor"
    && promotionCode.metadata?.promo_code === input.code) {
    return;
  }
  await getStripe().promotionCodes.update(promotionCode.id, {
    active: input.active,
    metadata: {
      ...promotionCode.metadata,
      promoCode: input.code,
      promo_code: input.code,
      platform: "prime_mentor",
      campaign: input.campaign ?? "",
    },
  });
}

async function findPromotionMatchingPromo(promo: PromoRow): Promise<{ coupon: Stripe.Coupon; promotionCode: Stripe.PromotionCode } | null> {
  const stripe = getStripe();
  const normalizedCode = normalizePromoCode(promo.code);
  const candidates: Stripe.PromotionCode[] = [];

  const byCode = await stripe.promotionCodes.list({ code: normalizedCode, limit: 100 });
  candidates.push(...byCode.data);

  const searchable = await stripe.promotionCodes.list({ limit: 100 });
  const byMetadata = searchable.data.filter((promotionCode) =>
    promotionCode.metadata?.platform === "prime_mentor"
    && normalizePromoCode(promotionCode.metadata?.promo_code ?? "") === normalizedCode);
  for (const candidate of byMetadata) {
    if (!candidates.some((entry) => entry.id === candidate.id)) {
      candidates.push(candidate);
    }
  }

  for (const promotionCode of candidates) {
    const couponId = getPromotionCouponId(promotionCode);
    if (!couponId) continue;
    const coupon = await stripe.coupons.retrieve(couponId);
    if (!isStripeCoupon(coupon)) continue;
    const match = couponMatchesPromoDiscount(coupon, promo);
    if (match.discountMatch && match.durationMatch) {
      return { coupon, promotionCode };
    }
  }

  return null;
}

async function repairStripeResourcesFromDb(promo: PromoRow) {
  const snapshot = await fetchStripePromotionSnapshot(promo);
  if (isStripeCoupon(snapshot.coupon) && snapshot.promotionCode) {
    const match = couponMatchesPromoDiscount(snapshot.coupon, promo);
    if (match.discountMatch && match.durationMatch) {
      await syncPromotionMetadataAndActive(snapshot.promotionCode, {
        active: promo.active,
        code: promo.code,
        campaign: promo.campaign,
      });
      return {
        stripeCouponId: snapshot.coupon.id,
        stripePromotionCodeId: snapshot.promotionCode.id,
        repaired: true,
      };
    }
  }

  const match = await findPromotionMatchingPromo(promo);
  if (match) {
    await syncPromotionMetadataAndActive(match.promotionCode, {
      active: promo.active,
      code: promo.code,
      campaign: promo.campaign,
    });
    return {
      stripeCouponId: match.coupon.id,
      stripePromotionCodeId: match.promotionCode.id,
      repaired: true,
    };
  }

  const created = await createStripeResources({
    code: promo.code,
    discountType: promo.discount_type,
    discountValue: promo.discount_value,
    discountCurrency: getPromoCurrency(promo),
    active: promo.active,
    expiresAt: promo.expires_at,
    usageLimit: promo.usage_limit,
    appliesToBilling: promo.applies_to_billing,
    durationMonths: promo.discount_duration_months,
    firstTimeOnly: promo.first_time_only,
    campaign: promo.campaign,
  });
  return { ...created, repaired: false };
}

async function recordPromoChange(
  db: Database,
  input: {
    promoCodeId: string;
    fieldChanged: string;
    oldValue: unknown;
    newValue: unknown;
    changedBy: string | null;
  },
) {
  await db.insert(promoCodeChangesLog).values({
    promo_code_id: input.promoCodeId,
    field_changed: input.fieldChanged,
    old_value: input.oldValue,
    new_value: input.newValue,
    changed_by: input.changedBy,
  });
}

export function sanitizeCreateInput(input: PromoMutationInput) {
  const code = normalizePromoCode(input.code);
  if (!code) {
    throw createHttpError(400, "code is required");
  }
  const discountType = input.discountType ?? "percentage";
  if (discountType !== "percentage" && discountType !== "fixed_amount") {
    throw createHttpError(400, "discountType must be percentage or fixed_amount");
  }
  const appliesTo = normalizePromoTargets(input.appliesTo);
  const appliesToBilling = input.appliesToBilling ?? null;
  validateBillingScope(appliesToBilling, appliesTo);
  const durationMonths = normalizeDurationMonths(input.durationMonths);
  if (durationMonths != null && appliesToBilling !== "recurring") {
    throw createHttpError(400, "durationMonths requires recurring billing scope");
  }
  return {
    code,
    discountType,
    discountValue: discountType === "fixed_amount"
      ? normalizeFixedAmountCents(input.discountValue)
      : normalizeDiscountValue(input.discountValue),
    discountCurrency: discountType === "fixed_amount" ? normalizeDiscountCurrency(input.discountCurrency) : null,
    durationMonths,
    active: input.active !== false,
    expiresAt: normalizeExpiresAt(input.expiresAt),
    usageLimit: normalizeUsageLimit(input.usageLimit),
    appliesTo,
    appliesToBilling,
    minAmountCents: normalizeMinAmountCents(input.minAmountCents),
    firstTimeOnly: input.firstTimeOnly === true,
    oncePerCustomer: normalizeOptionalBoolean(input.oncePerCustomer, "oncePerCustomer"),
    campaign: normalizeOptionalText(input.campaign),
  };
}

export async function createPromoCode(db: Database, input: PromoMutationInput, actorUserId: string) {
  const normalized = sanitizeCreateInput(input);
  const existing = await getPromoByCode(db, normalized.code);
  if (existing) {
    throw createHttpError(409, "Promo code already exists");
  }

  const stripeIds = await createStripeResources(normalized);
  const [created] = await db
    .insert(promoCodes)
    .values({
      code: normalized.code,
      discount_type: normalized.discountType,
      discount_value: normalized.discountValue,
      discount_currency: normalized.discountCurrency,
      discount_duration_months: normalized.durationMonths,
      active: normalized.active,
      expires_at: normalized.expiresAt,
      usage_limit: normalized.usageLimit,
      times_used: 0,
      applies_to: normalized.appliesTo,
      applies_to_billing: normalized.appliesToBilling,
      min_amount_cents: normalized.minAmountCents,
      first_time_only: normalized.firstTimeOnly,
      once_per_customer: normalized.oncePerCustomer,
      campaign: normalized.campaign,
      stripe_coupon_id: stripeIds.stripeCouponId,
      stripe_promotion_code_id: stripeIds.stripePromotionCodeId,
      sync_status: "needs_sync",
    })
    .returning();

  await recordPromoChange(db, {
    promoCodeId: created.id,
    fieldChanged: "created",
    oldValue: null,
    newValue: {
      code: created.code,
      discountType: created.discount_type,
      discountValue: created.discount_value,
      discountCurrency: created.discount_currency,
      durationMonths: created.discount_duration_months,
      oncePerCustomer: created.once_per_customer,
    },
    changedBy: actorUserId,
  });

  await verifyPromoCodeWithStripe(db, created.id);
  return getPromoCodeDetail(db, created.id);
}

export function sanitizeUpdateInput(input: PromoUpdateInput) {
  const patch: Record<string, unknown> = {};
  if (typeof input.code === "string") {
    const code = normalizePromoCode(input.code);
    if (!code) throw createHttpError(400, "code is required");
    patch.code = code;
  }
  if (input.discountType != null || input.discountValue != null) {
    const discountType = input.discountType ?? "percentage";
    if (discountType !== "percentage" && discountType !== "fixed_amount") {
      throw createHttpError(400, "discountType must be percentage or fixed_amount");
    }
    if (typeof input.discountValue !== "number" || !Number.isFinite(input.discountValue)) {
      throw createHttpError(400, "discountValue is required");
    }
    patch.discount_type = discountType;
    patch.discount_value = discountType === "fixed_amount"
      ? normalizeFixedAmountCents(input.discountValue)
      : normalizeDiscountValue(input.discountValue);
    patch.discount_currency = discountType === "fixed_amount"
      ? normalizeDiscountCurrency(input.discountCurrency ?? null)
      : null;
  }
  if (typeof input.active === "boolean") patch.active = input.active;
  if ("durationMonths" in input) patch.discount_duration_months = normalizeDurationMonths(input.durationMonths ?? null);
  if ("expiresAt" in input) patch.expires_at = normalizeExpiresAt(input.expiresAt ?? null);
  if ("usageLimit" in input) patch.usage_limit = normalizeUsageLimit(input.usageLimit ?? null);
  if ("appliesTo" in input) patch.applies_to = normalizePromoTargets(input.appliesTo ?? null);
  if ("appliesToBilling" in input) patch.applies_to_billing = input.appliesToBilling ?? null;
  if ("minAmountCents" in input) patch.min_amount_cents = normalizeMinAmountCents(input.minAmountCents ?? null);
  if ("firstTimeOnly" in input && typeof input.firstTimeOnly === "boolean") patch.first_time_only = input.firstTimeOnly;
  if ("oncePerCustomer" in input) patch.once_per_customer = normalizeOptionalBoolean(input.oncePerCustomer, "oncePerCustomer");
  if ("campaign" in input) patch.campaign = normalizeOptionalText(input.campaign ?? null);
  if (input.archive === true) {
    patch.archived_at = new Date();
    patch.active = false;
  }
  validateBillingScope(
    ("applies_to_billing" in patch ? patch.applies_to_billing : null) as PromoBillingScope | null,
    ("applies_to" in patch ? patch.applies_to : null) as PromoTarget[] | null,
  );
  if ("discount_duration_months" in patch && patch.discount_duration_months != null) {
    const billingScope = ("applies_to_billing" in patch ? patch.applies_to_billing : null) as PromoBillingScope | null;
    if (billingScope !== "recurring") {
      throw createHttpError(400, "durationMonths requires recurring billing scope");
    }
  }
  return patch;
}

async function publishPromoToStripe(promo: PromoRow) {
  const snapshot = await fetchStripePromotionSnapshot(promo);
  const coupon = isStripeCoupon(snapshot.coupon) ? snapshot.coupon : null;
  const discount = coupon ? couponMatchesPromoDiscount(coupon, promo) : null;
  const couponReusable = Boolean(coupon && discount?.discountMatch && discount.discountTypeMatch && discount.currencyMatch && discount.durationMatch);
  const promotion = snapshot.promotionCode;
  const promotionReusable = Boolean(
    couponReusable
    && promotion
    && normalizePromoCode(promotion.code) === normalizePromoCode(promo.code)
    && compareExpiry(promo.expires_at, promotion.expires_at)
    && compareUsageLimit(promo.usage_limit, promotion.max_redemptions),
  );

  if (promotionReusable && coupon && promotion) {
    await syncPromotionMetadataAndActive(promotion, {
      active: promo.active,
      code: promo.code,
      campaign: promo.campaign,
    });
    return { stripeCouponId: coupon.id, stripePromotionCodeId: promotion.id };
  }

  const stripe = getStripe();
  if (promotion?.active) {
    await stripe.promotionCodes.update(promotion.id, { active: false });
  }

  try {
    if (couponReusable && coupon) {
      const promotionCode = await stripe.promotionCodes.create(buildStripePromotionCodeCreateParams({
        couponId: coupon.id,
        code: promo.code,
        active: promo.active,
        expiresAt: promo.expires_at,
        usageLimit: promo.usage_limit,
        firstTimeOnly: promo.first_time_only,
        campaign: promo.campaign,
      }) as any);
      return { stripeCouponId: coupon.id, stripePromotionCodeId: promotionCode.id };
    }

    return await createStripeResources({
      code: promo.code,
      discountType: promo.discount_type,
      discountValue: promo.discount_value,
      discountCurrency: getPromoCurrency(promo),
      active: promo.active,
      expiresAt: promo.expires_at,
      usageLimit: promo.usage_limit,
      appliesToBilling: promo.applies_to_billing,
      durationMonths: promo.discount_duration_months,
      firstTimeOnly: promo.first_time_only,
      campaign: promo.campaign,
    });
  } catch (error) {
    if (promotion?.active) {
      await stripe.promotionCodes.update(promotion.id, { active: true }).catch(() => undefined);
    }
    throw error;
  }
}

export async function updatePromoCode(db: Database, promoCodeId: string, input: PromoUpdateInput, actorUserId: string) {
  const current = await getPromoById(db, promoCodeId);
  const patch = sanitizeUpdateInput(input);
  if (Object.keys(patch).length === 0) {
    return getPromoCodeDetail(db, promoCodeId);
  }
  if (typeof patch.code === "string" && patch.code !== current.code) {
    const existing = await getPromoByCode(db, patch.code);
    if (existing && existing.id !== current.id) {
      throw createHttpError(409, "Promo code already exists");
    }
  }

  await db
    .update(promoCodes)
    .set({
      ...patch,
      sync_status: "needs_sync",
      updated_at: new Date(),
    })
    .where(eq(promoCodes.id, promoCodeId));

  for (const [fieldChanged, newValue] of Object.entries(patch)) {
    const currentValue = current[fieldChanged as keyof PromoRow] ?? null;
    await recordPromoChange(db, {
      promoCodeId,
      fieldChanged,
      oldValue: currentValue,
      newValue,
      changedBy: actorUserId,
    });
  }

  const updated = await getPromoById(db, promoCodeId);
  try {
    const stripeIds = await publishPromoToStripe(updated);
    if (
      stripeIds.stripeCouponId !== updated.stripe_coupon_id
      || stripeIds.stripePromotionCodeId !== updated.stripe_promotion_code_id
    ) {
      await db.update(promoCodes).set({
        stripe_coupon_id: stripeIds.stripeCouponId,
        stripe_promotion_code_id: stripeIds.stripePromotionCodeId,
        updated_at: new Date(),
      }).where(eq(promoCodes.id, promoCodeId));
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Stripe update failed";
    throw createHttpError(502, `Promo saved, but Stripe could not be updated. ${detail}`);
  }

  await verifyPromoCodeWithStripe(db, promoCodeId);
  return getPromoCodeDetail(db, promoCodeId);
}

export async function getPromoCodeDetail(db: Database, promoCodeId: string): Promise<PromoCodeListItem> {
  const promo = await getPromoById(db, promoCodeId);
  const usageRows = await db
    .select({
      paymentAmountCents: payments.amount_cents,
    })
    .from(promoCodeUsages)
    .innerJoin(payments, eq(promoCodeUsages.payment_id, payments.id))
    .where(eq(promoCodeUsages.promo_code_id, promo.id));

  const usageCount = usageRows.length;
  const revenueImpactedCents = usageRows.reduce(
    (sum, row) => sum + computePromoDiscountCents(row.paymentAmountCents, promo.discount_type, promo.discount_value),
    0,
  );
  const averageOrderValueCents = usageCount > 0
    ? Math.round(usageRows.reduce((sum, row) => sum + row.paymentAmountCents, 0) / usageCount)
    : null;
  const validation = (promo.last_validation_snapshot as StripeValidationResult | null) ?? null;

  return {
    id: promo.id,
    code: promo.code,
    discountType: promo.discount_type,
    discountValue: promo.discount_value,
    percentOff: promo.discount_type === "percentage" ? promo.discount_value : null,
    amountOffCents: promo.discount_type === "fixed_amount" ? promo.discount_value : null,
    currency: getPromoCurrency(promo),
    durationMonths: promo.discount_duration_months,
    active: promo.active,
    expiresAt: toIso(promo.expires_at),
    usageLimit: promo.usage_limit,
    timesUsed: promo.times_used,
    appliesTo: (promo.applies_to as PromoTarget[] | null) ?? null,
    appliesToBilling: promo.applies_to_billing,
    minAmountCents: promo.min_amount_cents,
    firstTimeOnly: promo.first_time_only,
    oncePerCustomer: promo.once_per_customer,
    campaign: promo.campaign,
    stripeCouponId: promo.stripe_coupon_id,
    stripePromotionCodeId: promo.stripe_promotion_code_id,
    syncStatus: promo.sync_status,
    lastValidatedAt: toIso(promo.last_validated_at),
    lastValidationOk: promo.last_validation_ok,
    lastValidationSnapshot: validation,
    validationFailureCode: promo.validation_failure_code,
    validationFailureMessage: promo.validation_failure_message,
    archivedAt: toIso(promo.archived_at),
    createdAt: promo.created_at.toISOString(),
    updatedAt: toIso(promo.updated_at),
    lifecycleStatus: deriveLifecycleStatus(promo),
    performance: {
      usageCount,
      revenueImpactedCents,
      averageOrderValueCents,
    },
    syncRecommendation: deriveFixSyncRecommendation(validation),
  };
}

export async function listPromoCodes(db: Database): Promise<PromoCodeListItem[]> {
  const rows = await db
    .select()
    .from(promoCodes)
    .orderBy(desc(promoCodes.created_at));
  return Promise.all(rows.map((row) => getPromoCodeDetail(db, row.id)));
}

export async function verifyActivePromoCodes(db: Database): Promise<ActivePromoVerificationResponse> {
  const rows = await db
    .select({
      id: promoCodes.id,
      code: promoCodes.code,
    })
    .from(promoCodes)
    .where(and(
      eq(promoCodes.active, true),
      isNull(promoCodes.archived_at),
      sql`(${promoCodes.expires_at} IS NULL OR ${promoCodes.expires_at} > now())`,
    ))
    .orderBy(desc(promoCodes.created_at));

  const results: ActivePromoVerificationResponse["results"] = [];
  for (const row of rows) {
    try {
      const validation = await verifyPromoCodeWithStripe(db, row.id);
      const status = deriveSyncStatus(validation);
      results.push({
        promoCodeId: row.id,
        code: row.code,
        success: validation.issues.length === 0,
        status,
        error: validation.issues.length > 0 ? validation.issues.join(" ") : undefined,
      });
    } catch (err) {
      logger.error("promo_active_verification_failed", {
        promoCodeId: row.id,
        code: row.code,
        error: err instanceof Error ? err.message : String(err),
      });
      results.push({
        promoCodeId: row.id,
        code: row.code,
        success: false,
        error: "Verification failed. Check this promo code individually for details.",
      });
    }
  }

  const passed = results.filter((result) => result.success).length;
  return {
    checked: results.length,
    passed,
    failed: results.length - passed,
    results,
  };
}

export async function validatePromoCodeForCheckout(db: Database, input: PromoValidationInput): Promise<PromoCodeValidationResponse> {
  const promo = await getPromoByCode(db, input.code);
  if (!promo) {
    return {
      valid: false,
      message: "Promo code not found",
      estimatedDiscount: null,
      finalEstimate: null,
      estimatedDiscountCents: null,
      finalEstimateCents: null,
      currency: null,
    };
  }

  if (promo.archived_at) {
    return { valid: false, message: "This promo code is no longer active", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: null };
  }
  if (!promo.active) {
    return { valid: false, message: "This promo code is no longer active", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: null };
  }
  if (promo.expires_at && promo.expires_at.getTime() <= Date.now()) {
    return { valid: false, message: "This promo code has expired", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: null };
  }
  if (promo.usage_limit != null && promo.times_used >= promo.usage_limit) {
    return { valid: false, message: "This promo code has reached its usage limit", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: null };
  }

  const context = await resolvePromoCheckoutContext(db, input);
  const appliesTo = (promo.applies_to as PromoTarget[] | null) ?? null;
  if (appliesTo && !context.targets.some((target) => appliesTo.includes(target))) {
    return { valid: false, message: "This code does not apply to this purchase", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: context.currency };
  }
  if (promo.applies_to_billing && context.billingScope !== promo.applies_to_billing) {
    return { valid: false, message: "This promo code does not apply to this subscription", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: context.currency };
  }
  if (promo.min_amount_cents != null && context.amountCents < promo.min_amount_cents) {
    return { valid: false, message: "This promo code does not apply to this purchase", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: context.currency };
  }
  if (promo.first_time_only && await userHasPriorPaidPurchase(db, input.userId)) {
    return { valid: false, message: "This promo code is only valid for first-time purchases", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: context.currency };
  }
  if (promo.once_per_customer && await userHasSuccessfulPromoUsage(db, promo.id, input.userId)) {
    return { valid: false, message: "This promo code has already been used by this customer.", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: context.currency };
  }
  const promoCurrency = getPromoCurrency(promo);
  if (!promoCurrencyMatchesCheckout(promoCurrency, context.currency)) {
    return { valid: false, message: `This promo code is only valid for ${(promoCurrency ?? DEFAULT_PROMO_CURRENCY).toUpperCase()} purchases`, estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: context.currency };
  }

  let stripeSnapshot: StripePromotionSnapshot;
  try {
    stripeSnapshot = await fetchStripePromotionSnapshot(promo);
  } catch {
    throw createHttpError(503, "Unable to verify with Stripe");
  }

  const promotionCode = stripeSnapshot.promotionCode;
  const coupon = stripeSnapshot.coupon;
  const couponDeleted = coupon && "deleted" in coupon && coupon.deleted;
  if (!promotionCode || !coupon || couponDeleted) {
    return { valid: false, message: "This promo code is no longer valid", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: context.currency };
  }
  if (!promotionCode.active) {
    return { valid: false, message: "This promo code is no longer valid", estimatedDiscount: null, finalEstimate: null, estimatedDiscountCents: null, finalEstimateCents: null, currency: context.currency };
  }

  const estimatedDiscountCents = computePromoDiscountCents(context.amountCents, promo.discount_type, promo.discount_value);
  const finalEstimateCents = Math.max(0, context.amountCents - estimatedDiscountCents);
  return {
    valid: true,
    code: promo.code,
    promoCodeId: promo.id,
    stripePromotionCodeId: promo.stripe_promotion_code_id,
    estimatedDiscount: centsToAmount(estimatedDiscountCents),
    finalEstimate: centsToAmount(finalEstimateCents),
    estimatedDiscountCents,
    finalEstimateCents,
    currency: context.currency,
  };
}

export async function applyPromoFixSync(
  db: Database,
  promoCodeId: string,
  direction: SyncDirection,
  actorUserId: string,
) {
  const promo = await getPromoById(db, promoCodeId);
  const validation = await verifyPromoCodeWithStripe(db, promoCodeId);

  if (direction === "stripe_to_db") {
    const snapshot = await fetchStripePromotionSnapshot(promo);
    const coupon = snapshot.coupon;
    const promotionCode = snapshot.promotionCode;
    const couponDeleted = coupon && "deleted" in coupon && coupon.deleted;
    if (!coupon || !promotionCode || couponDeleted) {
      throw createHttpError(400, "Stripe data is missing and cannot be copied into the database");
    }
    const patch = {
      active: promotionCode.active,
      expires_at: promotionCode.expires_at ? new Date(promotionCode.expires_at * 1000) : null,
      usage_limit: promotionCode.max_redemptions ?? null,
      discount_type: getCouponDiscountType(coupon) ?? promo.discount_type,
      discount_value: coupon.percent_off ?? coupon.amount_off ?? promo.discount_value,
      discount_currency: coupon.amount_off ? coupon.currency?.toLowerCase() ?? DEFAULT_PROMO_CURRENCY : null,
      discount_duration_months: coupon.duration === "repeating" ? coupon.duration_in_months ?? null : null,
      sync_status: "needs_sync" as PromoSyncStatus,
      updated_at: new Date(),
    };
    await db.update(promoCodes).set(patch).where(eq(promoCodes.id, promoCodeId));
    await recordPromoChange(db, {
      promoCodeId,
      fieldChanged: "fix_sync_stripe_to_db",
      oldValue: {
        active: promo.active,
        expiresAt: promo.expires_at,
        usageLimit: promo.usage_limit,
        discountType: promo.discount_type,
        discountValue: promo.discount_value,
        discountCurrency: promo.discount_currency,
        durationMonths: promo.discount_duration_months,
      },
      newValue: patch,
      changedBy: actorUserId,
    });
    await verifyPromoCodeWithStripe(db, promoCodeId);
    return getPromoCodeDetail(db, promoCodeId);
  }

  const stripeIds = await repairStripeResourcesFromDb(promo);
  await db.update(promoCodes).set({
    stripe_coupon_id: stripeIds.stripeCouponId,
    stripe_promotion_code_id: stripeIds.stripePromotionCodeId,
    sync_status: "needs_sync",
    updated_at: new Date(),
  }).where(eq(promoCodes.id, promoCodeId));
  await recordPromoChange(db, {
    promoCodeId,
    fieldChanged: "fix_sync_db_to_stripe",
    oldValue: {
      stripeCouponId: promo.stripe_coupon_id,
      stripePromotionCodeId: promo.stripe_promotion_code_id,
      validation,
    },
    newValue: stripeIds,
    changedBy: actorUserId,
  });
  await verifyPromoCodeWithStripe(db, promoCodeId);
  return getPromoCodeDetail(db, promoCodeId);
}

type StripePromoCatalogEntry = {
  price: Stripe.Price;
  productId: string | null;
  productName: string | null;
};

type PromoCatalogTargetIndex = Map<string, PromoTarget[]>;

async function resolveStripeCatalogEntry(stripe: Stripe, id: string): Promise<StripePromoCatalogEntry> {
  const normalizedId = id.trim();
  if (normalizedId.startsWith("prod_")) {
    const product = await stripe.products.retrieve(normalizedId, { expand: ["default_price"] });
    const defaultPrice = product.default_price;
    if (defaultPrice && typeof defaultPrice !== "string" && !("deleted" in defaultPrice)) {
      return {
        price: defaultPrice,
        productId: product.id,
        productName: product.name,
      };
    }

    const prices = await stripe.prices.list({ product: product.id, active: true, limit: 10 });
    const price = prices.data.find((candidate) => typeof candidate.unit_amount === "number");
    if (!price) {
      throw createHttpError(400, "Stripe product does not have an active fixed-amount price");
    }
    return {
      price,
      productId: product.id,
      productName: product.name,
    };
  }

  const price = await stripe.prices.retrieve(normalizedId, { expand: ["product"] });
  const product = price.product;
  return {
    price,
    productId: typeof product === "string" ? product : product.id,
    productName: typeof product === "string" || "deleted" in product ? null : product.name,
  };
}

async function addPriceToPromoTargetIndex(
  stripe: Stripe,
  index: PromoCatalogTargetIndex,
  priceId: string,
  targets: PromoTarget[],
) {
  const setTargets = (key: string) => {
    index.set(key, Array.from(new Set([...(index.get(key) ?? []), ...targets])));
  };
  setTargets(priceId);
  try {
    const price = await stripe.prices.retrieve(priceId, { expand: ["product"] });
    const product = price.product;
    const productId = typeof product === "string" ? product : product.id;
    setTargets(productId);
  } catch {
    // Keep the tester usable even if an optional catalog entry is stale.
  }
}

async function addShopProductsToPromoTargetIndex(
  db: Database,
  stripe: Stripe,
  index: PromoCatalogTargetIndex,
) {
  const products = await db
    .select({
      slug: shopProducts.slug,
      stripePriceId: shopProducts.stripe_price_id,
    })
    .from(shopProducts)
    .where(eq(shopProducts.is_active, true));

  for (const product of products) {
    const target = buildShopPromoTarget(product.slug);
    const priceId = product.stripePriceId?.trim();
    if (!target || !priceId) continue;
    try {
      await addPriceToPromoTargetIndex(stripe, index, priceId, [target]);
    } catch {
      // Ignore optional catalog gaps.
    }
  }
}

async function buildPromoCatalogTargetIndex(db: Database, stripe: Stripe): Promise<PromoCatalogTargetIndex> {
  const index: PromoCatalogTargetIndex = new Map();
  const bookingMappings: Array<{ bookingTypeId: string; sessionType: string; durationMinutes: number | null }> = [
    { bookingTypeId: "qa-session-30", sessionType: "qa_session", durationMinutes: 30 },
    { bookingTypeId: "qa-session-45", sessionType: "qa_session", durationMinutes: 45 },
    { bookingTypeId: "qa-session-60", sessionType: "qa_session", durationMinutes: 60 },
    { bookingTypeId: "focus-session-45", sessionType: "focus", durationMinutes: 45 },
    { bookingTypeId: "mentoring-session-45", sessionType: "mentoring", durationMinutes: 45 },
    { bookingTypeId: "wisdom-mentoring-90", sessionType: "mentoring", durationMinutes: 90 },
    { bookingTypeId: "regeneration-session", sessionType: "regeneration", durationMinutes: null },
    { bookingTypeId: "prime-body-healing-level-1-live", sessionType: "prime_body_healing", durationMinutes: 15 },
    { bookingTypeId: "prime-body-healing-level-1-prerecorded", sessionType: "prime_body_healing", durationMinutes: 0 },
    { bookingTypeId: "prime-body-healing-level-2", sessionType: "prime_body_healing", durationMinutes: 0 },
    { bookingTypeId: "email-session", sessionType: "email_session", durationMinutes: 0 },
    { bookingTypeId: "past-life-akashic-reading", sessionType: "past_life_akashic", durationMinutes: 0 },
  ];

  for (const mapping of bookingMappings) {
    try {
      await addPriceToPromoTargetIndex(
        stripe,
        index,
        getBookingTypeStripePriceId(mapping.bookingTypeId),
        buildTargetsFromBookingSession(mapping.sessionType, mapping.bookingTypeId, mapping.durationMinutes),
      );
    } catch {
      // Missing optional booking catalog entries should not block testing other products.
    }
  }

  for (const tier of ["seeker", "initiate"] as const) {
    for (const billingInterval of ["monthly", "annual"] as const) {
      try {
        await addPriceToPromoTargetIndex(
          stripe,
          index,
          resolveMembershipPriceId(tier, billingInterval).priceId,
          [buildTargetFromMembershipTier(tier)],
        );
      } catch {
        // Ignore optional catalog gaps.
      }
    }
  }

  for (const reportType of ["three_questions", "compatibility", "annual_12_month", "intro", "deep_dive", "initiate"] as ReportProductKey[]) {
    try {
      await addPriceToPromoTargetIndex(
        stripe,
        index,
        getReportStripePriceId(reportType),
        [buildTargetFromReportProduct(reportType)],
      );
    } catch {
      // Ignore optional catalog gaps.
    }
  }

  for (const packageType of ["entry", "seeker", "initiate"] as MentorTrainingPackageType[]) {
    try {
      await addPriceToPromoTargetIndex(
        stripe,
        index,
        getMentorTrainingStripePriceId(packageType),
        [buildTargetFromTrainingPackage(packageType)],
      );
    } catch {
      // Ignore optional catalog gaps.
    }
  }

  for (const serviceId of EXPRESS_SERVICE_IDS) {
    try {
      await addPriceToPromoTargetIndex(
        stripe,
        index,
        expressLivePriceId(serviceId),
        [buildExpressPromoTarget(serviceId)],
      );
    } catch {
      // Ignore optional catalog gaps.
    }
  }

  await addShopProductsToPromoTargetIndex(db, stripe, index);
  return index;
}

export async function quoteExpressPromo(
  db: Database,
  input: { code: string; serviceId: ExpressServiceId; amountCents: number },
): Promise<PromoCodeValidationResponse> {
  const empty = {
    estimatedDiscount: null,
    finalEstimate: null,
    estimatedDiscountCents: null,
    finalEstimateCents: null,
    currency: "CAD" as string | null,
  };
  const promo = await getPromoByCode(db, input.code);
  if (!promo || promo.archived_at || !promo.active) {
    return { valid: false, message: promo ? "This promo code is no longer active" : "Promo code not found", ...empty };
  }
  if (promo.expires_at && promo.expires_at.getTime() <= Date.now()) {
    return { valid: false, message: "This promo code has expired", ...empty };
  }
  if (promo.usage_limit != null && promo.times_used >= promo.usage_limit) {
    return { valid: false, message: "This promo code has reached its usage limit", ...empty };
  }
  const target = buildExpressPromoTarget(input.serviceId);
  const appliesTo = (promo.applies_to as PromoTarget[] | null) ?? null;
  if (appliesTo && !appliesTo.includes(target)) {
    return { valid: false, message: "This code does not apply to this purchase", ...empty };
  }
  if (promo.min_amount_cents != null && input.amountCents < promo.min_amount_cents) {
    return { valid: false, message: "This promo code does not apply to this purchase", ...empty };
  }
  const promoCurrency = getPromoCurrency(promo);
  if (!promoCurrencyMatchesCheckout(promoCurrency, "cad")) {
    return { valid: false, message: `This promo code is only valid for ${(promoCurrency ?? DEFAULT_PROMO_CURRENCY).toUpperCase()} purchases`, ...empty };
  }

  let snapshot: StripePromotionSnapshot;
  try {
    snapshot = await fetchStripePromotionSnapshot(promo);
  } catch {
    throw createHttpError(503, "Unable to verify with Stripe");
  }
  if (!snapshot.promotionCode || !isStripeCoupon(snapshot.coupon) || !snapshot.promotionCode.active) {
    return { valid: false, message: "This promo code is no longer active", ...empty };
  }

  const discountCents = computePromoDiscountCents(input.amountCents, promo.discount_type, promo.discount_value);
  const finalCents = Math.max(0, input.amountCents - discountCents);
  return {
    valid: true,
    code: promo.code,
    promoCodeId: promo.id,
    stripePromotionCodeId: snapshot.promotionCode.id,
    message: promo.discount_type === "fixed_amount"
      ? "Discount applied"
      : `${promo.discount_value}% discount applied`,
    estimatedDiscount: centsToAmount(discountCents),
    finalEstimate: centsToAmount(finalCents),
    estimatedDiscountCents: discountCents,
    finalEstimateCents: finalCents,
    currency: "CAD",
  };
}

export async function testPromoCodeAgainstPrice(db: Database, input: {
  code: string;
  priceId: string;
}): Promise<PromoCodeTestCheckoutResponse> {
  const promo = await getPromoByCode(db, input.code);
  const promoCode = normalizePromoCode(input.code);
  if (!promo) {
    return {
      pass: false,
      promoCode,
      priceAmount: null,
      discountAmount: null,
      finalAmount: null,
      currency: null,
      message: "Promo code not found",
    };
  }

  const stripe = getStripe();
  const catalogEntry = await resolveStripeCatalogEntry(stripe, input.priceId);
  const price = catalogEntry.price;
  const priceAmount = price.unit_amount;
  const currency = price.currency?.toLowerCase() ?? null;
  if (typeof priceAmount !== "number" || !currency) {
    return {
      pass: false,
      promoCode: promo.code,
      priceAmount: null,
      discountAmount: null,
      finalAmount: null,
      currency,
      message: "Stripe price does not expose a fixed unit amount",
    };
  }

  const appliesTo = (promo.applies_to as PromoTarget[] | null) ?? null;
  if (appliesTo?.length) {
    const targetIndex = await buildPromoCatalogTargetIndex(db, stripe);
    const priceTargets = [
      ...(targetIndex.get(price.id) ?? []),
      ...(catalogEntry.productId ? targetIndex.get(catalogEntry.productId) ?? [] : []),
    ];
    const matchesTarget = priceTargets.some((target) => appliesTo.includes(target));
    if (!matchesTarget) {
      return {
        pass: false,
        promoCode: promo.code,
        priceAmount,
        discountAmount: null,
        finalAmount: priceAmount,
        currency,
        message: catalogEntry.productName
          ? `This promo code does not apply to ${catalogEntry.productName}`
          : "This promo code does not apply to this Stripe product",
      };
    }
  }

  const promoCurrency = getPromoCurrency(promo);
  if (!promoCurrencyMatchesCheckout(promoCurrency, currency)) {
    return {
      pass: false,
      promoCode: promo.code,
      priceAmount,
      discountAmount: null,
      finalAmount: priceAmount,
      currency,
      message: `Promo currency ${(promoCurrency ?? DEFAULT_PROMO_CURRENCY).toUpperCase()} does not match price currency ${currency.toUpperCase()}`,
    };
  }

  const snapshot = await fetchStripePromotionSnapshot(promo);
  if (!snapshot.promotionCode || !isStripeCoupon(snapshot.coupon)) {
    return {
      pass: false,
      promoCode: promo.code,
      priceAmount,
      discountAmount: null,
      finalAmount: priceAmount,
      currency,
      message: "Promo code rejected by Stripe: coupon or promotion code is missing",
    };
  }
  if (!snapshot.promotionCode.active) {
    return {
      pass: false,
      promoCode: promo.code,
      priceAmount,
      discountAmount: null,
      finalAmount: priceAmount,
      currency,
      message: "Promo code rejected by Stripe: promotion code is inactive",
    };
  }

  const discountValidation = couponMatchesPromoDiscount(snapshot.coupon, promo);
  if (!discountValidation.discountMatch) {
    return {
      pass: false,
      promoCode: promo.code,
      priceAmount,
      discountAmount: null,
      finalAmount: priceAmount,
      currency,
      message: "Promo code rejected by Stripe: local discount definition does not match Stripe",
    };
  }

  const discountAmount = computePromoDiscountCents(priceAmount, promo.discount_type, promo.discount_value);
  const finalAmount = Math.max(0, priceAmount - discountAmount);
  const formattedDiscountAmount = new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(discountAmount / 100);
  const message = promo.discount_type === "fixed_amount"
    ? `${formattedDiscountAmount} ${currency.toUpperCase()} discount applied successfully`
    : `${promo.discount_value}% discount applied successfully`;

  return {
    pass: true,
    promoCode: promo.code,
    priceAmount,
    discountAmount,
    finalAmount,
    currency,
    message,
  };
}

export async function recordPromoUsage(
  db: Database,
  input: {
    paymentId: string;
    promoCodeId: string;
  },
) {
  const inserted = await db.execute(sql`
    INSERT INTO promo_code_usages (id, promo_code_id, payment_id, created_at)
    VALUES (gen_random_uuid(), ${input.promoCodeId}::uuid, ${input.paymentId}::uuid, now())
    ON CONFLICT (promo_code_id, payment_id) DO NOTHING
    RETURNING id
  `);

  const created = Array.isArray(inserted.rows) && inserted.rows.length > 0;
  if (!created) {
    return false;
  }

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(promoCodeUsages)
    .where(eq(promoCodeUsages.promo_code_id, input.promoCodeId));

  await db.update(promoCodes).set({
    times_used: count,
    updated_at: new Date(),
  }).where(eq(promoCodes.id, input.promoCodeId));
  return true;
}

import { eq } from "drizzle-orm";
import {
  bookings,
  bookingTypes,
  mentorTrainingOrders,
  reports,
  shopEntitlements,
  shopProducts,
  type Database,
} from "@wisdom/db";
import {
  CANONICAL_SESSION_OFFERINGS,
  getOnDemandWebinarById,
  getReportProduct,
  resolveReportProductKey,
} from "@wisdom/utils";
import { resolveStripeProductNaming } from "../stripe/stripeProductNamingService.js";

const GENERIC_ORDER_LABELS = new Set([
  "report",
  "session",
  "subscription",
  "shop",
  "webinar",
  "course",
  "booking",
  "order",
  "mentor_training",
  "mentor training",
  "mentoring_circle",
  "on_demand_webinar",
  "regeneration_offer",
  "regeneration_subscription",
  "unknown product",
  "prime mentor order",
]);

export function isGenericOrderLabel(value: string | null | undefined) {
  const normalized = value?.trim().toLowerCase() ?? "";
  return !normalized || GENERIC_ORDER_LABELS.has(normalized);
}

function readMetadataString(metadata: Record<string, unknown> | null | undefined, keys: string[]) {
  if (!metadata) return null;
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

function readMetadataNumber(metadata: Record<string, unknown> | null | undefined, keys: string[]) {
  if (!metadata) return null;
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return Math.round(value);
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.round(parsed);
      }
    }
  }
  return null;
}

function sessionOfferingLabel(bookingTypeId: string | null | undefined) {
  const offering = bookingTypeId
    ? CANONICAL_SESSION_OFFERINGS.find((item) => item.bookingTypeId === bookingTypeId)
    : null;
  if (!offering) return null;
  if (
    (offering.sessionType === "qa_session" || offering.sessionType === "mentoring")
    && offering.durationMinutes
  ) {
    return `${offering.durationMinutes} Minute ${offering.displayName}`;
  }
  return offering.displayName;
}

export function formatBookingOrderLabel(
  bookingTypeName: string | null | undefined,
  durationMinutes?: number | null,
  sessionType?: string | null,
) {
  const name = bookingTypeName?.trim() || "";
  const duration = typeof durationMinutes === "number" && durationMinutes > 0
    ? Math.round(durationMinutes)
    : null;
  if (
    duration
    && (sessionType === "qa_session" || sessionType === "mentoring" || sessionType === "focus")
    && name
    && !/\d+\s*minute/i.test(name)
  ) {
    return `${duration} Minute ${name}`;
  }
  return name || "Prime Mentor booking";
}

export function resolveOrderProductLabel(input: {
  product?: string | null;
  entityType?: string | null;
  metadata?: Record<string, unknown> | null;
  bookingTypeId?: string | null;
  bookingTypeName?: string | null;
  durationMinutes?: number | null;
  sessionType?: string | null;
  reportType?: string | null;
  eventTitle?: string | null;
  webinarId?: string | null;
}): string {
  const metadataName = readMetadataString(input.metadata, [
    "product_name",
    "stripeProductName",
    "stripe_product_name",
    "event_name",
  ]);
  if (metadataName && !isGenericOrderLabel(metadataName)) {
    return metadataName;
  }

  const reportKey = resolveReportProductKey(
    input.reportType
      ?? readMetadataString(input.metadata, ["reportType", "report_type"])
      ?? (input.entityType === "report" ? readMetadataString(input.metadata, ["tier"]) : null),
  );
  if (reportKey) {
    return getReportProduct(reportKey).displayName;
  }

  const bookingTypeId = input.bookingTypeId
    ?? readMetadataString(input.metadata, ["bookingTypeId", "booking_type_id"]);
  const offeringLabel = sessionOfferingLabel(bookingTypeId);
  if (offeringLabel) {
    return offeringLabel;
  }

  const sessionType = input.sessionType
    ?? readMetadataString(input.metadata, ["sessionType", "session_type"]);
  const durationMinutes = input.durationMinutes
    ?? readMetadataNumber(input.metadata, ["duration", "durationMinutes", "duration_minutes"]);
  if (sessionType && !isGenericOrderLabel(sessionType)) {
    return resolveStripeProductNaming({
      type: "session",
      sessionType,
      durationMinutes,
      fallbackName: input.bookingTypeName,
    }).productName;
  }

  const webinarId = input.webinarId
    ?? readMetadataString(input.metadata, ["webinarId", "webinar_id"]);
  const onDemand = webinarId ? getOnDemandWebinarById(webinarId) : null;
  if (onDemand?.title) {
    return `${onDemand.title} (On Demand)`;
  }

  if (input.eventTitle && !isGenericOrderLabel(input.eventTitle)) {
    return input.eventTitle.trim();
  }

  const bookingLabel = formatBookingOrderLabel(
    input.bookingTypeName,
    durationMinutes,
    sessionType,
  );
  if (bookingLabel && !isGenericOrderLabel(bookingLabel) && bookingLabel !== "Prime Mentor booking") {
    return bookingLabel;
  }

  if (input.entityType === "subscription") {
    const tier = readMetadataString(input.metadata, ["tier"]);
    return resolveStripeProductNaming({
      type: "subscription",
      subscriptionType: "membership",
      tier,
    }).productName;
  }

  if (input.entityType === "course") {
    return "The Resonant Dowsing Course";
  }

  if (input.product && !isGenericOrderLabel(input.product)) {
    return input.product.trim();
  }

  return "Prime Mentor order";
}

export async function resolvePaidOrderProductLabel(
  db: Pick<Database, "select">,
  input: {
    product?: string | null;
    entityType?: string | null;
    entityId?: string | null;
    bookingId?: string | null;
    metadata?: Record<string, unknown> | null;
  },
): Promise<string> {
  const fromInput = resolveOrderProductLabel(input);
  if (fromInput !== "Prime Mentor order") {
    return fromInput;
  }

  if (input.entityType === "report" && input.entityId) {
    const [report] = await db
      .select({ interpretationTier: reports.interpretation_tier })
      .from(reports)
      .where(eq(reports.id, input.entityId))
      .limit(1);
    const reportLabel = resolveOrderProductLabel({
      entityType: "report",
      reportType: report?.interpretationTier,
    });
    if (reportLabel !== "Prime Mentor order") {
      return reportLabel;
    }
  }

  const bookingId = input.bookingId
    ?? (input.entityType === "session" || input.entityType === "mentoring_circle" || input.entityType === "webinar"
      ? input.entityId
      : null);
  if (bookingId) {
    const [booking] = await db
      .select({
        bookingTypeId: bookings.booking_type_id,
        bookingTypeName: bookingTypes.name,
        sessionType: bookingTypes.session_type,
        durationMinutes: bookingTypes.duration_minutes,
      })
      .from(bookings)
      .innerJoin(bookingTypes, eq(bookings.booking_type_id, bookingTypes.id))
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (booking) {
      return resolveOrderProductLabel({
        bookingTypeId: booking.bookingTypeId,
        bookingTypeName: booking.bookingTypeName,
        sessionType: booking.sessionType,
        durationMinutes: booking.durationMinutes,
        eventTitle: booking.bookingTypeName,
      });
    }
  }

  if (input.entityType === "shop" && input.entityId) {
    const [product] = await db
      .select({ name: shopProducts.name })
      .from(shopEntitlements)
      .innerJoin(shopProducts, eq(shopEntitlements.product_id, shopProducts.id))
      .where(eq(shopEntitlements.id, input.entityId))
      .limit(1);
    if (product?.name?.trim()) {
      return product.name.trim();
    }
  }

  if (input.entityType === "mentor_training" && input.entityId) {
    const [order] = await db
      .select({ packageType: mentorTrainingOrders.package_type })
      .from(mentorTrainingOrders)
      .where(eq(mentorTrainingOrders.id, input.entityId))
      .limit(1);
    if (order?.packageType) {
      return resolveStripeProductNaming({
        type: "mentor_training",
        packageType: order.packageType,
      }).productName;
    }
  }

  if (input.entityType === "on_demand_webinar") {
    const webinarId = readMetadataString(input.metadata, ["webinarId", "webinar_id"]) ?? input.entityId;
    const onDemand = webinarId ? getOnDemandWebinarById(webinarId) : null;
    if (onDemand?.title) {
      return `${onDemand.title} (On Demand)`;
    }
  }

  return fromInput;
}

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { bookings, mentoringCircleRegistrations, payments, webinarRecordingEntitlements, type Database } from "@wisdom/db";
import {
  ADRONIS_WEBINAR_BOOKING_TYPE_ID,
  ADRONIS_WEBINAR_THANK_YOU_PATH,
  formatAdronisWebinarPrice,
  getAdronisWebinarPublicCatalog,
  getPublishedOnDemandWebinarForLiveEvent,
  getHigherSelfIntensivePublicCatalog,
  getStarInitiationWebinarPublicCatalog,
} from "@wisdom/utils";
import { createHttpError } from "./booking/errors.js";
import {
  ADRONIS_WEBINAR_EVENT,
  HIGHER_SELF_INTENSIVE_EVENT,
  STAR_INITIATION_WEBINAR_EVENT,
  getWebinarEventById,
  isWebinarRegistrationOpen,
  listWebinarEvents,
  resolveWebinarZoomRegistrationUrl,
  type WebinarEventDefinition,
} from "../config/webinarEvents.js";

export const WEBINAR_EVENT_BOOKING_TYPE_ID = ADRONIS_WEBINAR_BOOKING_TYPE_ID;

export type WebinarPurchaseStatus = "not_started" | "pending_payment" | "confirmed";
export type WebinarAccessStatus = "locked" | "pending_payment" | "confirmed";

export interface WebinarPublicCatalog {
  eventId: string;
  eventKey: string;
  title: string;
  presenter: string;
  description: string;
  featureBullets: string[];
  startsAt: string;
  registrationClosesAt: string;
  displayDate: string;
  displayTime: string;
  timezone: string;
  priceCents: number;
  currency: string;
  displayPrice: string;
  posterPath: string;
  posterAlt: string;
  checkoutPath: string;
  thankYouPath: string;
  registrationOpen: boolean;
  maxAttendees?: number | null;
  seatsTaken?: number | null;
  seatsRemaining?: number | null;
  soldOut?: boolean;
}

const SEAT_HOLDING_STATUSES = ["paid", "scheduled", "completed", "pending_payment"] as const;

export interface WebinarEventState extends WebinarPublicCatalog {
  bookingId: string | null;
  paymentId: string | null;
  paymentStatus: string | null;
  purchaseStatus: WebinarPurchaseStatus;
  accessStatus: WebinarAccessStatus;
  joinEligible: boolean;
  registered: boolean;
  zoomRegistrationUrl: string | null;
}

type RegistrationRow = typeof mentoringCircleRegistrations.$inferSelect;

export interface WebinarBookingAccessRow {
  bookingId: string;
  eventKey: string | null;
  status: string;
  joinUrl: string | null;
  paymentId: string | null;
  paymentStatus: string | null;
}

const CONFIRMED_BOOKING_STATUSES = new Set(["paid", "scheduled", "completed"]);

export function getWebinarEventOrThrow(eventId?: string | null): WebinarEventDefinition {
  const event = getWebinarEventById(eventId) ?? (eventId ? null : ADRONIS_WEBINAR_EVENT);
  if (!event) {
    throw createHttpError(404, "Webinar event not found");
  }
  return event;
}

export function toPublicWebinarCatalog(
  event: WebinarEventDefinition,
  now = new Date(),
  capacity?: { seatsTaken?: number | null } | null,
): WebinarPublicCatalog {
  const base = event.eventId === ADRONIS_WEBINAR_EVENT.eventId
    ? getAdronisWebinarPublicCatalog(now)
    : event.eventId === STAR_INITIATION_WEBINAR_EVENT.eventId
      ? getStarInitiationWebinarPublicCatalog(now)
      : event.eventId === HIGHER_SELF_INTENSIVE_EVENT.eventId
        ? getHigherSelfIntensivePublicCatalog(now)
      : {
        eventId: event.eventId,
        eventKey: event.eventKey,
        title: event.eventTitle,
        presenter: event.presenter,
        description: event.description,
        featureBullets: event.featureBullets,
        startsAt: event.eventStartAt,
        registrationClosesAt: event.registrationClosesAt,
        displayDate: event.displayDate,
        displayTime: event.displayTime,
        timezone: event.timezone,
        priceCents: event.priceCents,
        currency: event.currency,
        displayPrice: formatAdronisWebinarPrice(event.priceCents, event.currency),
        posterPath: event.posterPath,
        posterAlt: event.posterAlt,
        checkoutPath: `/webinars/${event.eventId}`,
        thankYouPath: event.thankYouPath,
        registrationOpen: isWebinarRegistrationOpen(event, now),
      };

  const maxAttendees = event.maxAttendees ?? null;
  const seatsTaken = typeof capacity?.seatsTaken === "number" ? capacity.seatsTaken : null;
  const capacitySoldOut = maxAttendees != null && seatsTaken != null ? seatsTaken >= maxAttendees : false;
  const declaredSoldOut = "soldOut" in base && base.soldOut === true;
  const soldOut = declaredSoldOut || capacitySoldOut;
  const seatsRemaining = soldOut
    ? 0
    : maxAttendees != null && seatsTaken != null
      ? Math.max(0, maxAttendees - seatsTaken)
      : null;
  const registrationOpen = Boolean(base.registrationOpen) && !soldOut;

  return {
    ...base,
    registrationOpen,
    maxAttendees,
    seatsTaken,
    seatsRemaining,
    soldOut,
  };
}

export async function countWebinarSeatHolds(db: Database, eventKey: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(bookings)
    .where(and(
      eq(bookings.event_key, eventKey),
      inArray(bookings.status, [...SEAT_HOLDING_STATUSES]),
    ));
  return row?.count ?? 0;
}

export async function getWebinarCapacity(db: Database, event: WebinarEventDefinition) {
  if (!event.maxAttendees) {
    return { maxAttendees: null, seatsTaken: null, seatsRemaining: null, soldOut: false };
  }
  const seatsTaken = await countWebinarSeatHolds(db, event.eventKey);
  const seatsRemaining = Math.max(0, event.maxAttendees - seatsTaken);
  return {
    maxAttendees: event.maxAttendees,
    seatsTaken,
    seatsRemaining,
    soldOut: seatsTaken >= event.maxAttendees,
  };
}

export async function assertWebinarHasCapacity(
  db: Database,
  event: WebinarEventDefinition,
  options?: { excludeUserId?: string | null },
) {
  if (!event.maxAttendees) return;
  const seatsTaken = await countWebinarSeatHolds(db, event.eventKey);
  if (seatsTaken < event.maxAttendees) return;

  if (options?.excludeUserId) {
    const existing = await getLatestWebinarBookingAccessRow(db, {
      userId: options.excludeUserId,
      eventKey: event.eventKey,
      bookingTypeId: event.bookingTypeId,
    });
    if (existing && SEAT_HOLDING_STATUSES.includes(existing.status as typeof SEAT_HOLDING_STATUSES[number])) {
      return;
    }
  }

  throw createHttpError(409, "This webinar is sold out. Maximum attendance of 20 has been reached.");
}

export async function listPublicWebinarCatalog(db: Database, now = new Date()) {
  const events = listWebinarEvents().filter((event) => event.active && isWebinarRegistrationOpen(event, now));
  return Promise.all(events.map(async (event) => {
    const seatsTaken = event.maxAttendees ? await countWebinarSeatHolds(db, event.eventKey) : null;
    return toPublicWebinarCatalog(event, now, { seatsTaken });
  })).then((catalog) => catalog.filter((entry) => entry.registrationOpen));
}

export function buildWebinarEventState(
  event: WebinarEventDefinition,
  booking: WebinarBookingAccessRow | null,
  registration: RegistrationRow | null,
  now = new Date(),
): WebinarEventState {
  const confirmed = booking ? CONFIRMED_BOOKING_STATUSES.has(booking.status) : false;
  const pending = booking?.status === "pending_payment" || booking?.paymentStatus === "pending";
  const joinEligible = confirmed;

  return {
    ...toPublicWebinarCatalog(event, now),
    bookingId: booking?.bookingId ?? null,
    paymentId: booking?.paymentId ?? null,
    paymentStatus: booking?.paymentStatus ?? null,
    purchaseStatus: confirmed ? "confirmed" : pending ? "pending_payment" : "not_started",
    accessStatus: confirmed ? "confirmed" : pending ? "pending_payment" : "locked",
    joinEligible,
    registered: confirmed,
    zoomRegistrationUrl: joinEligible ? (registration?.join_url ?? booking?.joinUrl ?? resolveWebinarZoomRegistrationUrl(event)) : null,
  };
}

async function getExistingRegistration(db: Database, userId: string, eventKey: string) {
  const [row] = await db
    .select()
    .from(mentoringCircleRegistrations)
    .where(and(
      eq(mentoringCircleRegistrations.user_id, userId),
      eq(mentoringCircleRegistrations.event_key, eventKey),
    ))
    .limit(1);
  return row ?? null;
}

export async function getLatestWebinarBookingAccessRow(
  db: Database,
  input: { userId: string; eventKey: string; bookingTypeId: string },
): Promise<WebinarBookingAccessRow | null> {
  const [row] = await db
    .select({
      bookingId: bookings.id,
      eventKey: bookings.event_key,
      status: bookings.status,
      joinUrl: bookings.join_url,
      paymentId: payments.id,
      paymentStatus: payments.status,
    })
    .from(bookings)
    .leftJoin(payments, eq(payments.booking_id, bookings.id))
    .where(and(
      eq(bookings.user_id, input.userId),
      eq(bookings.booking_type_id, input.bookingTypeId),
      eq(bookings.event_key, input.eventKey),
    ))
    .orderBy(desc(bookings.created_at), desc(payments.created_at))
    .limit(1);

  return row ?? null;
}

async function buildStateForEvent(
  db: Database,
  input: { userId: string; event: WebinarEventDefinition; now?: Date },
): Promise<WebinarEventState> {
  const booking = await getLatestWebinarBookingAccessRow(db, {
    userId: input.userId,
    eventKey: input.event.eventKey,
    bookingTypeId: input.event.bookingTypeId,
  });
  let registration = await getExistingRegistration(db, input.userId, input.event.eventKey);
  if (booking && CONFIRMED_BOOKING_STATUSES.has(booking.status) && !registration) {
    registration = await upsertWebinarRegistrationProjection(db, { bookingId: booking.bookingId });
  }

  return buildWebinarEventState(input.event, booking, registration, input.now);
}

export async function upsertWebinarRegistrationProjection(
  db: Database,
  input: { bookingId: string },
): Promise<RegistrationRow> {
  const [booking] = await db
    .select({
      bookingId: bookings.id,
      userId: bookings.user_id,
      eventKey: bookings.event_key,
      status: bookings.status,
      joinUrl: bookings.join_url,
    })
    .from(bookings)
    .where(eq(bookings.id, input.bookingId))
    .limit(1);

  if (!booking) {
    throw createHttpError(404, "Webinar booking not found");
  }

  const event = getWebinarEventOrThrow(booking.eventKey);
  if (!CONFIRMED_BOOKING_STATUSES.has(booking.status)) {
    throw createHttpError(400, "Webinar access is not confirmed");
  }

  const [upserted] = await db
    .insert(mentoringCircleRegistrations)
    .values({
      user_id: booking.userId,
      event_key: event.eventKey,
      event_title: event.eventTitle,
      event_start_at: new Date(event.eventStartAt),
      timezone: event.timezone,
      status: "registered",
      join_url: booking.joinUrl ?? resolveWebinarZoomRegistrationUrl(event),
    })
    .onConflictDoUpdate({
      target: [mentoringCircleRegistrations.user_id, mentoringCircleRegistrations.event_key],
      set: {
        event_title: event.eventTitle,
        event_start_at: new Date(event.eventStartAt),
        timezone: event.timezone,
        status: "registered",
        join_url: booking.joinUrl ?? resolveWebinarZoomRegistrationUrl(event),
        updated_at: new Date(),
      },
    })
    .returning();

  if (!upserted) {
    throw createHttpError(500, "Webinar registration could not be written");
  }

  return upserted;
}

export async function getWebinarStateForUser(
  db: Database,
  userId: string,
  eventId?: string | null,
): Promise<WebinarEventState> {
  const event = getWebinarEventOrThrow(eventId);
  return buildStateForEvent(db, { userId, event });
}

export async function listPurchasedLiveWebinars(db: Database, userId: string) {
  const cards = [];
  for (const event of listWebinarEvents()) {
    const state = await getWebinarStateForUser(db, userId, event.eventId);
    if (!state.joinEligible) continue;
    const published = getPublishedOnDemandWebinarForLiveEvent(event.eventId);
    const recordingReady = published?.published === true;
    cards.push({
      eventId: event.eventId,
      title: event.eventTitle,
      presenter: event.presenter,
      displayDate: event.displayDate,
      displayTime: event.displayTime,
      posterPath: event.posterPath,
      posterAlt: event.posterAlt,
      kind: "live_webinar" as const,
      purchaseStatus: "purchased" as const,
      zoomRegistrationUrl: state.zoomRegistrationUrl,
      recordingStatus: recordingReady
        ? "ready" as const
        : event.grantsComplimentaryRecording
          ? "coming_soon" as const
          : "not_included" as const,
      playerPath: recordingReady && published ? published.playerPath : null,
    });
  }
  return cards;
}

export async function getWebinarAccessForUser(
  db: Database,
  userId: string,
  eventId?: string | null,
): Promise<WebinarEventState> {
  const state = await getWebinarStateForUser(db, userId, eventId);
  if (!state.joinEligible || !state.zoomRegistrationUrl) {
    throw createHttpError(403, "Webinar access requires a verified purchase.");
  }
  return state;
}

export async function grantComplimentaryWebinarRecording(
  db: Database,
  input: {
    userId: string;
    webinarId: string;
    stripeCheckoutSessionId?: string | null;
    stripePaymentIntentId?: string | null;
    stripePriceId?: string | null;
    amountCents?: number | null;
    currency?: string | null;
    paymentId?: string | null;
  },
) {
  const [existing] = await db
    .select()
    .from(webinarRecordingEntitlements)
    .where(and(
      eq(webinarRecordingEntitlements.user_id, input.userId),
      eq(webinarRecordingEntitlements.webinar_id, input.webinarId),
    ))
    .limit(1);
  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(webinarRecordingEntitlements)
    .values({
      user_id: input.userId,
      webinar_id: input.webinarId,
      stripe_checkout_session_id: input.stripeCheckoutSessionId ?? null,
      stripe_payment_intent_id: input.stripePaymentIntentId ?? null,
      stripe_price_id: input.stripePriceId ?? null,
      amount_cents: input.amountCents ?? null,
      currency: input.currency ?? null,
      grant_source: "stripe_checkout",
      purchased_at: new Date(),
      payment_id: input.paymentId ?? null,
    })
    .onConflictDoNothing({
      target: [webinarRecordingEntitlements.user_id, webinarRecordingEntitlements.webinar_id],
    })
    .returning();

  return created ?? existing ?? null;
}

export function getWebinarThankYouPath(eventId?: string | null) {
  const event = getWebinarEventOrThrow(eventId);
  return event.thankYouPath || ADRONIS_WEBINAR_THANK_YOU_PATH;
}

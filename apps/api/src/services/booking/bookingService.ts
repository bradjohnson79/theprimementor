import { and, desc, eq, sql } from "drizzle-orm";
import { bookings, bookingTypes, users, type Database } from "@wisdom/db";
import { getActiveSessionOfferingByBookingTypeId, logger } from "@wisdom/utils";
import { getBookingTypeForSessionTypeOrThrow, getBookingTypeOrThrow } from "./bookingTypesService.js";
import { createHttpError } from "./errors.js";
import {
  sendAdminNewBookingNotification,
  sendBookingCancelledNotification,
  sendBookingConfirmedNotification,
  sendBookingCreatedNotification,
} from "./notificationService.js";
import { formatBookingOrderLabel } from "../notifications/orderProductLabel.js";
import {
  createPaymentRecordForBooking,
  createPaymentRecordForEntity,
  getReusablePaymentForEntity,
  getReusablePaymentForBooking,
} from "../payments/paymentsService.js";
import {
  addMinutes,
  assertValidTimeZone,
  getDateStringInTimeZone,
  getUtcForLocalTime,
  getWeekdayNumber,
  toUtcIso,
} from "./timezoneService.js";
import {
  BOOKING_AVAILABILITY_DAYS,
  BOOKING_AVAILABILITY_SLOTS,
  FOCUS_TOPICS,
  MENTORING_GOALS,
  createEmptyBookingAvailability,
  type BookingHealthFocusArea,
  type BookingManifestationEnhancement,
  isBookingSessionType,
  type BookingAvailability,
  type BookingAvailabilityDay,
  sessionTypeRequiresAvailabilitySelection,
  sessionTypeRequiresSchedule,
  bookingRequiresNatalFields,
  bookingRequiresPhone,
  normalizeHealingAreas,
  validatePrimeBodyHealingIntake,
  validateEmailSessionIntake,
  validatePastLifeAkashicIntake,
  isOfflineQuestionRecipient,
  isPrimeBodyHealingDeliveryFormat,
  isStarInitiationMeetingMethod,
  type BookingClientGender,
  type BookingClientImage,
  type BookingIntakePayload,
  type BookingSessionType,
  type BookingStatus,
} from "./bookingConstants.js";
import { claimBookingIntakeImage } from "./intakeImageService.js";
import { normalizeStructuredBirthplace } from "../intake/placeSelection.js";
import {
  MENTORING_CIRCLE_BOOKING_TYPE_ID,
  getMentoringCircleEventOrThrow,
} from "../mentoringCircleService.js";
import { resolveWebinarZoomRegistrationUrl } from "../../config/webinarEvents.js";
import {
  getWebinarEventOrThrow,
} from "../webinarEventService.js";

interface BookingRow {
  id: string;
  userId: string;
  archived: boolean;
  userEmail?: string;
  userRole?: string;
  bookingTypeId: string;
  bookingTypeName: string;
  sessionType: BookingSessionType;
  eventKey?: string | null;
  durationMinutes: number;
  priceCents: number;
  currency: string;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  startTimeUtc: Date | null;
  endTimeUtc: Date | null;
  timezone: string;
  status: BookingStatus;
  availability: unknown;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  birthTime: string;
  birthPlace: string | null;
  birthPlaceName: string | null;
  birthLat: number | null;
  birthLng: number | null;
  birthTimezone: string | null;
  consentGiven: boolean;
  intake: unknown;
  intakeSnapshot: unknown;
  joinUrl: string | null;
  startUrl: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface BookingSummary {
  id: string;
  user_id: string;
  archived: boolean;
  session_type: BookingSessionType;
  event_key?: string | null;
  start_time_utc: string | null;
  end_time_utc: string | null;
  timezone: string;
  status: BookingStatus;
  availability: BookingAvailability | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  birth_date: string | null;
  birth_time: string;
  birth_place: string | null;
  birth_place_name: string | null;
  birth_lat: number | null;
  birth_lng: number | null;
  birth_timezone: string | null;
  consent_given: boolean;
  intake: BookingIntakePayload | null;
  intake_snapshot: Record<string, unknown> | null;
  join_url: string | null;
  start_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string | null;
  can_cancel: boolean;
  booking_type: {
    id: string;
    name: string;
    session_type: BookingSessionType;
    duration_minutes: number;
    price_cents: number;
    currency: string;
    buffer_before_minutes: number;
    buffer_after_minutes: number;
  };
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

export interface CreateBookingInput {
  actorUserId: string;
  actorRole: string;
  bookingTypeId?: string;
  sessionType?: string;
  availability?: unknown;
  timezone?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  gender?: string;
  birthDate?: string;
  birthTime?: string;
  birthPlace?: string;
  birthPlaceName?: string;
  birthLat?: number;
  birthLng?: number;
  birthTimezone?: string;
  timezoneSource?: "user" | "suggested" | "fallback";
  consentGiven?: boolean;
  intake?: unknown;
  notes?: string;
  userId?: string;
  deferPaymentRecord?: boolean;
  now?: Date;
}

export interface ConfirmBookingAvailabilityInput {
  bookingId: string;
  actorUserId: string;
  actorRole: string;
  availabilityDay: string;
  availabilityTime: string;
  now?: Date;
}

interface BookingIntakeSnapshot {
  bookingTypeId: string;
  sessionType: BookingSessionType;
  sessionDurationMinutes: number;
  priceSnapshotCents: number;
  priceSnapshotCurrency: string;
  price_snapshot_cents: number;
  price_snapshot_currency: string;
  sessionTier: "entry" | null;
  upgradeEligible: boolean;
  upgradeTarget: Array<"mentoring">;
  timezone: string;
  availability: BookingAvailability | null;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  gender: BookingClientGender | null;
  birthDate: string | null;
  birthTime: string;
  birthPlace: string | null;
  birthPlaceName: string | null;
  birthLat: number | null;
  birthLng: number | null;
  birthTimezone: string | null;
  timezoneSource: "user" | "suggested" | "fallback";
  consentGiven: boolean;
  intake: BookingIntakePayload;
  notes: string | null;
}

function getSessionMetadataTags(sessionType: BookingSessionType) {
  if (sessionType === "qa_session") {
    return {
      sessionTier: "entry" as const,
      upgradeEligible: true,
      upgradeTarget: ["mentoring"] as Array<"mentoring">,
    };
  }

  return {
    sessionTier: null,
    upgradeEligible: false,
    upgradeTarget: [] as Array<"mentoring">,
  };
}

function getEnforcedSessionDurationMinutes(_sessionType: BookingSessionType, durationMinutes: number) {
  return durationMinutes;
}

function serializeBooking(row: BookingRow, now: Date): BookingSummary {
  const intake = parseStoredIntake(row.intake);
  const intakeSnapshot = parseObject(row.intakeSnapshot);
  const canCancel = row.status !== "cancelled"
    && row.status !== "completed"
    && (row.startTimeUtc ? row.startTimeUtc > now : true);

  return {
    id: row.id,
    user_id: row.userId,
    archived: row.archived,
    session_type: row.sessionType,
    event_key: row.eventKey ?? null,
    start_time_utc: toUtcIso(row.startTimeUtc),
    end_time_utc: toUtcIso(row.endTimeUtc),
    timezone: row.timezone,
    status: row.status,
    availability: parseStoredAvailability(row.availability),
    full_name: row.fullName,
    email: row.email,
    phone: row.phone,
    birth_date: row.birthDate,
    birth_time: row.birthTime,
    birth_place: row.birthPlace,
    birth_place_name: row.birthPlaceName,
    birth_lat: row.birthLat,
    birth_lng: row.birthLng,
    birth_timezone: row.birthTimezone,
    consent_given: row.consentGiven,
    intake,
    intake_snapshot: intakeSnapshot,
    join_url: row.joinUrl,
    start_url: row.startUrl,
    notes: row.notes,
    created_at: row.createdAt.toISOString(),
    updated_at: toUtcIso(row.updatedAt),
    can_cancel: canCancel,
    booking_type: {
      id: row.bookingTypeId,
      name: row.bookingTypeName,
      session_type: row.sessionType,
      duration_minutes: row.durationMinutes,
      price_cents: row.priceCents,
      currency: row.currency,
      buffer_before_minutes: row.bufferBeforeMinutes,
      buffer_after_minutes: row.bufferAfterMinutes,
    },
    user: row.userEmail && row.userRole
      ? {
          id: row.userId,
          email: row.userEmail,
          role: row.userRole,
        }
      : undefined,
  };
}

async function getBookingSummaryById(db: Database, bookingId: string): Promise<BookingRow | null> {
  const [row] = await db
    .select({
      id: bookings.id,
      userId: bookings.user_id,
      archived: bookings.archived,
      userEmail: users.email,
      userRole: users.role,
      bookingTypeId: bookingTypes.id,
      bookingTypeName: bookingTypes.name,
      sessionType: bookings.session_type,
      eventKey: bookings.event_key,
      durationMinutes: bookingTypes.duration_minutes,
      priceCents: bookingTypes.price_cents,
      currency: bookingTypes.currency,
      bufferBeforeMinutes: bookingTypes.buffer_before_minutes,
      bufferAfterMinutes: bookingTypes.buffer_after_minutes,
      startTimeUtc: bookings.start_time_utc,
      endTimeUtc: bookings.end_time_utc,
      timezone: bookings.timezone,
      status: bookings.status,
      availability: bookings.availability,
      fullName: bookings.full_name,
      email: bookings.email,
      phone: bookings.phone,
      birthDate: bookings.birth_date,
      birthTime: bookings.birth_time,
      birthPlace: bookings.birth_place,
      birthPlaceName: bookings.birth_place_name,
      birthLat: bookings.birth_lat,
      birthLng: bookings.birth_lng,
      birthTimezone: bookings.birth_timezone,
      consentGiven: bookings.consent_given,
      intake: bookings.intake,
      intakeSnapshot: bookings.intake_snapshot,
      joinUrl: bookings.join_url,
      startUrl: bookings.start_url,
      notes: bookings.notes,
      createdAt: bookings.created_at,
      updatedAt: bookings.updated_at,
    })
    .from(bookings)
    .innerJoin(bookingTypes, eq(bookings.booking_type_id, bookingTypes.id))
    .innerJoin(users, eq(bookings.user_id, users.id))
    .where(eq(bookings.id, bookingId))
    .limit(1);

  return row ?? null;
}

function normalizeNotes(notes?: string): string | null {
  if (typeof notes !== "string") return null;
  const trimmed = notes.trim();
  return trimmed ? trimmed : null;
}

function normalizeText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function normalizeClientGender(value: unknown): BookingClientGender | null {
  const normalized = normalizeText(value)?.toLowerCase();
  if (!normalized) return null;
  if (normalized === "male" || normalized === "female") return normalized;
  throw createHttpError(400, "gender must be male or female");
}

function normalizeEmail(value: unknown): string | null {
  const normalized = normalizeText(value);
  if (!normalized) return null;
  const email = normalized.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw createHttpError(400, "A valid email address is required");
  }
  return email;
}

function normalizeBirthDate(value: unknown): string | null {
  const normalized = normalizeText(value);
  if (!normalized) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw createHttpError(400, "birthDate must use YYYY-MM-DD");
  }
  return normalized;
}

function normalizeBirthTime(value: unknown): string {
  const normalized = normalizeText(value);
  if (!normalized) return "00:00";
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(normalized)) {
    throw createHttpError(400, "birthTime must use HH:MM");
  }
  return normalized.slice(0, 5);
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => Boolean(item));
}

export function normalizeHealthFocusAreas(
  value: unknown,
  options: { requireAtLeastOne: boolean },
): BookingHealthFocusArea[] {
  if (value == null) {
    if (options.requireAtLeastOne) {
      throw createHttpError(400, "Please enter at least one health focus area.");
    }
    return [];
  }
  if (!Array.isArray(value)) {
    throw createHttpError(400, "healthFocusAreas must be an array");
  }

  const normalized = value
    .slice(0, 5)
    .flatMap((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return [];
      }
      const row = item as Record<string, unknown>;
      const name = normalizeText(row.name);
      if (!name) {
        return [];
      }
      const severity = typeof row.severity === "number" ? row.severity : Number(row.severity);
      if (!Number.isInteger(severity) || severity < 1 || severity > 10) {
        throw createHttpError(400, "Health focus severity must be between 1 and 10.");
      }
      return [{ name, severity }];
    });

  if (options.requireAtLeastOne && normalized.length === 0) {
    throw createHttpError(400, "Please enter at least one health focus area.");
  }

  return normalized;
}

export function normalizeManifestationEnhancement(value: unknown): BookingManifestationEnhancement {
  if (value == null) {
    return {
      version: 1,
      selected: false,
      priceCents: 2900,
      currency: "CAD",
    };
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw createHttpError(400, "manifestationEnhancement must be an object");
  }

  const raw = value as Record<string, unknown>;
  const selected = raw.selected === true;
  const intentions = selected ? normalizeText(raw.intentions) : null;
  if (selected && !intentions) {
    throw createHttpError(400, "manifestationEnhancement.intentions is required when selected");
  }

  return {
    version: 1,
    selected,
    ...(intentions ? { intentions } : {}),
    priceCents: 2900,
    currency: "CAD",
  };
}

function normalizeBookingAvailability(
  value: unknown,
  options: { requireSelection: boolean },
): BookingAvailability | null {
  if (value == null) {
    if (options.requireSelection) {
      throw createHttpError(400, "availability is required for this session type");
    }
    return null;
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    throw createHttpError(400, "availability must be an object grouped by weekday");
  }

  const raw = value as Record<string, unknown>;
  const normalized = createEmptyBookingAvailability();

  for (const day of BOOKING_AVAILABILITY_DAYS) {
    const dayValue = raw[day];
    if (dayValue == null) {
      continue;
    }
    if (!Array.isArray(dayValue)) {
      throw createHttpError(400, `${day} availability must be an array`);
    }

    const allowed = new Set(BOOKING_AVAILABILITY_SLOTS[day]);
    const selected = Array.from(
      new Set(
        dayValue.map((item) => {
          if (typeof item !== "string") {
            throw createHttpError(400, `${day} availability entries must be time strings`);
          }
          const time = item.trim();
          if (!allowed.has(time)) {
            throw createHttpError(400, `${time} is not an allowed ${day} availability slot`);
          }
          return time;
        }),
      ),
    );

    normalized[day] = BOOKING_AVAILABILITY_SLOTS[day].filter((slot) => selected.includes(slot));
  }

  const totalSelected = BOOKING_AVAILABILITY_DAYS.reduce((sum, day) => sum + normalized[day].length, 0);
  if (options.requireSelection && totalSelected === 0) {
    throw createHttpError(400, "Select at least one availability slot");
  }

  return normalized;
}

export function parseStoredIntake(value: unknown): BookingIntakePayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const type = typeof raw.type === "string" && isBookingSessionType(raw.type) ? raw.type : null;
  if (!type) return null;

  const intake: BookingIntakePayload = { type };
  const gender = normalizeClientGender(raw.gender);
  const topics = type === "qa_session"
    ? (() => {
      const textValue = normalizeText(raw.topics);
      if (textValue) return textValue;
      const arrayValue = normalizeStringArray(raw.topics);
      return arrayValue.length > 0 ? arrayValue.join("\n") : null;
    })()
    : normalizeStringArray(raw.topics);
  const goals = normalizeStringArray(raw.goals);
  const other = normalizeText(raw.other);
  const notes = normalizeText(raw.notes);
  const healthFocusAreas = normalizeHealthFocusAreas(raw.healthFocusAreas, { requireAtLeastOne: false });
  const manifestationEnhancement = type === "regeneration"
    ? normalizeManifestationEnhancement(raw.manifestationEnhancement)
    : null;
  const healingAreas = type === "prime_body_healing"
    ? normalizeHealingAreas(raw.healingAreas, { requireAtLeastOne: false })
    : [];
  const deliveryFormat = isPrimeBodyHealingDeliveryFormat(raw.deliveryFormat) ? raw.deliveryFormat : undefined;
  const concerns = normalizeText(raw.concerns);
  const questionRecipient = isOfflineQuestionRecipient(raw.questionRecipient) ? raw.questionRecipient : undefined;
  const question1 = normalizeText(raw.question1);
  const question2 = normalizeText(raw.question2);
  const question3 = normalizeText(raw.question3);
  const preparatoryNote = normalizeText(raw.preparatoryNote);
  const meetingMethod = isStarInitiationMeetingMethod(raw.meetingMethod) ? raw.meetingMethod : undefined;
  const birthDate = normalizeBirthDate(raw.birthDate);
  const birthTime = normalizeText(raw.birthTime);
  const birthPlace = normalizeText(raw.birthPlace);

  if (gender) intake.gender = gender;
  if (topics && (typeof topics === "string" ? Boolean(topics) : topics.length > 0)) intake.topics = topics;
  if (goals.length > 0) intake.goals = goals;
  if (healthFocusAreas.length > 0) intake.healthFocusAreas = healthFocusAreas;
  if (manifestationEnhancement) intake.manifestationEnhancement = manifestationEnhancement;
  if (type === "regeneration") {
    // Required by buildNormalizedIntake for client bookings; previously dropped here, so every
    // non-admin Manifestation Monthly booking failed with a 400.
    const manifestationIntention = normalizeText(raw.manifestationIntention);
    const manifestationFeeling = normalizeText(raw.manifestationFeeling);
    const manifestationAssumptions = normalizeText(raw.manifestationAssumptions);
    if (manifestationIntention) intake.manifestationIntention = manifestationIntention;
    if (manifestationFeeling) intake.manifestationFeeling = manifestationFeeling;
    if (manifestationAssumptions) intake.manifestationAssumptions = manifestationAssumptions;
  }
  if (deliveryFormat) intake.deliveryFormat = deliveryFormat;
  if (healingAreas.length > 0) intake.healingAreas = healingAreas;
  if (concerns) intake.concerns = concerns;
  if (questionRecipient) intake.questionRecipient = questionRecipient;
  if (question1) intake.question1 = question1;
  if (question2) intake.question2 = question2;
  if (question3) intake.question3 = question3;
  if (preparatoryNote) intake.preparatoryNote = preparatoryNote;
  if (meetingMethod) intake.meetingMethod = meetingMethod;
  if (birthDate) intake.birthDate = birthDate;
  if (birthTime) intake.birthTime = birthTime;
  if (birthPlace) intake.birthPlace = birthPlace;
  if (other) intake.other = other;
  if (notes) intake.notes = notes;
  const clientImage = parseClientImage(raw.clientImage);
  if (clientImage) intake.clientImage = clientImage;

  return intake;
}

function parseClientImage(value: unknown): BookingClientImage | null {
  if (value == null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw createHttpError(400, "Intake image is invalid.");
  }
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const fileName = typeof raw.fileName === "string" ? raw.fileName.trim() : "";
  const contentType = typeof raw.contentType === "string" ? raw.contentType.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw createHttpError(400, "Intake image is invalid.");
  }
  if (!fileName || fileName.length > 180) {
    throw createHttpError(400, "Intake image is invalid.");
  }
  if (contentType !== "image/jpeg" && contentType !== "image/png" && contentType !== "image/webp") {
    throw createHttpError(400, "Intake image is invalid.");
  }
  return { id, fileName, contentType };
}

function parseStoredAvailability(value: unknown): BookingAvailability | null {
  try {
    return normalizeBookingAvailability(value, { requireSelection: false });
  } catch {
    return null;
  }
}

function parseObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function resolveAvailabilityWeekdayNumber(day: BookingAvailabilityDay) {
  switch (day) {
    case "monday":
      return 1;
    case "tuesday":
      return 2;
    case "wednesday":
      return 3;
    case "thursday":
      return 4;
  }
}

function resolveNextAvailabilityStartUtc(
  day: BookingAvailabilityDay,
  time: string,
  timezone: string,
  now: Date,
) {
  const targetWeekday = resolveAvailabilityWeekdayNumber(day);

  for (let offset = 0; offset < 21; offset += 1) {
    const candidateBase = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
    const candidateDate = getDateStringInTimeZone(candidateBase, timezone);
    if (getWeekdayNumber(candidateDate, timezone) !== targetWeekday) {
      continue;
    }

    const candidateStartUtc = getUtcForLocalTime(candidateDate, time, timezone);
    if (candidateStartUtc.getTime() <= now.getTime()) {
      continue;
    }

    return candidateStartUtc;
  }

  throw createHttpError(400, `Could not resolve a future ${day} ${time} slot in ${timezone}`);
}

async function getTargetUserOrThrow(db: Database, userId: string) {
  const [user] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) {
    throw createHttpError(404, "User not found");
  }
  return user;
}

function getFallbackNameFromEmail(email: string | null) {
  if (!email) return null;
  const localPart = email.split("@")[0]?.trim();
  return localPart || null;
}

function normalizeSharedFields(
  sessionType: BookingSessionType,
  input: CreateBookingInput,
  fallbackEmail: string | null,
  allowAdminFallbacks: boolean,
  bookingTypeId?: string,
) {
  const email = normalizeEmail(input.email ?? fallbackEmail ?? undefined);
  const fullName = normalizeText(input.fullName) ?? (allowAdminFallbacks ? getFallbackNameFromEmail(email) : null);
  const phone = normalizeText(input.phone);
  const gender = normalizeClientGender(input.gender);
  const birthDate = normalizeBirthDate(input.birthDate);
  const birthTime = normalizeBirthTime(input.birthTime);
  const requiresNatal = bookingRequiresNatalFields(sessionType, bookingTypeId);
  const hasBirthplaceInput = Boolean(
    normalizeText(input.birthPlaceName ?? input.birthPlace)
    || input.birthLat != null
    || input.birthLng != null,
  );
  const birthplace = hasBirthplaceInput
    ? normalizeStructuredBirthplace({
      birthPlaceName: input.birthPlaceName ?? input.birthPlace,
      birthLat: input.birthLat,
      birthLng: input.birthLng,
      birthTimezone: input.birthTimezone ?? input.timezone,
    })
    : null;
  const consentGiven = input.consentGiven === true;
  const timezoneSource = input.timezoneSource === "suggested" || input.timezoneSource === "fallback"
    ? input.timezoneSource
    : "user";

  if (!allowAdminFallbacks) {
    if (!fullName) {
      throw createHttpError(400, "fullName is required");
    }
    if (!email) {
      throw createHttpError(400, "email is required");
    }
    if (!phone && bookingRequiresPhone(sessionType)) {
      throw createHttpError(400, "phone is required");
    }
    if (!gender) {
      throw createHttpError(400, "gender is required");
    }
    if (!birthDate && requiresNatal) {
      throw createHttpError(400, "birthDate is required");
    }
    if (requiresNatal && !birthplace) {
      throw createHttpError(400, "birthPlace is required");
    }
    if (!consentGiven) {
      throw createHttpError(400, "consentGiven must be true");
    }
  }

  return {
    fullName,
    email,
    phone,
    gender,
    birthDate,
    birthTime,
    birthPlace: birthplace?.name ?? null,
    birthplace,
    timezoneSource: timezoneSource as "user" | "suggested" | "fallback",
    consentGiven,
  };
}

export function buildNormalizedIntake(
  sessionType: BookingSessionType,
  rawIntake: unknown,
  legacyNotes: string | undefined,
  allowAdminFallbacks: boolean,
  bookingTypeId?: string,
) {
  const intake = parseStoredIntake(rawIntake) ?? { type: sessionType };
  if (intake.type !== sessionType) {
    throw createHttpError(400, "intake.type must match sessionType");
  }

  const notes = intake.notes ?? normalizeNotes(legacyNotes) ?? undefined;
  const other = normalizeText(intake.other);
  const normalized: BookingIntakePayload = { type: sessionType };
  if (intake.gender) normalized.gender = intake.gender;
  if (intake.clientImage) normalized.clientImage = intake.clientImage;
  if (notes) normalized.notes = notes;

  if (sessionType === "focus") {
    const allowed = new Set<string>(FOCUS_TOPICS);
    const rawTopics = Array.isArray(intake.topics) ? intake.topics : [];
    const topics = rawTopics.filter((topic) => allowed.has(topic));
    if (!allowAdminFallbacks && topics.length === 0) {
      throw createHttpError(400, "At least one focus topic is required");
    }
    if (topics.length > 1) {
      throw createHttpError(400, "Only one focus topic may be selected");
    }
    if (topics.length > 0) normalized.topics = topics.slice(0, 1);
    if (topics.includes("Other")) {
      if (!other) {
        throw createHttpError(400, "other is required when focus topics include Other");
      }
      normalized.other = other;
    }
  }

  if (sessionType === "mentoring") {
    const allowed = new Set<string>(MENTORING_GOALS);
    const goals = (intake.goals ?? []).filter((goal) => allowed.has(goal));
    if (!allowAdminFallbacks && goals.length === 0) {
      throw createHttpError(400, "At least one mentoring topic is required");
    }
    if (goals.length > 3) {
      throw createHttpError(400, "A maximum of three mentoring topics may be selected");
    }
    if (goals.length > 0) normalized.goals = goals.slice(0, 3);
    if (goals.includes("Other")) {
      if (!other) {
        throw createHttpError(400, "other is required when mentoring topics include Other");
      }
      normalized.other = other;
    }
  }

  if (sessionType === "regeneration" && other) {
    normalized.other = other;
  }

  if (sessionType === "qa_session" && other) {
    normalized.other = other;
  }

  if (sessionType === "star_initiation") {
    if (!allowAdminFallbacks && !isStarInitiationMeetingMethod(intake.meetingMethod)) {
      throw createHttpError(400, "Choose Zoom or phone for this session");
    }
    if (isStarInitiationMeetingMethod(intake.meetingMethod)) {
      normalized.meetingMethod = intake.meetingMethod;
    }
  }

  if (sessionType === "qa_session") {
    const topics = typeof intake.topics === "string"
      ? normalizeText(intake.topics)
      : Array.isArray(intake.topics)
        ? normalizeText(intake.topics.join("\n"))
        : null;
    if (topics) {
      normalized.topics = topics;
    }
  }

  if (sessionType === "regeneration") {
    const manifestationIntention = normalizeText(intake.manifestationIntention);
    if (manifestationIntention) {
      normalized.manifestationIntention = manifestationIntention;
    }
    const manifestationFeeling = normalizeText(intake.manifestationFeeling);
    const manifestationAssumptions = normalizeText(intake.manifestationAssumptions);
    if (!allowAdminFallbacks && (!manifestationFeeling || !manifestationAssumptions)) {
      throw createHttpError(400, "Share how the manifestation would feel and the assumptions you want to discuss.");
    }
    if (manifestationFeeling) normalized.manifestationFeeling = manifestationFeeling;
    if (manifestationAssumptions) normalized.manifestationAssumptions = manifestationAssumptions;
    const healthFocusAreas = normalizeHealthFocusAreas(intake.healthFocusAreas, {
      requireAtLeastOne: !allowAdminFallbacks,
    });
    if (healthFocusAreas.length > 0) {
      normalized.healthFocusAreas = healthFocusAreas;
    }
    normalized.manifestationEnhancement = normalizeManifestationEnhancement(intake.manifestationEnhancement);
  }

  if (sessionType === "prime_body_healing") {
    if (!bookingTypeId) {
      throw createHttpError(400, "bookingTypeId is required for Prime Body Healing");
    }
    try {
      const pbh = validatePrimeBodyHealingIntake({
        bookingTypeId,
        deliveryFormat: intake.deliveryFormat,
        healingAreas: intake.healingAreas,
        concerns: intake.concerns,
      });
      normalized.deliveryFormat = pbh.deliveryFormat;
      if (pbh.healingAreas.length > 0) normalized.healingAreas = pbh.healingAreas;
      if (pbh.concerns) normalized.concerns = pbh.concerns;
    } catch (error) {
      throw createHttpError(400, error instanceof Error ? error.message : "Invalid Prime Body Healing intake");
    }
  }

  if (sessionType === "email_session") {
    try {
      const emailSession = validateEmailSessionIntake({
        questionRecipient: intake.questionRecipient,
        question1: intake.question1,
        question2: intake.question2,
        question3: intake.question3,
      });
      normalized.questionRecipient = emailSession.questionRecipient;
      normalized.question1 = emailSession.question1;
      if (emailSession.question2) normalized.question2 = emailSession.question2;
      if (emailSession.question3) normalized.question3 = emailSession.question3;
    } catch (error) {
      throw createHttpError(400, error instanceof Error ? error.message : "Invalid Email Session intake");
    }
  }

  if (sessionType === "past_life_akashic") {
    try {
      const reading = validatePastLifeAkashicIntake({
        preparatoryNote: intake.preparatoryNote,
      });
      if (reading.preparatoryNote) normalized.preparatoryNote = reading.preparatoryNote;
    } catch (error) {
      throw createHttpError(400, error instanceof Error ? error.message : "Invalid Past Life Akashic Reading intake");
    }
  }

  return {
    intake: normalized,
    notes: notes ?? null,
  };
}

function buildBookingIntakeSnapshot(input: {
  bookingTypeId: string;
  sessionType: BookingSessionType;
  sessionDurationMinutes: number;
  priceSnapshotCents: number;
  priceSnapshotCurrency: string;
  timezone: string;
  availability: BookingAvailability | null;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  gender: BookingClientGender | null;
  birthDate: string | null;
  birthTime: string;
  birthPlace: string | null;
  birthPlaceName: string | null;
  birthLat: number | null;
  birthLng: number | null;
  birthTimezone: string | null;
  timezoneSource: "user" | "suggested" | "fallback";
  consentGiven: boolean;
  intake: BookingIntakePayload;
  notes: string | null;
}): BookingIntakeSnapshot {
  const sessionMetadata = getSessionMetadataTags(input.sessionType);
  return {
    bookingTypeId: input.bookingTypeId,
    sessionType: input.sessionType,
    sessionDurationMinutes: input.sessionDurationMinutes,
    priceSnapshotCents: input.priceSnapshotCents,
    priceSnapshotCurrency: input.priceSnapshotCurrency,
    price_snapshot_cents: input.priceSnapshotCents,
    price_snapshot_currency: input.priceSnapshotCurrency,
    sessionTier: sessionMetadata.sessionTier,
    upgradeEligible: sessionMetadata.upgradeEligible,
    upgradeTarget: sessionMetadata.upgradeTarget,
    timezone: input.timezone,
    availability: input.availability,
    fullName: input.fullName,
    email: input.email,
    phone: input.phone,
    gender: input.gender,
    birthDate: input.birthDate,
    birthTime: input.birthTime,
    birthPlace: input.birthPlace,
    birthPlaceName: input.birthPlaceName,
    birthLat: input.birthLat,
    birthLng: input.birthLng,
    birthTimezone: input.birthTimezone,
    timezoneSource: input.timezoneSource,
    consentGiven: input.consentGiven,
    intake: input.intake,
    notes: input.notes,
  };
}

async function findReusablePendingPaymentBooking(
  db: Database,
  input: {
    userId: string;
    bookingTypeId: string;
    sessionType: BookingSessionType;
    intakeSnapshot: BookingIntakeSnapshot;
  },
) {
  const snapshotJson = JSON.stringify(input.intakeSnapshot);
  const [row] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(
      eq(bookings.user_id, input.userId),
      eq(bookings.booking_type_id, input.bookingTypeId),
      eq(bookings.session_type, input.sessionType),
      eq(bookings.status, "pending_payment"),
      sql`${bookings.intake_snapshot} = ${snapshotJson}::jsonb`,
    ))
    .orderBy(desc(bookings.created_at))
    .limit(1);

  return row?.id ?? null;
}

async function resolveBookingTypeAndSessionType(db: Database, input: CreateBookingInput) {
  if (input.bookingTypeId) {
    const bookingType = await getBookingTypeOrThrow(db, input.bookingTypeId);
    const offering = getActiveSessionOfferingByBookingTypeId(bookingType.id);
    if (offering) {
      if (
        bookingType.session_type !== offering.sessionType
        || bookingType.duration_minutes !== (offering.durationMinutes ?? 0)
        || bookingType.price_cents !== offering.amountCents
        || bookingType.currency.toUpperCase() !== offering.currency
      ) {
        throw createHttpError(500, `Booking type ${bookingType.id} does not match the canonical session catalog`);
      }
    } else if (bookingType.session_type === "qa_session" || bookingType.session_type === "mentoring") {
      throw createHttpError(400, "Invalid session duration selected");
    }
    if (input.sessionType) {
      if (!isBookingSessionType(input.sessionType)) {
        throw createHttpError(400, "Invalid sessionType");
      }
      if (bookingType.session_type !== input.sessionType) {
        throw createHttpError(400, "bookingTypeId does not match sessionType");
      }
    }
    const sessionType = bookingType.session_type;
    getEnforcedSessionDurationMinutes(sessionType, bookingType.duration_minutes);
    return { bookingType, sessionType };
  }

  if (!input.sessionType || !isBookingSessionType(input.sessionType)) {
    throw createHttpError(400, "sessionType is required");
  }

  const bookingType = await getBookingTypeForSessionTypeOrThrow(db, input.sessionType);
  const sessionType = bookingType.session_type;
  getEnforcedSessionDurationMinutes(sessionType, bookingType.duration_minutes);
  return { bookingType, sessionType };
}

async function getMentoringCircleBookingRow(
  db: Database,
  input: { userId: string; eventKey: string },
) {
  const [row] = await db
    .select({
      id: bookings.id,
      status: bookings.status,
    })
    .from(bookings)
    .where(and(
      eq(bookings.user_id, input.userId),
      eq(bookings.booking_type_id, MENTORING_CIRCLE_BOOKING_TYPE_ID),
      eq(bookings.session_type, "mentoring_circle"),
      eq(bookings.event_key, input.eventKey),
    ))
    .orderBy(desc(bookings.created_at))
    .limit(1);

  return row ?? null;
}

export async function createOrReuseMentoringCircleBooking(
  db: Database,
  input: { userId: string; eventId?: string | null; now?: Date },
): Promise<BookingSummary> {
  const now = input.now ?? new Date();
  const event = getMentoringCircleEventOrThrow(input.eventId);
  const existing = await getMentoringCircleBookingRow(db, {
    userId: input.userId,
    eventKey: event.eventKey,
  });

  if (existing) {
    if (existing.status === "cancelled") {
      throw createHttpError(400, "Cancelled Mentoring Circle purchases require manual support before repurchase.");
    }

    const reusablePayment = await getReusablePaymentForEntity(db, {
      entityType: "mentoring_circle",
      entityId: existing.id,
    });
    if (!reusablePayment && existing.status === "pending_payment") {
      await createPaymentRecordForEntity(db, {
        userId: input.userId,
        entityType: "mentoring_circle",
        entityId: existing.id,
        bookingId: existing.id,
        amountCents: event.priceCents,
        currency: event.currency,
        status: "pending",
        metadata: {
          source: "mentoring_circle_reuse",
          eventId: event.eventId,
          eventKey: event.eventKey,
          bookingTypeId: MENTORING_CIRCLE_BOOKING_TYPE_ID,
        },
      });
    }

    const existingSummary = await getBookingSummaryById(db, existing.id);
    if (!existingSummary) {
      throw createHttpError(500, "Mentoring Circle booking could not be loaded");
    }

    return serializeBooking(existingSummary, now);
  }

  const eventStartUtc = new Date(event.eventStartAt);
  const eventEndUtc = addMinutes(eventStartUtc, event.durationMinutes);
  const [user] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);

  if (!user) {
    throw createHttpError(404, "User not found");
  }

  const inserted = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(bookings)
      .values({
        user_id: input.userId,
        booking_type_id: MENTORING_CIRCLE_BOOKING_TYPE_ID,
        session_type: "mentoring_circle",
        event_key: event.eventKey,
        start_time_utc: eventStartUtc,
        end_time_utc: eventEndUtc,
        timezone: event.timezone,
        status: "pending_payment",
        availability: null,
        full_name: null,
        email: user.email,
        phone: null,
        birth_date: null,
        birth_time: "00:00",
        birth_place: null,
        birth_place_name: null,
        birth_lat: null,
        birth_lng: null,
        birth_timezone: event.timezone,
        consent_given: true,
        intake: {
          type: "mentoring_circle",
          eventId: event.eventId,
          eventKey: event.eventKey,
          eventTitle: event.eventTitle,
        },
        intake_snapshot: {
          eventId: event.eventId,
          eventKey: event.eventKey,
          eventTitle: event.eventTitle,
          eventStartAt: event.eventStartAt,
        },
        join_url: null,
        notes: null,
      })
      .returning({ id: bookings.id });

    await createPaymentRecordForEntity(tx, {
      userId: input.userId,
      entityType: "mentoring_circle",
      entityId: created.id,
      bookingId: created.id,
      amountCents: event.priceCents,
      currency: event.currency,
      status: "pending",
      metadata: {
        source: "mentoring_circle_create",
        eventId: event.eventId,
        eventKey: event.eventKey,
        bookingTypeId: MENTORING_CIRCLE_BOOKING_TYPE_ID,
      },
    });

    return created;
  });

  const summary = await getBookingSummaryById(db, inserted.id);
  if (!summary) {
    throw createHttpError(500, "Mentoring Circle booking created but could not be loaded");
  }

  return serializeBooking(summary, now);
}

export async function confirmMentoringCircleBooking(
  db: Database,
  input: { bookingId: string; eventId?: string | null; now?: Date },
): Promise<BookingSummary> {
  const now = input.now ?? new Date();
  const event = getMentoringCircleEventOrThrow(input.eventId);
  const booking = await getBookingSummaryById(db, input.bookingId);
  if (!booking) {
    throw createHttpError(404, "Booking not found");
  }

  if (booking.sessionType !== "mentoring_circle" || booking.eventKey !== event.eventKey) {
    throw createHttpError(400, "Booking is not a Mentoring Circle purchase");
  }

  if (!["paid", "scheduled", "completed"].includes(booking.status)) {
    throw createHttpError(400, "Booking payment must be settled before access is confirmed");
  }

  await db
    .update(bookings)
    .set({
      start_time_utc: new Date(event.eventStartAt),
      end_time_utc: addMinutes(new Date(event.eventStartAt), event.durationMinutes),
      timezone: event.timezone,
      status: "scheduled",
      join_url: event.zoomLink,
      updated_at: new Date(),
    })
    .where(eq(bookings.id, booking.id));

  const summary = await getBookingSummaryById(db, booking.id);
  if (!summary) {
    throw createHttpError(500, "Booking confirmed but could not be loaded");
  }

  return serializeBooking(summary, now);
}

async function getWebinarBookingRow(
  db: Database,
  input: { userId: string; eventKey: string; bookingTypeId: string },
) {
  const [row] = await db
    .select({
      id: bookings.id,
      status: bookings.status,
    })
    .from(bookings)
    .where(and(
      eq(bookings.user_id, input.userId),
      eq(bookings.booking_type_id, input.bookingTypeId),
      eq(bookings.session_type, "mentoring_circle"),
      eq(bookings.event_key, input.eventKey),
    ))
    .orderBy(desc(bookings.created_at))
    .limit(1);

  return row ?? null;
}

export async function createOrReuseWebinarBooking(
  db: Database,
  input: { userId: string; eventId?: string | null; now?: Date },
): Promise<BookingSummary> {
  const now = input.now ?? new Date();
  const event = getWebinarEventOrThrow(input.eventId);
  const existing = await getWebinarBookingRow(db, {
    userId: input.userId,
    eventKey: event.eventKey,
    bookingTypeId: event.bookingTypeId,
  });

  if (existing) {
    if (existing.status === "cancelled") {
      throw createHttpError(400, "Cancelled webinar purchases require manual support before repurchase.");
    }

    const reusablePayment = await getReusablePaymentForEntity(db, {
      entityType: "webinar",
      entityId: existing.id,
    });
    if (!reusablePayment && existing.status === "pending_payment") {
      await createPaymentRecordForEntity(db, {
        userId: input.userId,
        entityType: "webinar",
        entityId: existing.id,
        bookingId: existing.id,
        amountCents: event.priceCents,
        currency: event.currency,
        status: "pending",
        metadata: {
          source: "webinar_reuse",
          purchaseType: "webinar_event",
          eventId: event.eventId,
          eventKey: event.eventKey,
          bookingTypeId: event.bookingTypeId,
        },
      });
    }

    const existingSummary = await getBookingSummaryById(db, existing.id);
    if (!existingSummary) {
      throw createHttpError(500, "Webinar booking could not be loaded");
    }

    return serializeBooking(existingSummary, now);
  }

  const eventStartUtc = new Date(event.eventStartAt);
  const eventEndUtc = addMinutes(eventStartUtc, event.durationMinutes);
  const [user] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);

  if (!user) {
    throw createHttpError(404, "User not found");
  }

  const inserted = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(bookings)
      .values({
        user_id: input.userId,
        booking_type_id: event.bookingTypeId,
        session_type: "mentoring_circle",
        event_key: event.eventKey,
        start_time_utc: eventStartUtc,
        end_time_utc: eventEndUtc,
        timezone: event.timezone,
        status: "pending_payment",
        availability: null,
        full_name: null,
        email: user.email,
        phone: null,
        birth_date: null,
        birth_time: "00:00",
        birth_place: null,
        birth_place_name: null,
        birth_lat: null,
        birth_lng: null,
        birth_timezone: event.timezone,
        consent_given: true,
        intake: {
          type: "webinar",
          purchaseType: "webinar_event",
          eventId: event.eventId,
          eventKey: event.eventKey,
          eventTitle: event.eventTitle,
        },
        intake_snapshot: {
          eventId: event.eventId,
          eventKey: event.eventKey,
          eventTitle: event.eventTitle,
          eventStartAt: event.eventStartAt,
        },
        join_url: null,
        notes: null,
      })
      .returning({ id: bookings.id });

    await createPaymentRecordForEntity(tx, {
      userId: input.userId,
      entityType: "webinar",
      entityId: created.id,
      bookingId: created.id,
      amountCents: event.priceCents,
      currency: event.currency,
      status: "pending",
      metadata: {
        source: "webinar_create",
        purchaseType: "webinar_event",
        eventId: event.eventId,
        eventKey: event.eventKey,
        bookingTypeId: event.bookingTypeId,
      },
    });

    return created;
  });

  const summary = await getBookingSummaryById(db, inserted.id);
  if (!summary) {
    throw createHttpError(500, "Webinar booking created but could not be loaded");
  }

  return serializeBooking(summary, now);
}

export async function confirmWebinarBooking(
  db: Database,
  input: { bookingId: string; eventId?: string | null; now?: Date },
): Promise<BookingSummary> {
  const now = input.now ?? new Date();
  const event = getWebinarEventOrThrow(input.eventId);
  const booking = await getBookingSummaryById(db, input.bookingId);
  if (!booking) {
    throw createHttpError(404, "Booking not found");
  }

  if (booking.bookingTypeId !== event.bookingTypeId || booking.eventKey !== event.eventKey) {
    throw createHttpError(400, "Booking is not a webinar purchase");
  }

  if (!["paid", "scheduled", "completed"].includes(booking.status)) {
    throw createHttpError(400, "Booking payment must be settled before access is confirmed");
  }

  await db
    .update(bookings)
    .set({
      start_time_utc: new Date(event.eventStartAt),
      end_time_utc: addMinutes(new Date(event.eventStartAt), event.durationMinutes),
      timezone: event.timezone,
      status: "scheduled",
      join_url: resolveWebinarZoomRegistrationUrl(event),
      updated_at: new Date(),
    })
    .where(eq(bookings.id, booking.id));

  const summary = await getBookingSummaryById(db, booking.id);
  if (!summary) {
    throw createHttpError(500, "Webinar booking confirmed but could not be loaded");
  }

  return serializeBooking(summary, now);
}

export async function createBooking(db: Database, input: CreateBookingInput): Promise<BookingSummary> {
  const now = input.now ?? new Date();
  const bookingUserId = input.actorRole === "admin" && input.userId ? input.userId : input.actorUserId;
  const allowAdminFallbacks = input.actorRole === "admin";
  const deferPaymentRecord = input.deferPaymentRecord === true;

  if (input.userId && input.actorRole !== "admin" && input.userId !== input.actorUserId) {
    throw createHttpError(403, "You cannot create bookings for another user");
  }

  const targetUser = await getTargetUserOrThrow(db, bookingUserId);
  const { bookingType, sessionType } = await resolveBookingTypeAndSessionType(db, input);
  const sessionDurationMinutes = getEnforcedSessionDurationMinutes(sessionType, bookingType.duration_minutes);
  const sessionMetadata = getSessionMetadataTags(sessionType);
  const timezone = assertValidTimeZone(input.timezone ?? "");
  const sharedFields = normalizeSharedFields(sessionType, input, targetUser.email, allowAdminFallbacks, bookingType.id);
  const { intake, notes } = buildNormalizedIntake(sessionType, input.intake, input.notes, allowAdminFallbacks, bookingType.id);
  if (
    sessionType === "star_initiation"
    && intake.meetingMethod === "phone"
    && !sharedFields.phone
    && !allowAdminFallbacks
  ) {
    throw createHttpError(400, "phone is required for a phone session");
  }
  if (sessionType === "prime_body_healing") {
    if (sharedFields.birthDate && !intake.birthDate) intake.birthDate = sharedFields.birthDate;
    if (sharedFields.birthTime && sharedFields.birthTime !== "00:00" && !intake.birthTime) {
      intake.birthTime = sharedFields.birthTime;
    }
    if (sharedFields.birthPlace && !intake.birthPlace) intake.birthPlace = sharedFields.birthPlace;
  }
  if (sharedFields.gender && !intake.gender) {
    intake.gender = sharedFields.gender;
  }
  const normalizedAvailability = normalizeBookingAvailability(input.availability, {
    requireSelection: sessionTypeRequiresAvailabilitySelection(sessionType),
  });
  const intakeSnapshot = buildBookingIntakeSnapshot({
    bookingTypeId: bookingType.id,
    sessionType,
    sessionDurationMinutes,
    priceSnapshotCents: bookingType.price_cents,
    priceSnapshotCurrency: bookingType.currency,
    timezone,
    availability: normalizedAvailability,
    fullName: sharedFields.fullName,
    email: sharedFields.email,
    phone: sharedFields.phone,
    gender: sharedFields.gender,
    birthDate: sharedFields.birthDate,
    birthTime: sharedFields.birthTime,
    birthPlace: sharedFields.birthPlace,
    birthPlaceName: sharedFields.birthplace?.name ?? null,
    birthLat: sharedFields.birthplace?.lat ?? null,
    birthLng: sharedFields.birthplace?.lng ?? null,
    birthTimezone: timezone,
    timezoneSource: sharedFields.timezoneSource,
    consentGiven: sharedFields.consentGiven,
    intake,
    notes,
  });

  const reusableBookingId = await findReusablePendingPaymentBooking(db, {
    userId: bookingUserId,
    bookingTypeId: bookingType.id,
    sessionType,
    intakeSnapshot,
  });

  if (reusableBookingId) {
    const existingPayment = await getReusablePaymentForBooking(db, reusableBookingId);
    if (!existingPayment && !deferPaymentRecord) {
      await createPaymentRecordForBooking(db, {
        userId: bookingUserId,
        bookingId: reusableBookingId,
        amountCents: bookingType.price_cents,
        currency: bookingType.currency,
        status: "pending",
        metadata: {
          source: "booking_reuse",
          bookingTypeId: bookingType.id,
          sessionType,
          sessionDurationMinutes,
          priceSnapshotCents: bookingType.price_cents,
          priceSnapshotCurrency: bookingType.currency,
          price_snapshot_cents: bookingType.price_cents,
          price_snapshot_currency: bookingType.currency,
          sessionTier: sessionMetadata.sessionTier,
          upgradeEligible: sessionMetadata.upgradeEligible,
          upgradeTarget: sessionMetadata.upgradeTarget,
        },
      });
    }

    if (intake.clientImage) {
      await claimBookingIntakeImage(db, {
        imageId: intake.clientImage.id,
        userId: bookingUserId,
        bookingId: reusableBookingId,
      });
    }

    const existingSummary = await getBookingSummaryById(db, reusableBookingId);
    if (!existingSummary) {
      throw createHttpError(500, "Reusable booking could not be loaded");
    }

    return serializeBooking(existingSummary, now);
  }

  const inserted = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(bookings)
      .values({
        user_id: bookingUserId,
        booking_type_id: bookingType.id,
        session_type: sessionType,
        start_time_utc: null,
        end_time_utc: null,
        timezone,
        status: "pending_payment",
        availability: normalizedAvailability,
        full_name: sharedFields.fullName,
        email: sharedFields.email,
        phone: sharedFields.phone,
        birth_date: sharedFields.birthDate,
        birth_time: sharedFields.birthTime,
        birth_place: sharedFields.birthPlace,
        birth_place_name: sharedFields.birthplace?.name ?? null,
        birth_lat: sharedFields.birthplace?.lat ?? null,
        birth_lng: sharedFields.birthplace?.lng ?? null,
        birth_timezone: timezone,
        consent_given: sharedFields.consentGiven,
        intake,
        intake_snapshot: intakeSnapshot,
        notes,
      })
      .returning({ id: bookings.id });

    if (intake.clientImage) {
      await claimBookingIntakeImage(tx, {
        imageId: intake.clientImage.id,
        userId: bookingUserId,
        bookingId: created.id,
      });
    }

    if (!deferPaymentRecord) {
      await createPaymentRecordForBooking(tx, {
        userId: bookingUserId,
        bookingId: created.id,
        amountCents: bookingType.price_cents,
        currency: bookingType.currency,
        status: "pending",
        metadata: {
          source: "booking_create",
          bookingTypeId: bookingType.id,
          sessionType,
          sessionDurationMinutes,
          priceSnapshotCents: bookingType.price_cents,
          priceSnapshotCurrency: bookingType.currency,
          price_snapshot_cents: bookingType.price_cents,
          price_snapshot_currency: bookingType.currency,
          sessionTier: sessionMetadata.sessionTier,
          upgradeEligible: sessionMetadata.upgradeEligible,
          upgradeTarget: sessionMetadata.upgradeTarget,
        },
      });
    }

    return created;
  });

  const summary = await getBookingSummaryById(db, inserted.id);
  if (!summary) {
    throw createHttpError(500, "Booking created but could not be loaded");
  }

  if (summary.sessionType !== "qa_session" && summary.sessionType !== "mentoring" && summary.sessionType !== "star_initiation") {
    void sendBookingCreatedNotification(db, {
      bookingId: summary.id,
      userId: summary.userId,
      bookingType: summary.bookingTypeName,
      timezone: summary.timezone,
      fullName: summary.fullName,
      email: summary.email ?? summary.userEmail ?? null,
      availability: parseStoredAvailability(summary.availability),
      sessionType: summary.sessionType,
      durationMinutes: summary.durationMinutes,
    }).catch((error) => {
      logger.error("booking_created_notification_failed", {
        bookingId: summary.id,
        error: error instanceof Error ? error.message : error,
      });
    });
  }

  void sendAdminNewBookingNotification(db, {
    bookingId: summary.id,
    userId: summary.userId,
    bookingType: formatBookingOrderLabel(summary.bookingTypeName, summary.durationMinutes, summary.sessionType),
    timezone: summary.timezone,
    fullName: summary.fullName,
    email: summary.email ?? summary.userEmail ?? null,
    availability: parseStoredAvailability(summary.availability),
  }).catch(() => {
    logger.error("admin_booking_notification_failed", {
      bookingId: summary.id,
    });
  });

  return serializeBooking(summary, now);
}

export async function confirmBookingAvailability(
  db: Database,
  input: ConfirmBookingAvailabilityInput,
): Promise<BookingSummary> {
  if (input.actorRole !== "admin") {
    throw createHttpError(403, "Admin access required");
  }

  const now = input.now ?? new Date();
  const booking = await getBookingSummaryById(db, input.bookingId);
  if (!booking) {
    throw createHttpError(404, "Booking not found");
  }

  if (!sessionTypeRequiresSchedule(booking.sessionType)) {
    throw createHttpError(400, "This booking does not use availability scheduling");
  }

  if (booking.status === "cancelled" || booking.status === "completed") {
    throw createHttpError(400, `Cannot confirm a ${booking.status} booking`);
  }

  if (booking.status === "pending_payment") {
    throw createHttpError(400, "Booking payment must be completed before scheduling");
  }

  if (booking.status === "scheduled") {
    throw createHttpError(400, "Booking is already scheduled");
  }

  const availability = parseStoredAvailability(booking.availability);
  if (!availability) {
    throw createHttpError(400, "Booking does not contain confirmable availability");
  }

  const availabilityDay = input.availabilityDay.trim().toLowerCase() as BookingAvailabilityDay;
  if (!BOOKING_AVAILABILITY_DAYS.includes(availabilityDay)) {
    throw createHttpError(400, "availabilityDay must be monday, tuesday, wednesday, thursday, or friday");
  }

  const availabilityTime = input.availabilityTime.trim();
  if (!availability[availabilityDay].includes(availabilityTime)) {
    throw createHttpError(400, "Admin can only confirm a time submitted in client availability");
  }

  const scheduledStartUtc = resolveNextAvailabilityStartUtc(availabilityDay, availabilityTime, booking.timezone, now);
  const scheduledEndUtc = addMinutes(scheduledStartUtc, booking.durationMinutes);

  await db.transaction(async (tx) => {
    const overlapping = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .innerJoin(bookingTypes, eq(bookings.booking_type_id, bookingTypes.id))
      .where(and(
        sql`${bookings.status} = 'scheduled'`,
        sql`${bookings.id} <> ${booking.id}`,
        sql`(${bookings.start_time_utc} - make_interval(mins => ${bookingTypes.buffer_before_minutes})) < ${addMinutes(scheduledEndUtc, booking.bufferAfterMinutes)}`,
        sql`(${bookings.end_time_utc} + make_interval(mins => ${bookingTypes.buffer_after_minutes})) > ${addMinutes(scheduledStartUtc, -booking.bufferBeforeMinutes)}`,
      ))
      .limit(1);

    if (overlapping.length > 0) {
      throw createHttpError(409, "That availability slot conflicts with another scheduled booking");
    }

    await tx
      .update(bookings)
      .set({
        start_time_utc: scheduledStartUtc,
        end_time_utc: scheduledEndUtc,
        status: "scheduled",
        updated_at: new Date(),
      })
      .where(eq(bookings.id, booking.id));
  });

  const summary = await getBookingSummaryById(db, booking.id);
  if (!summary) {
    throw createHttpError(500, "Booking scheduled but could not be loaded");
  }

  if (summary.startTimeUtc && summary.endTimeUtc) {
    void sendBookingConfirmedNotification(db, {
      bookingId: summary.id,
      userId: summary.userId,
      bookingType: summary.bookingTypeName,
      timezone: summary.timezone,
      startTimeUtc: summary.startTimeUtc.toISOString(),
      endTimeUtc: summary.endTimeUtc.toISOString(),
    }).catch((error) => {
      logger.error("booking_confirmed_notification_failed", {
        bookingId: summary.id,
        error: error instanceof Error ? error.message : error,
      });
    });
  }

  return serializeBooking(summary, now);
}

export async function listBookingsForUser(db: Database, userId: string, now = new Date()): Promise<BookingSummary[]> {
  const rows = await db
    .select({
      id: bookings.id,
      userId: bookings.user_id,
      archived: bookings.archived,
      bookingTypeId: bookingTypes.id,
      bookingTypeName: bookingTypes.name,
      sessionType: bookings.session_type,
      eventKey: bookings.event_key,
      durationMinutes: bookingTypes.duration_minutes,
      priceCents: bookingTypes.price_cents,
      currency: bookingTypes.currency,
      bufferBeforeMinutes: bookingTypes.buffer_before_minutes,
      bufferAfterMinutes: bookingTypes.buffer_after_minutes,
      startTimeUtc: bookings.start_time_utc,
      endTimeUtc: bookings.end_time_utc,
      timezone: bookings.timezone,
      status: bookings.status,
      availability: bookings.availability,
      fullName: bookings.full_name,
      email: bookings.email,
      phone: bookings.phone,
      birthDate: bookings.birth_date,
      birthTime: bookings.birth_time,
      birthPlace: bookings.birth_place,
      birthPlaceName: bookings.birth_place_name,
      birthLat: bookings.birth_lat,
      birthLng: bookings.birth_lng,
      birthTimezone: bookings.birth_timezone,
      consentGiven: bookings.consent_given,
      intake: bookings.intake,
      intakeSnapshot: bookings.intake_snapshot,
      joinUrl: bookings.join_url,
      startUrl: bookings.start_url,
      notes: bookings.notes,
      createdAt: bookings.created_at,
      updatedAt: bookings.updated_at,
    })
    .from(bookings)
    .innerJoin(bookingTypes, eq(bookings.booking_type_id, bookingTypes.id))
    .where(eq(bookings.user_id, userId))
    .orderBy(sql`coalesce(${bookings.start_time_utc}, ${bookings.created_at}) desc`);

  return rows.map((row) => serializeBooking(row, now));
}

export async function listBookingsForAdmin(
  db: Database,
  now = new Date(),
  options: { showArchived?: boolean } = {},
): Promise<BookingSummary[]> {
  const showArchived = options.showArchived === true;
  const rows = await db
    .select({
      id: bookings.id,
      userId: bookings.user_id,
      archived: bookings.archived,
      userEmail: users.email,
      userRole: users.role,
      bookingTypeId: bookingTypes.id,
      bookingTypeName: bookingTypes.name,
      sessionType: bookings.session_type,
      eventKey: bookings.event_key,
      durationMinutes: bookingTypes.duration_minutes,
      priceCents: bookingTypes.price_cents,
      currency: bookingTypes.currency,
      bufferBeforeMinutes: bookingTypes.buffer_before_minutes,
      bufferAfterMinutes: bookingTypes.buffer_after_minutes,
      startTimeUtc: bookings.start_time_utc,
      endTimeUtc: bookings.end_time_utc,
      timezone: bookings.timezone,
      status: bookings.status,
      availability: bookings.availability,
      fullName: bookings.full_name,
      email: bookings.email,
      phone: bookings.phone,
      birthDate: bookings.birth_date,
      birthTime: bookings.birth_time,
      birthPlace: bookings.birth_place,
      birthPlaceName: bookings.birth_place_name,
      birthLat: bookings.birth_lat,
      birthLng: bookings.birth_lng,
      birthTimezone: bookings.birth_timezone,
      consentGiven: bookings.consent_given,
      intake: bookings.intake,
      intakeSnapshot: bookings.intake_snapshot,
      joinUrl: bookings.join_url,
      startUrl: bookings.start_url,
      notes: bookings.notes,
      createdAt: bookings.created_at,
      updatedAt: bookings.updated_at,
    })
    .from(bookings)
    .innerJoin(bookingTypes, eq(bookings.booking_type_id, bookingTypes.id))
    .innerJoin(users, eq(bookings.user_id, users.id))
    .where(showArchived ? sql`true` : eq(bookings.archived, false))
    .orderBy(sql`coalesce(${bookings.start_time_utc}, ${bookings.created_at}) desc`);

  return rows.map((row) => serializeBooking(row, now));
}

export async function cancelBooking(
  db: Database,
  input: { bookingId: string; actorUserId: string; actorRole: string; now?: Date },
): Promise<BookingSummary> {
  const now = input.now ?? new Date();
  const booking = await getBookingSummaryById(db, input.bookingId);

  if (!booking) {
    throw createHttpError(404, "Booking not found");
  }

  if (input.actorRole !== "admin" && booking.userId !== input.actorUserId) {
    throw createHttpError(404, "Booking not found");
  }

  if (booking.status === "cancelled") {
    throw createHttpError(400, "Booking is already cancelled");
  }

  if (booking.status === "completed") {
    throw createHttpError(400, "Completed bookings cannot be cancelled");
  }

  const [updated] = await db
    .update(bookings)
    .set({
      status: "cancelled",
      updated_at: new Date(),
    })
    .where(eq(bookings.id, input.bookingId))
    .returning({ id: bookings.id });

  if (!updated) {
    throw createHttpError(404, "Booking not found");
  }

  const summary = await getBookingSummaryById(db, input.bookingId);
  if (!summary) {
    throw createHttpError(500, "Booking cancelled but could not be loaded");
  }

  if (summary.startTimeUtc && summary.endTimeUtc) {
    await sendBookingCancelledNotification({
      bookingId: summary.id,
      userId: summary.userId,
      bookingType: summary.bookingTypeName,
      timezone: summary.timezone,
      startTimeUtc: summary.startTimeUtc.toISOString(),
      endTimeUtc: summary.endTimeUtc.toISOString(),
    });
  }

  return serializeBooking(summary, now);
}

// ---------------------------------------------------------------------------------------------
// Guest pay-first checkout: deferred intake.
//
// Signed-in clients fill the intake BEFORE paying (createBooking above). Guests pay first with
// only an email + name, so the booking is created with an intake placeholder and the real
// intake is submitted afterwards through a per-order token link. completeDeferredBookingIntake
// runs the exact same normalizers/validators as createBooking so a guest booking ends up with
// the same columns, intake and intake_snapshot as a signed-in one ("ready for session booking").
// ---------------------------------------------------------------------------------------------

export const GUEST_INTAKE_SOURCE = "guest_checkout";

export const GUEST_INTAKE_SESSION_TYPES: readonly BookingSessionType[] = [
  "qa_session",
  "mentoring",
  "star_initiation",
  "prime_body_healing",
  "email_session",
  "past_life_akashic",
  "regeneration",
];

/** True when a booking's stored intake is still the guest pay-first placeholder. */
export function isDeferredGuestIntake(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return (value as Record<string, unknown>).intakePending === true;
}

/**
 * Guest Manifestation Monthly: whether the optional $29 first-month add-on was chosen (and priced
 * into Stripe Checkout) at the guest checkout step. Stored on the placeholder intake exactly as the
 * signed-in intake stores it, so createRegenerationCheckoutSession charges it the same way.
 */
/** Placeholder for a paid guest add-on until the guest writes the request on the intake form. */
export const GUEST_MANIFESTATION_ENHANCEMENT_PENDING_TEXT =
  "Pending: the client will share this request on the Services Intake Form after payment.";

export function deferredManifestationEnhancementSelected(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.type !== "regeneration") return false;
  const enhancement = record.manifestationEnhancement;
  return Boolean(enhancement && typeof enhancement === "object" && (enhancement as Record<string, unknown>).selected === true);
}

export function isGuestCheckoutIntake(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return (value as Record<string, unknown>).intakeSource === GUEST_INTAKE_SOURCE;
}

export interface CreateDeferredIntakeBookingInput {
  userId: string;
  bookingTypeId: string;
  fullName?: string | null;
  timezone?: string | null;
  deferPaymentRecord?: boolean;
  /** Manifestation Monthly only: the optional $29 first-month add-on chosen at guest checkout. */
  manifestationEnhancementSelected?: boolean;
  now?: Date;
}

function safeTimeZone(value: string | null | undefined) {
  try {
    return assertValidTimeZone(value ?? "");
  } catch {
    return "UTC";
  }
}

export async function createDeferredIntakeBooking(
  db: Database,
  input: CreateDeferredIntakeBookingInput,
): Promise<BookingSummary> {
  const now = input.now ?? new Date();
  const targetUser = await getTargetUserOrThrow(db, input.userId);
  const { bookingType, sessionType } = await resolveBookingTypeAndSessionType(db, {
    actorUserId: input.userId,
    actorRole: "client",
    bookingTypeId: input.bookingTypeId,
  });
  if (!GUEST_INTAKE_SESSION_TYPES.includes(sessionType)) {
    throw createHttpError(400, "This session is not available for guest checkout.");
  }
  const sessionDurationMinutes = getEnforcedSessionDurationMinutes(sessionType, bookingType.duration_minutes);
  const sessionMetadata = getSessionMetadataTags(sessionType);
  const timezone = safeTimeZone(input.timezone);
  const fullName = typeof input.fullName === "string" && input.fullName.trim() ? input.fullName.trim().slice(0, 200) : null;
  const email = targetUser.email;
  const intake = {
    type: sessionType,
    intakePending: true,
    intakeSource: GUEST_INTAKE_SOURCE,
    // Same shape normalizeManifestationEnhancement produces for the signed-in intake. Guests pay
    // first, so the request text is a marked placeholder until the guest intake form replaces it
    // (the shared intake parser requires text whenever the add-on is selected).
    ...(sessionType === "regeneration"
      ? {
        manifestationEnhancement: input.manifestationEnhancementSelected === true
          ? { version: 1, selected: true, intentions: GUEST_MANIFESTATION_ENHANCEMENT_PENDING_TEXT, priceCents: 2900, currency: "CAD" }
          : { version: 1, selected: false, intentions: null, priceCents: 2900, currency: "CAD" },
      }
      : {}),
  } as unknown as BookingIntakePayload;
  const intakeSnapshot = buildBookingIntakeSnapshot({
    bookingTypeId: bookingType.id,
    sessionType,
    sessionDurationMinutes,
    priceSnapshotCents: bookingType.price_cents,
    priceSnapshotCurrency: bookingType.currency,
    timezone,
    availability: null,
    fullName,
    email,
    phone: null,
    gender: null,
    birthDate: null,
    birthTime: "00:00",
    birthPlace: null,
    birthPlaceName: null,
    birthLat: null,
    birthLng: null,
    birthTimezone: null,
    timezoneSource: "fallback",
    consentGiven: false,
    intake,
    notes: null,
  });

  const paymentMetadata = {
    source: "guest_booking_create",
    bookingTypeId: bookingType.id,
    sessionType,
    sessionDurationMinutes,
    priceSnapshotCents: bookingType.price_cents,
    priceSnapshotCurrency: bookingType.currency,
    price_snapshot_cents: bookingType.price_cents,
    price_snapshot_currency: bookingType.currency,
    sessionTier: sessionMetadata.sessionTier,
    upgradeEligible: sessionMetadata.upgradeEligible,
    upgradeTarget: sessionMetadata.upgradeTarget,
  };

  // Double-clicks / back-button re-submits reuse the same unpaid placeholder booking.
  const reusableBookingId = await findReusablePendingPaymentBooking(db, {
    userId: input.userId,
    bookingTypeId: bookingType.id,
    sessionType,
    intakeSnapshot,
  });
  if (reusableBookingId) {
    const existingPayment = await getReusablePaymentForBooking(db, reusableBookingId);
    if (!existingPayment && input.deferPaymentRecord !== true) {
      await createPaymentRecordForBooking(db, {
        userId: input.userId,
        bookingId: reusableBookingId,
        amountCents: bookingType.price_cents,
        currency: bookingType.currency,
        status: "pending",
        metadata: { ...paymentMetadata, source: "guest_booking_reuse" },
      });
    }
    const existingSummary = await getBookingSummaryById(db, reusableBookingId);
    if (!existingSummary) {
      throw createHttpError(500, "Reusable booking could not be loaded");
    }
    return serializeBooking(existingSummary, now);
  }

  const inserted = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(bookings)
      .values({
        user_id: input.userId,
        booking_type_id: bookingType.id,
        session_type: sessionType,
        start_time_utc: null,
        end_time_utc: null,
        timezone,
        status: "pending_payment",
        availability: null,
        full_name: fullName,
        email,
        phone: null,
        birth_date: null,
        birth_time: "00:00",
        birth_place: null,
        birth_place_name: null,
        birth_lat: null,
        birth_lng: null,
        birth_timezone: null,
        consent_given: false,
        intake,
        intake_snapshot: intakeSnapshot,
        notes: null,
      })
      .returning({ id: bookings.id });

    if (input.deferPaymentRecord !== true) {
      await createPaymentRecordForBooking(tx, {
        userId: input.userId,
        bookingId: created.id,
        amountCents: bookingType.price_cents,
        currency: bookingType.currency,
        status: "pending",
        metadata: paymentMetadata,
      });
    }
    return created;
  });

  const summary = await getBookingSummaryById(db, inserted.id);
  if (!summary) {
    throw createHttpError(500, "Booking created but could not be loaded");
  }
  // No client/admin "booking created" emails here: the intake is not in yet. The post-payment
  // emails (webhook) carry the intake link, and the admin is notified when the intake lands.
  return serializeBooking(summary, now);
}

export interface DeferredBookingIntakeContext {
  id: string;
  userId: string;
  bookingTypeId: string;
  bookingTypeName: string;
  sessionType: BookingSessionType;
  status: BookingStatus;
  durationMinutes: number;
  fullName: string | null;
  email: string | null;
  intakePending: boolean;
  guestCheckout: boolean;
  requiresAvailability: boolean;
  requiresPhone: boolean;
  /** Manifestation Monthly: the $29 first-month add-on was paid for at checkout. */
  manifestationEnhancementSelected: boolean;
}

export async function getDeferredBookingIntakeContext(
  db: Database,
  bookingId: string,
): Promise<DeferredBookingIntakeContext | null> {
  const row = await getBookingSummaryById(db, bookingId);
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    bookingTypeId: row.bookingTypeId,
    bookingTypeName: row.bookingTypeName,
    sessionType: row.sessionType,
    status: row.status,
    durationMinutes: row.durationMinutes,
    fullName: row.fullName,
    email: row.email ?? row.userEmail ?? null,
    intakePending: isDeferredGuestIntake(row.intake),
    guestCheckout: isGuestCheckoutIntake(row.intake),
    requiresAvailability: sessionTypeRequiresAvailabilitySelection(row.sessionType),
    requiresPhone: bookingRequiresPhone(row.sessionType),
    manifestationEnhancementSelected: deferredManifestationEnhancementSelected(row.intake),
  };
}

export type CompleteDeferredBookingIntakeFields = Omit<
  CreateBookingInput,
  "actorUserId" | "actorRole" | "userId" | "bookingTypeId" | "sessionType" | "deferPaymentRecord" | "now" | "email"
>;

/**
 * Fills a guest pay-first booking with the client's intake. Same validation as the signed-in
 * createBooking path (no admin fallbacks). Single use: the UPDATE only matches while the intake
 * placeholder is still pending, so a replayed/raced submit gets a 409.
 */
export async function completeDeferredBookingIntake(
  db: Database,
  input: {
    bookingId: string;
    fields: CompleteDeferredBookingIntakeFields;
    now?: Date;
  },
): Promise<BookingSummary> {
  const now = input.now ?? new Date();
  const row = await getBookingSummaryById(db, input.bookingId);
  if (!row) {
    throw createHttpError(404, "This link has expired or is no longer valid.");
  }
  if (!isDeferredGuestIntake(row.intake)) {
    throw createHttpError(409, "Your intake form has already been received. Contact us if anything needs to change.");
  }
  if (row.status !== "pending_payment" && row.status !== "paid") {
    throw createHttpError(409, "This order can no longer accept an intake form. Please contact us.");
  }

  const bookingType = await getBookingTypeOrThrow(db, row.bookingTypeId);
  const sessionType = row.sessionType;
  const sessionDurationMinutes = getEnforcedSessionDurationMinutes(sessionType, bookingType.duration_minutes);
  const timezone = assertValidTimeZone(input.fields.timezone ?? "");
  const lockedEmail = row.email ?? row.userEmail ?? "";
  const fieldInput: CreateBookingInput = {
    ...input.fields,
    actorUserId: row.userId,
    actorRole: "client",
    bookingTypeId: row.bookingTypeId,
    sessionType,
    // The order's email is fixed at checkout; the intake form cannot redirect it.
    email: lockedEmail,
  };
  const sharedFields = normalizeSharedFields(sessionType, fieldInput, lockedEmail, false, bookingType.id);
  const rawIntake = input.fields.intake && typeof input.fields.intake === "object" && !Array.isArray(input.fields.intake)
    ? { ...(input.fields.intake as Record<string, unknown>), type: sessionType } as Record<string, unknown>
    : { type: sessionType } as Record<string, unknown>;
  if (sessionType === "regeneration") {
    // The $29 add-on is chosen and charged at guest checkout (stored on the placeholder intake).
    // The intake form can't switch it on or off after payment; it only supplies the additional
    // request text, which the signed-in intake requires whenever the add-on is selected.
    const paidAddOn = deferredManifestationEnhancementSelected(row.intake);
    const submitted = rawIntake.manifestationEnhancement;
    const intentions = paidAddOn && submitted && typeof submitted === "object" && !Array.isArray(submitted)
      ? normalizeText((submitted as Record<string, unknown>).intentions)
      : null;
    if (paidAddOn && (!intentions || intentions === GUEST_MANIFESTATION_ENHANCEMENT_PENDING_TEXT)) {
      throw createHttpError(400, "Share the additional manifestation request you would like supported.");
    }
    rawIntake.manifestationEnhancement = paidAddOn
      ? { version: 1, selected: true, intentions }
      : { version: 1, selected: false, intentions: null };
  }
  const { intake, notes } = buildNormalizedIntake(sessionType, rawIntake, input.fields.notes, false, bookingType.id);
  if (sessionType === "prime_body_healing") {
    if (sharedFields.birthDate && !intake.birthDate) intake.birthDate = sharedFields.birthDate;
    if (sharedFields.birthTime && sharedFields.birthTime !== "00:00" && !intake.birthTime) {
      intake.birthTime = sharedFields.birthTime;
    }
    if (sharedFields.birthPlace && !intake.birthPlace) intake.birthPlace = sharedFields.birthPlace;
  }
  if (sharedFields.gender && !intake.gender) {
    intake.gender = sharedFields.gender;
  }
  const normalizedAvailability = normalizeBookingAvailability(input.fields.availability, {
    requireSelection: sessionTypeRequiresAvailabilitySelection(sessionType),
  });
  const storedIntake = {
    ...intake,
    intakeSource: GUEST_INTAKE_SOURCE,
    intakeSubmittedAt: now.toISOString(),
  } as unknown as BookingIntakePayload;
  const intakeSnapshot = buildBookingIntakeSnapshot({
    bookingTypeId: bookingType.id,
    sessionType,
    sessionDurationMinutes,
    priceSnapshotCents: bookingType.price_cents,
    priceSnapshotCurrency: bookingType.currency,
    timezone,
    availability: normalizedAvailability,
    fullName: sharedFields.fullName,
    email: sharedFields.email,
    phone: sharedFields.phone,
    gender: sharedFields.gender,
    birthDate: sharedFields.birthDate,
    birthTime: sharedFields.birthTime,
    birthPlace: sharedFields.birthPlace,
    birthPlaceName: sharedFields.birthplace?.name ?? null,
    birthLat: sharedFields.birthplace?.lat ?? null,
    birthLng: sharedFields.birthplace?.lng ?? null,
    birthTimezone: timezone,
    timezoneSource: sharedFields.timezoneSource,
    consentGiven: sharedFields.consentGiven,
    intake,
    notes,
  });

  await db.transaction(async (tx) => {
    const updated = await tx
      .update(bookings)
      .set({
        timezone,
        availability: normalizedAvailability,
        full_name: sharedFields.fullName,
        email: sharedFields.email,
        phone: sharedFields.phone,
        birth_date: sharedFields.birthDate,
        birth_time: sharedFields.birthTime,
        birth_place: sharedFields.birthPlace,
        birth_place_name: sharedFields.birthplace?.name ?? null,
        birth_lat: sharedFields.birthplace?.lat ?? null,
        birth_lng: sharedFields.birthplace?.lng ?? null,
        birth_timezone: timezone,
        consent_given: sharedFields.consentGiven,
        intake: storedIntake,
        intake_snapshot: intakeSnapshot,
        notes,
        updated_at: now,
      })
      .where(and(
        eq(bookings.id, row.id),
        eq(bookings.user_id, row.userId),
        sql`(${bookings.intake} ->> 'intakePending') = 'true'`,
      ))
      .returning({ id: bookings.id });
    if (updated.length === 0) {
      throw createHttpError(409, "Your intake form has already been received. Contact us if anything needs to change.");
    }
    if (intake.clientImage) {
      await claimBookingIntakeImage(tx, {
        imageId: intake.clientImage.id,
        userId: row.userId,
        bookingId: row.id,
      });
    }
  });

  const summary = await getBookingSummaryById(db, row.id);
  if (!summary) {
    throw createHttpError(500, "Intake saved but the booking could not be loaded");
  }

  void sendAdminNewBookingNotification(db, {
    bookingId: summary.id,
    userId: summary.userId,
    bookingType: formatBookingOrderLabel(summary.bookingTypeName, summary.durationMinutes, summary.sessionType),
    timezone: summary.timezone,
    fullName: summary.fullName,
    email: summary.email ?? summary.userEmail ?? null,
    availability: parseStoredAvailability(summary.availability),
  }).catch(() => {
    logger.error("admin_booking_notification_failed", { bookingId: summary.id });
  });

  return serializeBooking(summary, now);
}

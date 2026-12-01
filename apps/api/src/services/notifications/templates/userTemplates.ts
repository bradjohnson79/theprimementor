import type { GuestOrderEmailLinks, NotificationPayloadMap } from "../events.js";
import {
  buildFrontendUrl,
  money,
  renderInfoCard,
  renderKeyValueTable,
  renderParagraph,
  renderPrimeMentorEmail,
  text,
} from "./emailLayout.js";

interface RenderedTemplate {
  subject: string;
  html: string;
  text?: string;
  templateVersion: string;
}

function formatMentoringCircleDateTime(value: string, timezone: string) {
  if (!value) {
    return "TBD";
  }

  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || "America/Vancouver",
      weekday: "long",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(new Date(value));
  } catch {
    return text(value, "TBD");
  }
}

function formatMentoringCircleTimezone(timezone: string) {
  if (timezone === "America/Vancouver") {
    return "America/Vancouver (Pacific Time)";
  }
  return text(timezone, "America/Vancouver");
}

export function renderShopDigitalFulfillmentTemplate(
  payload: NotificationPayloadMap["shop.digital_fulfillment"],
): RenderedTemplate {
  const product = text(payload.productName, "your digital product");
  const greeting = payload.firstName
    ? `Hi ${payload.firstName},`
    : "Hi,";
  return {
    subject: `Your ${product} Is Ready`,
    templateVersion: "shop-digital-fulfillment-v1",
    html: renderPrimeMentorEmail({
      eyebrow: "Digital Purchase",
      title: "Thank You for Your Order",
      intro: `${greeting} thank you for purchasing ${product}. Your digital product is ready to access.`,
      sections: [
        renderInfoCard(
          "Your download",
          [
            renderParagraph(`${product} is ready. Keep this email so you can return to your download later.`),
            payload.instructions ? renderParagraph(payload.instructions) : "",
          ].join(""),
        ),
        renderInfoCard(
          "Having trouble finding this email?",
          renderParagraph("If you use another device or need to locate this message again, please check your inbox as well as your junk or spam folder."),
        ),
      ],
      callToAction: {
        label: text(payload.downloadLabel, "Download Your Product"),
        url: payload.downloadUrl,
        note: product,
      },
      secondaryCallToAction: {
        label: "Contact support",
        url: buildFrontendUrl("/contact"),
      },
      footerNote: "Need help? Reply to this email or use the Prime Mentor contact page. Thank you, The Prime Mentor — Brad Johnson.",
    }),
  };
}

/**
 * Guest pay-first orders: the purchase is in but the intake usually is not. One template for the
 * post-payment emails so the intake link is the primary action, the guest order page replaces
 * /dashboard (or sign-in for a real account that used guest checkout).
 */
function renderGuestPurchaseTemplate(input: {
  links: GuestOrderEmailLinks;
  subjectPrefix: string;
  templateVersion: string;
  rows: Array<{ label: string; value: string | null | undefined }>;
  detailNote?: string | null;
  footerNote?: string | null;
}): RenderedTemplate {
  const { links } = input;
  const product = text(links.productLabel, "your order");
  const formLabel = links.intakeKind === "reports" ? "Divin8 Reports Intake Form" : "Services Intake Form";
  const viewAction = links.orderPageUrl
    ? { label: "View your order", url: links.orderPageUrl }
    : links.dashboardUrl
      ? { label: "Sign in to your account", url: links.dashboardUrl }
      : undefined;
  const intakePending = Boolean(links.intakeUrl);
  const sections = [
    renderInfoCard("Order details", renderKeyValueTable(input.rows)),
    intakePending
      ? renderParagraph(
        links.intakeKind === "reports"
          ? `Next step: complete your ${formLabel} with your full name and birth details. Your report is prepared as soon as it is in.`
          : `Next step: complete your ${formLabel} with your full name, birth details, availability and (optionally) a photo, so everything is ready for your session.`,
      )
      : renderParagraph("We have your intake form. There is nothing else you need to do right now."),
  ];
  if (input.detailNote) sections.push(renderParagraph(input.detailNote));
  if (intakePending) {
    sections.push(renderParagraph("This link is private to your order. If it ever stops working, use the order page link below or reply to this email."));
  }
  return {
    subject: `${input.subjectPrefix} - ${product}`,
    templateVersion: input.templateVersion,
    html: renderPrimeMentorEmail({
      eyebrow: "Purchase Confirmed",
      title: intakePending ? "Thank you! One more step" : "Thank you for your purchase",
      intro: `We have received your purchase of ${product}.`,
      sections,
      callToAction: intakePending
        ? { label: `Complete your ${formLabel}`, url: links.intakeUrl as string }
        : viewAction,
      secondaryCallToAction: intakePending ? viewAction : { label: "Contact Support", url: buildFrontendUrl("/contact") },
      footerNote: input.footerNote ?? "If you have any questions, simply reply to this email and we will help.",
    }),
  };
}

function guestDetailNote(sessionType: string | null | undefined) {
  if (sessionType === "email_session" || sessionType === "past_life_akashic") {
    return "This session is completed offline. There is no calendar appointment. Brad will email the completed MP3 recording when it is ready.";
  }
  if (sessionType === "prime_body_healing") {
    return "Brad will review your details and email a booking window for Level 1 Live, or a delivery turnaround for Level 1 Pre-Recorded and Level 2.";
  }
  if (sessionType === "star_initiation") {
    return "Once your intake is in, Adronis will meet you for a private Star Initiation of about 20–30 minutes on Zoom or by phone, using the availability you selected. If you reply to this email, your message will be responded to within 24 hours.";
  }
  if (sessionType === "qa_session" || sessionType === "mentoring" || sessionType === "regeneration") {
    return "Once your intake is in, Brad will review it and follow up with the scheduling details based on your availability.";
  }
  return null;
}

export function renderPaymentSucceededTemplate(
  payload: NotificationPayloadMap["payment.succeeded"],
): RenderedTemplate {
  if (payload.guestLinks) {
    return renderGuestPurchaseTemplate({
      links: payload.guestLinks,
      subjectPrefix: "Payment received",
      templateVersion: "guest-payment-succeeded-v1",
      rows: [
        { label: "Product", value: payload.guestLinks.productLabel },
        { label: "Amount", value: money(payload.amount, payload.currency) },
        { label: "Payment reference", value: text(payload.paymentId, "Unavailable") },
        { label: "Order ID", value: payload.orderId ?? undefined },
      ],
    });
  }
  const product = text(payload.product, "your order");
  return {
    subject: `Payment received for ${product}`,
    templateVersion: "payment-succeeded-v2",
    html: renderPrimeMentorEmail({
      eyebrow: "Payment Confirmed",
      title: "Your order is confirmed",
      intro: `We have received your payment for ${product}. Thank you for moving forward with The Prime Mentor.`,
      sections: [
        renderInfoCard(
          "Payment summary",
          renderKeyValueTable([
            { label: "Product", value: product },
            { label: "Amount", value: money(payload.amount, payload.currency) },
            { label: "Payment reference", value: text(payload.paymentId, "Unavailable") },
            { label: "Order ID", value: payload.orderId ?? undefined },
          ]),
        ),
        renderParagraph("You can continue exploring sessions, reports, and mentoring opportunities from the main site whenever you are ready."),
      ],
      callToAction: {
        label: "Visit The Prime Mentor",
        url: buildFrontendUrl("/"),
      },
      secondaryCallToAction: {
        label: "Explore Sessions",
        url: buildFrontendUrl("/sessions"),
      },
      footerNote: "If you have any billing questions, simply reply to this email and we will help.",
    }),
  };
}

export function renderPaymentFailedTemplate(
  payload: NotificationPayloadMap["payment.failed"],
): RenderedTemplate {
  const product = text(payload.product, "your order");
  return {
    subject: `Payment issue for ${product}`,
    templateVersion: "payment-failed-v2",
    html: renderPrimeMentorEmail({
      eyebrow: "Payment Issue",
      title: "We could not complete your payment",
      intro: `Your payment for ${product} did not go through. The good news is that you can review the details and try again when ready.`,
      sections: [
        renderInfoCard(
          "What we know",
          renderKeyValueTable([
            { label: "Product", value: product },
            { label: "Amount", value: money(payload.amount, payload.currency) },
            { label: "Reason", value: text(payload.reason, "Unavailable") },
            { label: "Payment reference", value: text(payload.paymentId, "Unavailable") },
          ]),
        ),
        renderParagraph("If the issue continues, reply to this email and we will help you complete the next step."),
      ],
      callToAction: {
        label: "Contact Support",
        url: buildFrontendUrl("/contact"),
      },
      secondaryCallToAction: {
        label: "Return to The Prime Mentor",
        url: buildFrontendUrl("/"),
      },
      footerNote: "Payment links, session access, and report delivery only continue after the payment is successfully confirmed.",
    }),
  };
}

const SESSION_24H_FOOTER = "If you do not hear from Brad Johnson within 24 hours, please contact us through our Contact page.";
const REPLY_WITHIN_24_HOURS = "If you reply to this email, your message will be responded to within 24 hours.";

function formatDurationLabel(minutes: number | null | undefined) {
  return typeof minutes === "number" && minutes > 0 ? `${minutes} Minutes` : "Selected duration";
}

function renderIntakeSummary(lines: string[] | undefined) {
  if (!lines?.length) {
    return renderParagraph("No additional intake details were submitted beyond the core booking information.");
  }

  return lines.map((line) => renderParagraph(line)).join("");
}

function renderQaSessionBookingCreatedTemplate(
  payload: NotificationPayloadMap["booking.created"],
): RenderedTemplate {
  const durationLabel = formatDurationLabel(payload.durationMinutes);
  return {
    subject: `Q&A Session confirmed - ${durationLabel}`,
    templateVersion: "qa-session-confirmed-v1",
    html: renderPrimeMentorEmail({
      eyebrow: "Purchase Confirmed",
      title: "Your Q&A Session is confirmed",
      intro: "Your Q&A Session purchase and intake have been received. Brad will review your questions and follow up with the next scheduling details.",
      sections: [
        renderInfoCard(
          "Session details",
          renderKeyValueTable([
            { label: "Client", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
            { label: "Duration", value: durationLabel },
            { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
            { label: "Purchase", value: "Confirmed" },
          ]),
        ),
        renderInfoCard("Intake summary", renderIntakeSummary(payload.intakeSummaryLines)),
        renderParagraph("Support instructions: keep this email for your records. If you need to update anything important before Brad contacts you, use the Contact page and include your booking reference."),
      ],
      callToAction: {
        label: "Contact Support",
        url: buildFrontendUrl("/contact"),
      },
      secondaryCallToAction: {
        label: "Return to Dashboard",
        url: buildFrontendUrl("/dashboard"),
      },
      footerNote: SESSION_24H_FOOTER,
    }),
  };
}

function renderMentoringSessionBookingCreatedTemplate(
  payload: NotificationPayloadMap["booking.created"],
): RenderedTemplate {
  const durationLabel = formatDurationLabel(payload.durationMinutes);
  return {
    subject: `Mentoring Session confirmed - ${durationLabel}`,
    templateVersion: "mentoring-session-confirmed-v1",
    html: renderPrimeMentorEmail({
      eyebrow: "Purchase Confirmed",
      title: "Your Mentoring Session is confirmed",
      intro: "Your Mentoring Session purchase and intake have been received. Brad will review your blueprint details, goals, and session context before following up with scheduling details.",
      sections: [
        renderInfoCard(
          "Session details",
          renderKeyValueTable([
            { label: "Client", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
            { label: "Duration", value: durationLabel },
            { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
            { label: "Purchase", value: "Confirmed" },
          ]),
        ),
        renderInfoCard("Intake summary", renderIntakeSummary(payload.intakeSummaryLines)),
        renderParagraph("Mentoring expectations: this session is guided by Brad Johnson and is designed to explore your blueprint, clarify goals, and identify practical next steps for integration."),
        renderParagraph("Support instructions: keep this email for your records. If any important detail changes before Brad contacts you, use the Contact page and include your booking reference."),
      ],
      callToAction: {
        label: "Contact Support",
        url: buildFrontendUrl("/contact"),
      },
      secondaryCallToAction: {
        label: "Return to Dashboard",
        url: buildFrontendUrl("/dashboard"),
      },
      footerNote: SESSION_24H_FOOTER,
    }),
  };
}

function renderStarInitiationBookingCreatedTemplate(
  payload: NotificationPayloadMap["booking.created"],
): RenderedTemplate {
  return {
    subject: "Star Initiation Session confirmed — $99 CAD",
    templateVersion: "star-initiation-confirmed-v1",
    html: renderPrimeMentorEmail({
      eyebrow: "Purchase Confirmed",
      title: "Your Star Initiation Session is confirmed",
      intro: "Your Star Initiation Session with Adronis is confirmed. This private appointment is approximately 20–30 minutes and is held on Zoom or by phone.",
      sections: [
        renderInfoCard(
          "Session details",
          renderKeyValueTable([
            { label: "Client", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
            { label: "Service", value: payload.bookingType ?? "Star Initiation Session" },
            { label: "Duration", value: "20–30 minutes" },
            { label: "Price", value: "$99.00 CAD" },
            { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
            { label: "Purchase", value: "Confirmed" },
          ]),
        ),
        renderInfoCard("Intake summary", renderIntakeSummary(payload.intakeSummaryLines)),
        renderParagraph("Adronis will use the availability and session method you selected. This is a spiritual service. Experiences are personal, and individual outcomes are not guaranteed."),
        renderParagraph(REPLY_WITHIN_24_HOURS),
      ],
      callToAction: {
        label: "Contact Support",
        url: buildFrontendUrl("/contact"),
      },
      secondaryCallToAction: {
        label: "Return to Dashboard",
        url: buildFrontendUrl("/dashboard"),
      },
      footerNote: SESSION_24H_FOOTER,
    }),
  };
}

export function renderBookingCreatedTemplate(
  payload: NotificationPayloadMap["booking.created"],
): RenderedTemplate {
  if (payload.guestLinks) {
    return renderGuestPurchaseTemplate({
      links: payload.guestLinks,
      subjectPrefix: "Purchase confirmed",
      templateVersion: "guest-booking-confirmed-v1",
      rows: [
        { label: "Client", value: payload.fullName ?? undefined },
        { label: "Email", value: payload.email ?? undefined },
        { label: "Service", value: payload.bookingType ?? payload.guestLinks.productLabel },
        { label: "Duration", value: payload.sessionType === "star_initiation" ? "20–30 minutes" : (payload.durationMinutes ? formatDurationLabel(payload.durationMinutes) : undefined) },
        { label: "Price", value: payload.sessionType === "star_initiation" ? "$99.00 CAD" : undefined },
        { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
      ],
      detailNote: guestDetailNote(payload.sessionType),
      footerNote: payload.sessionType === "star_initiation" ? REPLY_WITHIN_24_HOURS : undefined,
    });
  }
  if (payload.purchaseConfirmed && payload.sessionType === "qa_session") {
    return renderQaSessionBookingCreatedTemplate(payload);
  }
  if (payload.purchaseConfirmed && payload.sessionType === "mentoring") {
    return renderMentoringSessionBookingCreatedTemplate(payload);
  }
  if (payload.purchaseConfirmed && payload.sessionType === "star_initiation") {
    return renderStarInitiationBookingCreatedTemplate(payload);
  }
  if (payload.purchaseConfirmed && (payload.sessionType === "email_session" || payload.sessionType === "past_life_akashic")) {
    const serviceName = payload.sessionType === "email_session" ? "Email Session" : "Past Life Akashic Reading";
    return {
      subject: `${serviceName} purchase confirmed`,
      templateVersion: payload.sessionType === "email_session" ? "email-session-confirmed-v1" : "past-life-akashic-confirmed-v1",
      html: renderPrimeMentorEmail({
        eyebrow: "Purchase Confirmed",
        title: `Your ${serviceName} is confirmed`,
        intro: `Your ${serviceName} purchase and intake have been received. This session is completed offline. There is no calendar appointment. Brad will email the completed MP3 recording when it is ready.`,
        sections: [
          renderInfoCard(
            "Order details",
            renderKeyValueTable([
              { label: "Client", value: payload.fullName ?? undefined },
              { label: "Email", value: payload.email ?? undefined },
              { label: "Service", value: payload.bookingType ?? serviceName },
              { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
              { label: "Purchase", value: "Confirmed" },
              { label: "Delivery", value: "MP3 by email when ready" },
            ]),
          ),
          renderInfoCard("Intake summary", renderIntakeSummary(payload.intakeSummaryLines)),
        ],
        callToAction: {
          label: "Contact Support",
          url: buildFrontendUrl("/contact"),
        },
        secondaryCallToAction: {
          label: "Return to Dashboard",
          url: buildFrontendUrl("/dashboard"),
        },
        footerNote: "Keep this email for your records. You do not need to book a time slot.",
      }),
    };
  }
  if (payload.purchaseConfirmed && payload.sessionType === "prime_body_healing") {
    return {
      subject: "Prime Body Healing purchase confirmed",
      templateVersion: "prime-body-healing-confirmed-v1",
      html: renderPrimeMentorEmail({
        eyebrow: "Purchase Confirmed",
        title: "Your Prime Body Healing order is confirmed",
        intro: "Your Prime Body Healing purchase and intake have been received. Brad will review your details and email a booking window for Level 1 Live, or a delivery turnaround based on available dates for Level 1 Pre-Recorded and Level 2.",
        sections: [
          renderInfoCard(
            "Order details",
            renderKeyValueTable([
              { label: "Client", value: payload.fullName ?? undefined },
              { label: "Email", value: payload.email ?? undefined },
              { label: "Service", value: payload.bookingType ?? "Prime Body Healing" },
              { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
              { label: "Purchase", value: "Confirmed" },
            ]),
          ),
          renderInfoCard("Intake summary", renderIntakeSummary(payload.intakeSummaryLines)),
        ],
        callToAction: {
          label: "Contact Support",
          url: buildFrontendUrl("/contact"),
        },
        secondaryCallToAction: {
          label: "Return to Dashboard",
          url: buildFrontendUrl("/dashboard"),
        },
        footerNote: SESSION_24H_FOOTER,
      }),
    };
  }

  const bookingLabel = text(payload.eventTitle ?? payload.bookingType, "your booking");
  return {
    subject: `Booking request received for ${bookingLabel}`,
    templateVersion: "booking-created-v3",
    html: renderPrimeMentorEmail({
      eyebrow: "Booking Request",
      title: "Your booking request is in",
      intro: `We have recorded your ${bookingLabel} request and will follow the next confirmation step from here.`,
      sections: [
        renderInfoCard(
          "Request details",
          renderKeyValueTable([
            { label: "Booking", value: bookingLabel },
            { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
            { label: "Timezone", value: text(payload.timezone, "TBD") },
            { label: "Name", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
          ]),
        ),
        renderParagraph("You do not need to take any additional action right now unless we contact you for a follow-up."),
      ],
      callToAction: {
        label: "Explore Sessions",
        url: buildFrontendUrl("/sessions"),
      },
      secondaryCallToAction: {
        label: "Visit The Prime Mentor",
        url: buildFrontendUrl("/"),
      },
      footerNote: "You will receive another email when your booking is fully confirmed or if we need anything else from you.",
    }),
  };
}

export function renderBookingConfirmedTemplate(
  payload: NotificationPayloadMap["booking.confirmed"],
): RenderedTemplate {
  const bookingLabel = text(payload.eventTitle ?? payload.bookingType, "your booking");
  const primaryUrl = payload.joinUrl || (payload.accessPagePath ? buildFrontendUrl(payload.accessPagePath) : buildFrontendUrl("/events/mentoring-circle"));
  const accessNote = payload.accessPagePath
    ? `You can also find your access anytime at ${payload.accessPagePath}.`
    : "If you need help accessing your event, reply to this email and we will help.";
  return {
    subject: `${bookingLabel} confirmed`,
    templateVersion: "booking-confirmed-v3",
    html: renderPrimeMentorEmail({
      eyebrow: "Booking Confirmed",
      title: "Your session access is ready",
      intro: `Your ${bookingLabel} booking is confirmed. Below are the key details you will want to keep handy.`,
      sections: [
        renderInfoCard(
          "Event details",
          renderKeyValueTable([
            { label: "Booking", value: bookingLabel },
            { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
            { label: "Start", value: text(payload.startTimeUtc, "TBD") },
            { label: "End", value: text(payload.endTimeUtc, "TBD") },
            { label: "Timezone", value: text(payload.timezone, "TBD") },
            { label: "Name", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
            { label: "Join link", value: payload.joinUrl ?? undefined },
          ]),
        ),
        renderParagraph(accessNote),
      ],
      callToAction: {
        label: payload.joinUrl ? "Open Join Link" : "View Access Details",
        url: primaryUrl,
        note: payload.joinUrl ? "Use this button when it is time to join." : undefined,
      },
      secondaryCallToAction: {
        label: "Open Mentoring Circle Page",
        url: payload.accessPagePath ? buildFrontendUrl(payload.accessPagePath) : buildFrontendUrl("/events/mentoring-circle"),
      },
      footerNote: "Please arrive a few minutes early so you can settle in before the session begins.",
    }),
  };
}

export function renderMentoringCircleConfirmedTemplate(
  payload: NotificationPayloadMap["mentoring_circle.confirmed"],
): RenderedTemplate {
  const eventTitle = text(payload.eventTitle, "Mentoring Circle");
  const eventTime = formatMentoringCircleDateTime(payload.startTimeUtc, payload.timezone);
  return {
    subject: `${eventTitle} access confirmed`,
    templateVersion: "mentoring-circle-confirmed-v1",
    html: renderPrimeMentorEmail({
      eyebrow: "Mentoring Circle Confirmed",
      title: "Your Mentoring Circle access is ready",
      intro: `Your seat for ${eventTitle} is confirmed. Keep this email nearby so you have the webinar details and Zoom link ready for the session.`,
      sections: [
        renderInfoCard(
          "Event details",
          renderKeyValueTable([
            { label: "Event", value: eventTitle },
            { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
            { label: "Starts", value: eventTime },
            { label: "Ends", value: formatMentoringCircleDateTime(payload.endTimeUtc, payload.timezone) },
            { label: "Timezone", value: formatMentoringCircleTimezone(payload.timezone) },
            { label: "Name", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
            { label: "Zoom link", value: payload.joinUrl },
          ]),
        ),
        renderParagraph("This is the event email for your Mentoring Circle purchase. The Zoom registration link above is the link to use for this session."),
        renderParagraph("You will also receive reminder emails 24 hours before the event and again 1 hour before it begins."),
      ],
      callToAction: {
        label: "Open Zoom Link",
        url: payload.joinUrl,
        note: "Open this link to complete Zoom registration and join the event flow for this month.",
      },
      secondaryCallToAction: {
        label: "Open Mentoring Circle Page",
        url: buildFrontendUrl(payload.accessPagePath || "/mentoring-circle"),
      },
      footerNote: "Please arrive a few minutes early so you can settle in before the Mentoring Circle begins.",
    }),
  };
}

function renderMentoringCircleReminderTemplate(
  payload: NotificationPayloadMap["mentoring_circle.reminder_24h"] | NotificationPayloadMap["mentoring_circle.reminder_1h"],
  input: {
    subjectPrefix: string;
    eyebrow: string;
    title: string;
    intro: string;
    templateVersion: string;
    footerNote: string;
  },
): RenderedTemplate {
  const eventTitle = text(payload.eventTitle, "Mentoring Circle");
  return {
    subject: `${input.subjectPrefix}: ${eventTitle}`,
    templateVersion: input.templateVersion,
    html: renderPrimeMentorEmail({
      eyebrow: input.eyebrow,
      title: input.title,
      intro: input.intro,
      sections: [
        renderInfoCard(
          "Reminder details",
          renderKeyValueTable([
            { label: "Event", value: eventTitle },
            { label: "Booking reference", value: text(payload.bookingId, "Unavailable") },
            { label: "Starts", value: formatMentoringCircleDateTime(payload.startTimeUtc, payload.timezone) },
            { label: "Timezone", value: formatMentoringCircleTimezone(payload.timezone) },
            { label: "Name", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
            { label: "Zoom link", value: payload.joinUrl },
          ]),
        ),
        renderParagraph("If you need to re-open your event details later, you can also access them from your Mentoring Circle page."),
      ],
      callToAction: {
        label: "Open Zoom Link",
        url: payload.joinUrl,
      },
      secondaryCallToAction: {
        label: "Open Mentoring Circle Page",
        url: buildFrontendUrl(payload.accessPagePath || "/mentoring-circle"),
      },
      footerNote: input.footerNote,
    }),
  };
}

export function renderMentoringCircleReminder24hTemplate(
  payload: NotificationPayloadMap["mentoring_circle.reminder_24h"],
): RenderedTemplate {
  const eventTitle = text(payload.eventTitle, "Mentoring Circle");
  return renderMentoringCircleReminderTemplate(payload, {
    subjectPrefix: "Mentoring Circle tomorrow",
    eyebrow: "24 Hour Reminder",
    title: "Your Mentoring Circle begins tomorrow",
    intro: `${eventTitle} begins in approximately 24 hours. This is your reminder to keep your Zoom link ready and set aside space for the session.`,
    templateVersion: "mentoring-circle-reminder-24h-v1",
    footerNote: "A final reminder will be sent about 1 hour before the event begins.",
  });
}

export function renderMentoringCircleReminder1hTemplate(
  payload: NotificationPayloadMap["mentoring_circle.reminder_1h"],
): RenderedTemplate {
  const eventTitle = text(payload.eventTitle, "Mentoring Circle");
  return renderMentoringCircleReminderTemplate(payload, {
    subjectPrefix: "Mentoring Circle starts in 1 hour",
    eyebrow: "1 Hour Reminder",
    title: "Your Mentoring Circle starts soon",
    intro: `${eventTitle} begins in about 1 hour. Use the Zoom link below when you are ready to enter the webinar.`,
    templateVersion: "mentoring-circle-reminder-1h-v1",
    footerNote: "If you have trouble opening the Zoom link, reply to this email before the event begins and we will help.",
  });
}

export function renderWebinarConfirmedTemplate(
  payload: NotificationPayloadMap["webinar.confirmed"],
): RenderedTemplate {
  const eventTitle = text(payload.eventTitle, "Adronis: From Disclosure to Contact");
  const greeting = payload.firstName
    ? `Hi ${payload.firstName},`
    : "Hi,";
  const amount = `$${((payload.amountCents ?? 1499) / 100).toFixed(2)} ${(payload.currency ?? "CAD").toUpperCase()}`;
  const subject = eventTitle === "Adronis: From Disclosure to Contact"
    ? "Your Adronis Webinar Registration — From Disclosure to Contact"
    : `You’re Registered — ${eventTitle}`;
  const zoomUrl = payload.zoomRegistrationUrl;
  const directJoin = zoomUrl.includes("/j/");
  return {
    subject,
    templateVersion: "webinar-confirmed-v1",
    html: renderPrimeMentorEmail({
      eyebrow: "Webinar Registration Confirmed",
      title: "Thank You for Registering",
      intro: directJoin
        ? `${greeting} your purchase through The Prime Mentor is complete. Use the Zoom link below to join the live webinar.`
        : `${greeting} your purchase through The Prime Mentor is complete. Complete Zoom attendee registration next so you can receive Zoom’s meeting access details.`,
      sections: [
        renderInfoCard(
          "Event details",
          renderKeyValueTable([
            { label: "Webinar", value: eventTitle },
            { label: "Presenter", value: text(payload.presenter, "Brad Johnson") },
            { label: "Date", value: text(payload.displayDate, "Saturday, September 12, 2026") },
            { label: "Time", value: text(payload.displayTime, "10:00 AM Pacific / 1:00 PM Eastern") },
            { label: "Price paid", value: amount },
            { label: "Name", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
          ]),
        ),
        ...(directJoin
          ? [
            renderParagraph("Your place is confirmed. Join with the Zoom link below when the webinar begins."),
            renderParagraph(`Zoom link: ${zoomUrl}`),
          ]
          : [
            renderParagraph("Purchasing through The Prime Mentor grants access to the Zoom registration link. It does not automatically register you as a Zoom attendee or issue a Zoom join link."),
            renderParagraph("Please complete Zoom registration before the event. Zoom will send its own meeting-access details after you register there."),
            renderParagraph(`Zoom registration URL: ${zoomUrl}`),
          ]),
      ],
      callToAction: directJoin
        ? {
          label: "Join on Zoom",
          url: zoomUrl,
          note: "Opens the Zoom meeting in a new window.",
        }
        : {
          label: "Complete Your Zoom Registration",
          url: zoomUrl,
          note: "Opens Zoom’s attendee registration page in a new window.",
        },
      secondaryCallToAction: {
        label: "Open Your Webinar Access Page",
        url: buildFrontendUrl(payload.accessPagePath || "/webinars/adronis-disclosure-to-contact/thank-you"),
      },
      footerNote: "Need help? Visit theprimementor.com/contact or reply to this email. The Prime Mentor support team can resend your registration details if needed.",
    }),
  };
}

export function renderStarFamilyWebinarConfirmedTemplate(
  payload: NotificationPayloadMap["star_family_webinar.confirmed"],
): RenderedTemplate {
  const eventTitle = text(payload.eventTitle, "Adronis: Star Family Communion");
  const greeting = payload.firstName ? `Hi ${payload.firstName},` : "Hi,";
  const amount = `$${((payload.amountCents ?? 1499) / 100).toFixed(2)} ${(payload.currency ?? "CAD").toUpperCase()}`;
  const dashboardUrl = buildFrontendUrl(payload.dashboardPath || "/dashboard/webinars");
  return {
    subject: "You’re Registered — Adronis: Star Family Communion",
    templateVersion: "star-family-webinar-confirmed-v1",
    html: renderPrimeMentorEmail({
      eyebrow: "Live Webinar Registration",
      title: "You’re Registered for Adronis: Star Family Communion",
      intro: `${greeting} thank you for registering. Your payment was successful, and your place in the live webinar is confirmed.`,
      sections: [
        renderInfoCard(
          "Event details",
          renderKeyValueTable([
            { label: "Webinar", value: eventTitle },
            { label: "Date", value: text(payload.displayDate, "Saturday, October 17, 2026") },
            { label: "Time", value: text(payload.displayTime, "10:00 AM Pacific / 1:00 PM Eastern") },
            { label: "Amount paid", value: amount },
            { label: "Reference", value: payload.bookingId },
            { label: "Name", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
          ]),
        ),
        renderParagraph("This webinar is held live on Zoom. Complete the Zoom registration form so Zoom can send your personal meeting access details and reminders."),
        renderParagraph(`Zoom registration URL: ${payload.zoomRegistrationUrl}`),
        renderParagraph("Your registration includes the complete recording of Adronis: Star Family Communion at no additional cost. After the recording has been prepared, it will appear under Dashboard → Webinars."),
      ],
      callToAction: {
        label: "Register on Zoom",
        url: payload.zoomRegistrationUrl,
        note: "Opens Zoom’s attendee registration page.",
      },
      secondaryCallToAction: {
        label: "View My Webinars",
        url: dashboardUrl,
      },
      footerNote: "Need help? Visit https://theprimementor.com/#contact or reply to this email.",
    }),
  };
}

export function renderOnDemandWebinarConfirmedTemplate(
  payload: NotificationPayloadMap["on_demand_webinar.confirmed"],
): RenderedTemplate {
  const eventTitle = text(payload.eventTitle, "Adronis: From Disclosure to Contact");
  const greeting = payload.firstName?.trim()
    ? `Hi ${payload.firstName.trim()},`
    : "Hi,";
  const amount = `$${((payload.amountCents ?? 799) / 100).toFixed(2)} ${(payload.currency ?? "CAD").toUpperCase()}`;
  const watchUrl = buildFrontendUrl(payload.watchPath || "/dashboard/webinars/adronis-disclosure-to-contact-on-demand");
  const purchasedAt = payload.purchasedAt
    ? new Intl.DateTimeFormat("en-CA", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "America/Los_Angeles",
    }).format(new Date(payload.purchasedAt))
    : "Today";
  const textBody = [
    `${greeting}`,
    "",
    `Your Adronis on-demand webinar is ready. Watch ${eventTitle} anytime in Dashboard → Webinars.`,
    "",
    `Amount paid: ${amount}`,
    `Purchase date: ${purchasedAt}`,
    `Order reference: ${text(payload.orderRef, "Unavailable")}`,
    "",
    `Watch My Webinar: ${watchUrl}`,
    "",
    "Need help? Visit theprimementor.com/contact or reply to this email.",
  ].join("\n");

  return {
    subject: "Your Adronis On-Demand Webinar Is Ready",
    templateVersion: "on-demand-webinar-confirmed-v1",
    text: textBody,
    html: renderPrimeMentorEmail({
      eyebrow: "On-Demand Webinar Ready",
      title: "Your Adronis On-Demand Webinar Is Ready",
      intro: `${greeting} your purchase is complete. You can watch the recording any time in Dashboard → Webinars.`,
      sections: [
        renderInfoCard(
          "Purchase details",
          renderKeyValueTable([
            { label: "Webinar", value: eventTitle },
            { label: "Amount paid", value: amount },
            { label: "Purchase date", value: purchasedAt },
            { label: "Order reference", value: text(payload.orderRef, "Unavailable") },
            { label: "Email", value: payload.email ?? undefined },
          ]),
        ),
        renderParagraph("Open Dashboard → Webinars to start watching. Your access stays in your account."),
      ],
      callToAction: {
        label: "Watch My Webinar",
        url: watchUrl,
      },
      footerNote: "Need help? Visit theprimementor.com/contact or reply to this email. The Prime Mentor support team can help you find your webinar.",
    }),
  };
}

export function renderReportGeneratedTemplate(
  payload: NotificationPayloadMap["report.generated"],
): RenderedTemplate {
  const title = text(payload.title, "Your report");
  return {
    subject: `${title} is ready`,
    templateVersion: "report-generated-v2",
    html: renderPrimeMentorEmail({
      eyebrow: "Report Ready",
      title: "Your report is available",
      intro: `Your ${title} has been generated and is ready for review inside The Prime Mentor.`,
      sections: [
        renderInfoCard(
          "Report details",
          renderKeyValueTable([
            { label: "Title", value: title },
            { label: "Report reference", value: text(payload.reportId, "Unavailable") },
            { label: "Order ID", value: text(payload.orderId, "Unavailable") },
            { label: "Tier", value: text(payload.reportTier, "standard") },
            { label: "Name", value: payload.fullName ?? undefined },
            { label: "Email", value: payload.email ?? undefined },
          ]),
        ),
        renderParagraph("When you open the report, take your time with the first read-through and note any sections you want to revisit more deeply."),
      ],
      callToAction: {
        label: "View Reports",
        url: buildFrontendUrl("/reports"),
      },
      secondaryCallToAction: {
        label: "Return to The Prime Mentor",
        url: buildFrontendUrl("/"),
      },
      footerNote: "If you would like help integrating the insights from your report, reply to this email or book a session.",
    }),
  };
}

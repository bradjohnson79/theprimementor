import type { FastifyInstance, FastifyRequest } from "fastify";
import { sql } from "drizzle-orm";
import { expressAmountCents, isExpressServiceId, validateExpressCheckout, type ExpressCheckoutInput } from "@wisdom/utils";
import { ok, sendApiError } from "../apiContract.js";
import { requireAuth } from "../middleware/auth.js";
import { requireAdmin, requireDatabase } from "../routeAssertions.js";
import { createHttpError } from "../services/booking/errors.js";
import { reviewExpressDeadlines, planExpressReminderEmails, type ExpressOrderRecord, type NotificationRow } from "../services/express/expressFulfillment.js";
import { resolveAdminExpressEmail } from "../services/express/expressEmail.js";
import { createExpressCheckoutSession } from "../services/express/expressStripe.js";
import { quoteExpressPromo } from "../services/promoCodeService.js";

function assertExpressCron(request: FastifyRequest) {
  const configuredSecrets = [
    process.env.EXPRESS_CRON_SECRET?.trim(),
    process.env.CRON_SECRET?.trim(),
    process.env.INTERNAL_API_SECRET?.trim(),
  ].filter((value): value is string => Boolean(value));
  if (configuredSecrets.length === 0) {
    throw createHttpError(503, "Express reminder route secret is not configured");
  }
  const header = request.headers["x-cron-secret"];
  const bearer = request.headers.authorization?.replace(/^Bearer\s+/i, "").trim();
  const provided = typeof header === "string" && header.trim() ? header.trim() : bearer;
  if (!provided || !configuredSecrets.includes(provided)) {
    throw createHttpError(401, "Unauthorized");
  }
}

function checkoutDisabled() {
  return process.env.EXPRESS_CHECKOUT_ENABLED !== "true";
}

async function startExpressCheckout(app: FastifyInstance, body: ExpressCheckoutInput & { promoCode?: string }) {
  const result = validateExpressCheckout(body);
  if (!result.ok) return { error: result.errors.join(" ") };
  const promoCode = body.promoCode?.trim();
  const promo = promoCode
    ? await quoteExpressPromo(requireDatabase(app.db), {
      code: promoCode,
      serviceId: body.serviceId,
      amountCents: result.amountCents,
    })
    : null;
  if (promo && !promo.valid) return { error: promo.message || "This promo code does not apply" };
  const session = await createExpressCheckoutSession(body, promo?.stripePromotionCodeId && promo.promoCodeId && promo.code
    ? { code: promo.code, promoCodeId: promo.promoCodeId, stripePromotionCodeId: promo.stripePromotionCodeId }
    : null);
  return {
    data: {
      amountCents: promo?.finalEstimateCents ?? result.amountCents,
      currency: "CAD",
      requiresPayment: true,
      sessionId: session.id,
      url: session.url,
    },
  };
}

export async function expressRoutes(app: FastifyInstance) {
  app.post("/express/promo-quote", async (request, reply) => {
    const body = request.body as { code?: string; serviceId?: string; transcription?: boolean; quantity?: number };
    if (!isExpressServiceId(body.serviceId)) return sendApiError(reply, 400, "Choose an Express service.");
    if (!body.code?.trim()) return sendApiError(reply, 400, "Enter a promo code.");
    let amountCents: number;
    try {
      amountCents = expressAmountCents(body.serviceId, body.transcription === true, body.quantity ?? 1);
    } catch (error) {
      return sendApiError(reply, 400, error instanceof Error ? error.message : "Choose a quantity from 1 to 3.");
    }
    const quote = await quoteExpressPromo(requireDatabase(app.db), {
      code: body.code,
      serviceId: body.serviceId,
      amountCents,
    });
    return ok({ data: quote });
  });

  app.post("/guest/express-checkout", async (request, reply) => {
    if (checkoutDisabled()) {
      return sendApiError(reply, 503, "Express checkout is waiting for the isolated API");
    }
    const started = await startExpressCheckout(app, request.body as ExpressCheckoutInput & { promoCode?: string });
    if ("error" in started) return sendApiError(reply, 400, started.error || "Express checkout could not start");
    return ok({ data: started.data });
  });

  app.post("/express/checkout", async (request, reply) => {
    if (checkoutDisabled()) {
      return sendApiError(reply, 503, "Express checkout is waiting for the isolated API");
    }
    const started = await startExpressCheckout(app, request.body as ExpressCheckoutInput & { promoCode?: string });
    if ("error" in started) return sendApiError(reply, 400, started.error || "Express checkout could not start");
    return ok({ data: started.data });
  });

  app.get("/admin/express/orders", { preHandler: requireAuth }, async (request) => {
    requireAdmin(request);
    const db = requireDatabase(app.db);
    const result = await db.execute(sql`
      SELECT
        id,
        service_name AS "serviceName",
        customer_name AS "customerName",
        customer_email AS "customerEmail",
        amount_cents AS "amountCents",
        transcription,
        quantity,
        fulfillment_status AS "fulfillmentStatus",
        paid_at AS "paidAt",
        delivery_date AS "deliveryDate",
        deadline_at AS "deadlineAt"
      FROM express_orders
      ORDER BY paid_at DESC
    `);
    const rows = Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? [];
    return ok(rows);
  });

  app.post("/internal/express/reminders", async (request, reply) => {
    try {
      assertExpressCron(request);
      const body = request.body as { orders?: ExpressOrderRecord[]; notices?: NotificationRow[] } | undefined;
      const orders = Array.isArray(body?.orders) ? body.orders : [];
      const notices = Array.isArray(body?.notices) ? body.notices : [];
      const reminders = await planExpressReminderEmails({
        orders,
        now: new Date(),
        notices,
        adminEmail: resolveAdminExpressEmail(),
      });
      return ok({
        data: {
          reminders,
          review: reviewExpressDeadlines(orders, new Date()),
        },
      });
    } catch (error) {
      const statusCode = typeof (error as { statusCode?: unknown })?.statusCode === "number"
        ? (error as { statusCode: number }).statusCode
        : 500;
      return sendApiError(reply, statusCode, error instanceof Error ? error.message : "Express reminder failed");
    }
  });
}

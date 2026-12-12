import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { DIVIN8_REPORT_PRICE_CENTS_BY_PRODUCT } from "@wisdom/utils";
import { getReportStripePriceId, getReportTypeFromPriceId } from "./stripeReportPrices.js";

test("getReportStripePriceId prefers live report prices with a live Stripe key", () => {
  const originalSecret = process.env.STRIPE_SECRET_KEY;
  const originalIntro = process.env.STRIPE_PRICE_DIVIN8_INTRO_REPORT;
  const originalLiveIntro = process.env.STRIPE_LIVE_PRICE_DIVIN8_INTRO_REPORT;

  try {
    process.env.STRIPE_SECRET_KEY = "sk_live_example";
    process.env.STRIPE_PRICE_DIVIN8_INTRO_REPORT = "price_test_intro_report";
    delete process.env.STRIPE_LIVE_PRICE_DIVIN8_INTRO_REPORT;

    assert.equal(getReportStripePriceId("intro"), "price_1UlWjZAd5V3LaCqj5RFU9tii");
  } finally {
    process.env.STRIPE_SECRET_KEY = originalSecret;
    if (originalIntro === undefined) delete process.env.STRIPE_PRICE_DIVIN8_INTRO_REPORT;
    else process.env.STRIPE_PRICE_DIVIN8_INTRO_REPORT = originalIntro;
    if (originalLiveIntro === undefined) delete process.env.STRIPE_LIVE_PRICE_DIVIN8_INTRO_REPORT;
    else process.env.STRIPE_LIVE_PRICE_DIVIN8_INTRO_REPORT = originalLiveIntro;
  }
});

test("every report order records its reduced list price", () => {
  assert.deepEqual(DIVIN8_REPORT_PRICE_CENTS_BY_PRODUCT, {
    three_questions: 1900,
    compatibility: 2900,
    annual_12_month: 5900,
    intro: 3900,
    deep_dive: 6900,
    initiate: 9900,
  });
  const apiSrc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const purchase = readFileSync(path.join(apiSrc, "services/reportPurchaseService.ts"), "utf8");
  const checkout = readFileSync(path.join(apiSrc, "services/paymentService.ts"), "utf8");
  assert.match(purchase, /return DIVIN8_REPORT_PRICE_CENTS_BY_PRODUCT\[reportType\]/);
  assert.match(checkout, /const amountCents = DIVIN8_REPORT_PRICE_CENTS_BY_PRODUCT\[reportType\]/);
  assert.equal(purchase.includes("? DIVIN8_REPORT_PRICE_CENTS_BY_TIER"), false);
  assert.equal(checkout.includes("? DIVIN8_REPORT_PRICE_CENTS_BY_TIER"), false);
});

test("casual report price IDs are registry-backed and reverse-resolvable", () => {
  assert.equal(getReportStripePriceId("three_questions"), "price_1UlWjZAd5V3LaCqjsu1ocvdS");
  assert.equal(getReportStripePriceId("compatibility"), "price_1UlWjZAd5V3LaCqjC4zeRKHJ");
  assert.equal(getReportStripePriceId("annual_12_month"), "price_1UlWjZAd5V3LaCqjscKLCvG0");
  assert.equal(getReportTypeFromPriceId("price_1UlWjZAd5V3LaCqjsu1ocvdS"), "three_questions");
  assert.equal(getReportTypeFromPriceId("price_1UlWjZAd5V3LaCqjC4zeRKHJ"), "compatibility");
  assert.equal(getReportTypeFromPriceId("price_1UlWjZAd5V3LaCqjscKLCvG0"), "annual_12_month");
  assert.equal(getReportTypeFromPriceId("price_1TTljNAd5V3LaCqjN48BQLs0"), "three_questions");
  assert.equal(getReportTypeFromPriceId("price_1TKY26Ad5V3LaCqjgSS36qtr"), "intro");
});

test("getReportStripePriceId uses configured test price with a non-live Stripe key", () => {
  const originalSecret = process.env.STRIPE_SECRET_KEY;
  const originalIntro = process.env.STRIPE_PRICE_DIVIN8_INTRO_REPORT;

  try {
    process.env.STRIPE_SECRET_KEY = "sk_test_example";
    process.env.STRIPE_PRICE_DIVIN8_INTRO_REPORT = "price_test_intro_report";

    assert.equal(getReportStripePriceId("intro"), "price_test_intro_report");
  } finally {
    process.env.STRIPE_SECRET_KEY = originalSecret;
    if (originalIntro === undefined) delete process.env.STRIPE_PRICE_DIVIN8_INTRO_REPORT;
    else process.env.STRIPE_PRICE_DIVIN8_INTRO_REPORT = originalIntro;
  }
});

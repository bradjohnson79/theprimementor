import assert from "node:assert/strict";
import test from "node:test";
import {
  formatBookingOrderLabel,
  isGenericOrderLabel,
  resolveOrderProductLabel,
} from "./orderProductLabel.js";

test("report checkout metadata resolves the specific Divin8 report name", () => {
  assert.equal(
    resolveOrderProductLabel({
      product: "report",
      entityType: "report",
      metadata: {
        product_name: "3 Questions Divin8 Report",
        reportType: "three_questions",
      },
    }),
    "3 Questions Divin8 Report",
  );
  assert.equal(
    resolveOrderProductLabel({
      product: "report",
      entityType: "report",
      metadata: { report_type: "compatibility" },
    }),
    "Divin8 Compatibility Report",
  );
  assert.equal(
    resolveOrderProductLabel({
      product: "report",
      entityType: "report",
      reportType: "deep_dive",
    }),
    "Deep Dive Divin8 Report",
  );
});

test("session and subscription labels stay specific", () => {
  assert.equal(
    resolveOrderProductLabel({
      product: "session",
      entityType: "session",
      metadata: { bookingTypeId: "mentoring-session-45" },
    }),
    "45 Minute Mentoring Session",
  );
  assert.equal(
    resolveOrderProductLabel({
      product: "session",
      entityType: "session",
      metadata: { product_name: "Prime Body Healing — Level 2" },
    }),
    "Prime Body Healing — Level 2",
  );
  assert.equal(
    resolveOrderProductLabel({
      product: "subscription",
      entityType: "subscription",
      metadata: { tier: "seeker" },
    }),
    "Premium Member Subscription",
  );
});

test("generic category labels are rejected", () => {
  assert.equal(isGenericOrderLabel("report"), true);
  assert.equal(isGenericOrderLabel("session"), true);
  assert.equal(isGenericOrderLabel("3 Questions Divin8 Report"), false);
  assert.equal(
    resolveOrderProductLabel({ product: "report", entityType: "report" }),
    "Prime Mentor order",
  );
});

test("booking labels include duration for Q&A and mentoring", () => {
  assert.equal(formatBookingOrderLabel("Q&A Session", 30, "qa_session"), "30 Minute Q&A Session");
  assert.equal(formatBookingOrderLabel("Mentoring Session", 90, "mentoring"), "90 Minute Mentoring Session");
  assert.equal(
    formatBookingOrderLabel("Prime Body Healing — Level 2", 0, "prime_body_healing"),
    "Prime Body Healing — Level 2",
  );
});

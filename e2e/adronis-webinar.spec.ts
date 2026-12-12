import { expect, test, type Page } from "@playwright/test";

const STAR_FAMILY = "/webinars/adronis-star-family-communion";
const STAR_FAMILY_THANKS = "/webinars/adronis-star-family-communion/thank-you";
const DISCLOSURE_THANKS = "/webinars/adronis-disclosure-to-contact/thank-you";
const DISCLOSURE_ON_DEMAND = "/webinars/adronis-disclosure-to-contact/on-demand";
const STAR_FAMILY_ON_DEMAND = "/webinars/adronis-star-family-communion/on-demand";
const PRIME_ALCHEMY = "/webinars/prime-alchemy-teachings";
const PRIME_ALCHEMY_ON_DEMAND = "/webinars/prime-alchemy-teachings/on-demand";
const PRIME_ALCHEMY_THANKS = "/webinars/prime-alchemy-teachings/thank-you";
const ZOOM_TOKEN = "eTHsHKnRQ16W0yoB5HaR6Q";
const DISCLOSURE_ZOOM_TOKEN = "sCZZBeMQQgOQwsYb9XuM7Q";
const PRIME_ALCHEMY_ZOOM_TOKEN = "W3SbW8mdQACjSbbU-YrHQg";

const HIGHER_SELF_HOME_VISIBLE = Date.now() < Date.parse("2026-12-13T09:55:00-07:00");

async function openHomepage(page: Page) {
  await page.goto("/");
  await expect(page.locator("#hero")).toBeVisible();
  if (HIGHER_SELF_HOME_VISIBLE) {
    await expect(page.locator("#higher-self-intensive")).toBeVisible();
  } else {
    await expect(page.locator("#higher-self-intensive")).toHaveCount(0);
  }
}

test.describe("Star Family public pages are retired", () => {
  test("homepage leads with the Star Initiation Session and hides the sold-out webinar", async ({ page }) => {
    await openHomepage(page);
    if (HIGHER_SELF_HOME_VISIBLE) {
      await expect(page.getByRole("heading", { name: "Adronis: The Higher Self Intensive" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Register — $19.99 CAD" }).first()).toBeVisible();
      await page.getByRole("button", { name: "Register — $19.99 CAD" }).first().click();
      await expect(page.getByRole("dialog", { name: "Continue as guest" })).toBeVisible();
      await expect(page.getByText("No account needed.")).toBeVisible();
      await expect(page).toHaveURL(/\/$/);
    } else {
      await expect(page.getByRole("heading", { name: "Adronis: The Higher Self Intensive" })).toHaveCount(0);
    }
    await expect(page.locator("#star-family-communion")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Explore Star Initiation" })).toBeVisible();
    await expect(page.locator("#star-initiation")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Adronis: Star Initiation" })).toHaveCount(0);
    await expect(page.locator("#on-demand-webinars")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Mentoring Circle: Prime Alchemy Teachings" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Adronis: Star Family Communion" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Adronis: From Disclosure to Contact" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Purchase —/ }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Adronis: Star Family Communion" })).toHaveCount(0);
    await expect(page.locator(`a[href="${STAR_FAMILY}"]`)).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(ZOOM_TOKEN);
    await expect(page.locator("body")).not.toContainText(DISCLOSURE_ZOOM_TOKEN);
    await expect(page.locator("body")).not.toContainText(PRIME_ALCHEMY_ZOOM_TOKEN);
    await expect(page.locator("body")).not.toContainText("9beILHXDRbad1Zlg3QuE6g");
    await expect(page.locator("body")).not.toContainText("4274868694");
    await expect(page.locator("body")).not.toContainText("g0wD3vIrT9ijJodkuE0-HA");
  });

  test("registration and thank-you URLs return home", async ({ page }) => {
    await page.goto(STAR_FAMILY);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("#hero")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Adronis: Star Family Communion", level: 1 })).toHaveCount(0);

    await page.goto(STAR_FAMILY_THANKS);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("#hero")).toBeVisible();
    await expect(page.getByRole("link", { name: /Register on Zoom/i })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(ZOOM_TOKEN);
  });

  test("narrow layouts keep the homepage inside the viewport", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "desktop", "Narrow layout");
    await openHomepage(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
  });
});

test.describe("Disclosure on-demand remains isolated", () => {
  test("thank-you URL stays gated for logged-out visitors", async ({ page }) => {
    await page.goto(DISCLOSURE_THANKS);
    await expect(page.getByRole("heading", { name: /sign in to view webinar access/i }).or(page.locator(".cl-signIn-root"))).toBeVisible();
    await expect(page.getByRole("link", { name: /Register on Zoom/i })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(DISCLOSURE_ZOOM_TOKEN);
  });

  test("on-demand landing keeps the $7.99 purchase path", async ({ page }) => {
    await page.goto(DISCLOSURE_ON_DEMAND);
    await expect(page.getByRole("heading", { name: "Adronis: From Disclosure to Contact" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Get Instant Access — $7.99 CAD" }).first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText(ZOOM_TOKEN);
    await expect(page.locator("body")).not.toContainText("Saturday, September 12, 2026");
  });

  test("Star Initiation live landing sells registration without exposing Zoom", async ({ page }) => {
    await page.goto("/webinars/adronis-star-initiation");
    await expect(page.getByRole("heading", { name: "Adronis: Star Initiation", level: 1 })).toBeVisible();
    await expect(page.getByText("Sold out").first()).toBeVisible();
    await expect(page.getByText("Registration is closed").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Register —/ })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("9beILHXDRbad1Zlg3QuE6g");
  });

  test("Prime Alchemy learn-more and on-demand pages sell the recording", async ({ page }) => {
    await page.goto(PRIME_ALCHEMY);
    await expect(page.getByRole("heading", { name: "Mentoring Circle: Prime Alchemy Teachings", level: 1 })).toBeVisible();
    await expect(page.getByText("Available On Demand").first()).toBeVisible();
    await expect(page.getByText("$9.99 CAD").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Purchase —/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Register —/ })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(PRIME_ALCHEMY_ZOOM_TOKEN);

    await page.goto(PRIME_ALCHEMY_ON_DEMAND);
    await expect(page.getByRole("heading", { name: "Mentoring Circle: Prime Alchemy Teachings", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: /Get Instant Access — \$9\.99 CAD|Purchase — \$9\.99 CAD/ }).first()).toBeVisible();

    await page.goto(PRIME_ALCHEMY_THANKS);
    await expect(page.getByRole("heading", { name: /sign in to view webinar access/i }).or(page.locator(".cl-signIn-root"))).toBeVisible();
    await expect(page.getByRole("link", { name: /Register on Zoom/i })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(PRIME_ALCHEMY_ZOOM_TOKEN);
  });

  test("Star Family on-demand landing keeps the $7.99 purchase path", async ({ page }) => {
    await page.goto(STAR_FAMILY_ON_DEMAND);
    await expect(page.getByRole("heading", { name: "Adronis: Star Family Communion", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Get Instant Access — $7.99 CAD" }).first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText(ZOOM_TOKEN);
    await expect(page.locator("body")).not.toContainText("Saturday, October 17, 2026");
  });
});

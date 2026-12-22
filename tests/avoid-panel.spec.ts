import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("apply a passing detour and undo to the original violation", async ({
  page,
}) => {
  await page.goto("/?avoid");
  await expect(page.locator(".avoid-summary")).toContainText("Keep publish");
  await expect(page.locator(".avoid-tests")).toContainText("reviews >= 2");
  await expect(page.locator(".avoid-trail.success code")).toHaveText([
    "S1",
    "review",
    "publish",
  ]);
  await page.getByRole("button", { name: "Use this path" }).click();
  await expect(page.locator("#position")).toHaveText("Step 3 / 3");
  await expect(page.locator("#explain")).toBeHidden();
  await page.locator("#undo").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  await expect(page.locator("#explain")).toBeVisible();
});

async function partialRelease(page: Page, reviews = 2) {
  const source = await readFile("examples/release.qnt", "utf8");
  await page.goto("/");
  await page.locator("#quint").click();
  await page
    .locator("#source")
    .fill(
      source
        .replace("reviews >= 2", "reviews >= " + reviews)
        .replace("reviews < 2", "reviews < " + reviews),
    );
  await page.locator("#invariant").fill("safeRelease");
  await page.locator("#steps").fill("2");
  await page.locator("#explore").click();
  await page.locator("#check-result").click();
}
async function preview(page: Page) {
  await page.locator("#explain").click();
  await page.locator("#find-avoidance").click();
  await expect(page.locator(".avoid-summary")).toBeVisible();
}
async function expansions(page: Page) {
  const event = page.waitForEvent("download");
  await page.locator("#save-model").click();
  return (
    JSON.parse(await readFile(await (await event).path(), "utf8")).model
      .expansions ?? []
  );
}
test("expand a partial map before proposing the same action and persist that expansion", async ({
  page,
}) => {
  await partialRelease(page);
  await preview(page);
  await expect(page.locator(".avoid-summary")).toContainText(
    "No confirmed passing path for publish",
  );
  await page.getByRole("button", { name: "Search deeper" }).click();
  await expect(page.locator(".avoid-summary")).toContainText("Keep publish");
  await expect(page.getByRole("button", { name: "Search deeper" })).toHaveCount(
    0,
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  expect(await expansions(page)).toEqual([[2]]);
});

test("cancel, retry to the expansion limit and resume a long detour", async ({
  page,
}) => {
  await partialRelease(page, 35);
  await preview(page);
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>(".avoid-limit button")!.click();
    document.querySelector<HTMLButtonElement>("#recheck button")!.click();
  });
  expect(await expansions(page)).toHaveLength(0);
  await preview(page);
  const deeper = page.getByRole("button", { name: "Search deeper" });
  await deeper.click();
  await expect(page.locator(".avoid-summary:visible")).toContainText(
    "No confirmed passing path",
  );
  await page.keyboard.press("Escape");
  expect(await expansions(page)).toHaveLength(32);
  await preview(page);
  await deeper.click();
  await expect(page.locator(".avoid-summary:visible")).toContainText(
    "Keep publish",
  );
  await page.getByRole("button", { name: "33 more steps" }).click();
  await expect(
    page.locator(".avoid-trail.success code").filter({ hasText: "review" }),
  ).toHaveCount(34);
  await page.keyboard.press("Escape");
  expect(await expansions(page)).toHaveLength(34);
});

test("preview a different decision without changing the failed path", async ({
  page,
}) => {
  await page.goto("/?causes");
  await expect(page.locator(".history")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#explain").click();
  await page.locator("#find-avoidance").click();
  await expect(page.locator(".avoid-trail.success")).toContainText("regular");
  await expect(
    page
      .locator(".avoid-deltas > div")
      .filter({ hasText: "rush" })
      .locator("code"),
  ).toHaveText(["rush", "true", "false"]);
  await page.getByText("Back to violation").click();
  await expect(page.locator(".failure-path .failed")).toContainText("S3");
  await page.locator("#trace-inputs").click();
  await expect(page.locator(".history-line code").first()).toHaveText(
    "invoice.total = 24",
  );
});

test("a suggestion must separate the failing inputs together and open the state before publish", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Pair {
var a: bool
var b: bool
var live: bool
val safe = not(live) or (a and b)
action init = all { a' = false, b' = false, live' = false }
action sign = all { not(live), not(a), a' = true, b' = b, live' = live }
action verify = all { not(live), not(b), b' = true, a' = a, live' = live }
action publish = all { not(live), a' = a, b' = b, live' = true }
action step = any { sign, verify, publish }
}`);
  await page.locator("#invariant").fill("safe");
  await page.locator("#steps").fill("3");
  await page.locator("#explore").click();
  await page.locator("#check-result").click();
  await preview(page);
  const rule = page.locator(".avoid-condition");
  await expect(rule.locator("code")).toHaveText(["a = true", "b = true"]);
  await expect(rule).toContainText("0 of 3 failures");
  expect(
    await page
      .locator("#counterexample")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await rule.getByRole("button", { name: "Inspect inputs" }).click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 3");
  await page.locator("#undo").click();
  await expect(page.locator("#position")).toHaveText("Step 1 / 1");
  await expect(page.locator("#explain")).toBeVisible();
});

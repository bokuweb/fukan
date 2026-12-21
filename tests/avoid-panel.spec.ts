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
  await expect(page.locator(".avoid-summary")).toContainText(
    "No confirmed passing path",
  );
  await page.keyboard.press("Escape");
  expect(await expansions(page)).toHaveLength(32);
  await preview(page);
  await deeper.click();
  await expect(page.locator(".avoid-summary")).toContainText("Keep publish");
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

import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function save(page: Page) {
  const event = page.waitForEvent("download");
  await page.locator("#save-session").click();
  return JSON.parse(await readFile(await (await event).path(), "utf8"));
}
async function check(page: Page, source: string) {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(source);
  await page.locator("#invariant").fill("safe");
  await page.locator("#explore").click();
  await expect(page.locator("#check-result")).toBeVisible();
}
test("explain an incremental compound match and try a passing branch without losing the failure", async ({
  page,
}) => {
  await page.goto("/?compound");
  await page.locator("#run-search").click();
  await expect(page.locator("#condition-results")).toContainText("3 of 3 met");
  await page.locator("#pin").click();
  const first = await save(page);
  await page.locator("#explain").click();
  const dialog = page.locator("#counterexample");
  await expect(dialog.locator(".failure-path")).toContainText("publish");
  await expect(
    dialog.locator(".clause:not(.group)").filter({ hasText: "reviews >=" }),
  ).toContainText("Actual 1");
  await expect(
    dialog.locator(".failure-values>div").filter({ hasText: "phase" }),
  ).toContainText('"Draft"');
  await expect(
    dialog.locator(".failure-values>div").filter({ hasText: "reviews" }),
  ).toContainText("Step 1 · review");
  await expect(dialog.locator(".failure-fork")).toContainText("reviews = 2");
  await page.keyboard.press("Escape");
  expect(await save(page)).toEqual(first);
  await page.locator("#explain").click();
  await page.getByRole("button", { name: "Take branch" }).click();
  await expect(page.locator("#current-state")).toHaveText("Draft");
  await expect(page.locator("#explain")).toBeHidden();
  expect((await save(page)).pinned).toEqual(first.pinned);
  await page.locator("#undo").click();
  await expect(page.locator("#current-state")).toHaveText("Live");
  await page.locator("#explain").click();
  await dialog
    .locator(".failure-values>div")
    .filter({ hasText: "reviews" })
    .locator("button")
    .click();
  await expect(page.locator("#position")).toHaveText("Step 1 / 2");
});
test("a loop keeps separate failures on the chosen prefix and restores recorded values without source", async ({
  page,
}) => {
  await check(
    page,
    `module Loop {
 var x: int
 action init = x' = 0
 action step = x' = if(x == 2) 0 else x + 1
 val safe = x == 0
 }`,
  );
  for (let step = 1; step <= 5; step++) {
    await page.locator("#choices button").first().click();
    await expect(page.locator("#position")).toHaveText(
      "Step " + step + " / " + step,
    );
  }
  const saved = await save(page);
  await page.locator("#explain").click();
  const dialog = page.locator("#counterexample");
  await expect(dialog.locator(".failure-path .failed")).toContainText("Step 4");
  await page.getByLabel("Failure on this path").selectOption("1");
  await expect(dialog.locator(".failure-path .failed")).toContainText("Step 1");
  await dialog.locator(".passed").click();
  await expect(page.locator("#position")).toHaveText("Step 0 / 5");
  await expect(page.locator("#explain")).toBeHidden();
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "loop.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await page.locator("#explain").click();
  await expect(dialog).toContainText("Recorded violation");
  await expect(dialog.locator(".failure-values")).toContainText("x");
  await expect(dialog.locator(".failure-conditions")).toHaveCount(0);
});
test("initial violations have no invented preceding action", async ({
  page,
}) => {
  await check(
    page,
    `module Initial {
 var x: int
 action init = x' = 1
 action step = x' = 0
 val safe = x == 0
 }`,
  );
  await page.locator("#explain").click();
  await expect(page.locator(".failure-path")).toContainText("initialization");
  await expect(page.locator(".failure-path .passed")).toHaveCount(0);
  await expect(page.locator(".failure-fork")).toHaveCount(0);
  await expect(page.locator(".failure-values")).toContainText("Initial value");
});
test("instance-specific inputs and reference links survive narrow dark mode", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?nested");
  await page
    .locator(".flow-choices button")
    .filter({ hasText: "East::count" })
    .click();
  await page.getByRole("button", { name: "Take east" }).click();
  await page.locator(".flow-why").click();
  const dialog = page.locator("#counterexample");
  await expect(dialog.locator(".failure-values")).toContainText(
    "East::Counter::count",
  );
  await expect(dialog.locator(".failure-values")).toContainText(
    "West::Counter::count",
  );
  await expect(
    dialog.locator(".clause:not(.group)[data-status=failed]"),
  ).toContainText("Actual 2");
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
    true,
  );
  await dialog.getByRole("button", { name: "Trace inputs" }).click();
  await expect(dialog.locator(".history-line code")).toHaveText([
    '"Queues::East::Counter::count" = 2',
    '"Queues::East::Counter::count" = 1',
    '"Queues::East::Counter::count" = 0',
  ]);
  const change = dialog.locator(".history > li").first();
  await expect(change.locator(".history-inputs")).not.toContainText("West");
  await change
    .locator(".history-guard")
    .getByRole("button", { name: /West::Counter::count/ })
    .click();
  await expect(dialog.locator(".history-line code")).toHaveText([
    '"Queues::East::Counter::count" = 2',
    '"Queues::West::Counter::count" = 0',
  ]);
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
    true,
  );
  await dialog.getByRole("button", { name: "Back to violation" }).click();
  await dialog.getByRole("button", { name: "References" }).click();
  await expect(page.locator(".read-paths")).toContainText("withinLimit");
  await expect(page.locator(".dep-sheet")).toContainText("1 → 2");
});
test("negation shows the failing operator separately from the true input", async ({
  page,
}) => {
  await check(
    page,
    `module Neg {
 var flag:bool
 action init = flag' = false
 action step = flag' = true
 val safe = not(flag)
 }`,
  );
  await page.locator("#check-result").click();
  await page.locator("#explain").click();
  await expect(page.locator(".failure-conditions .group > span")).toHaveText(
    /True\s*False/,
  );
  await expect(
    page.locator(".failure-conditions .clause:not(.group) > span"),
  ).toHaveText(/False\s*True/);
  await expect(page.locator(".failure-conditions")).not.toContainText(
    "Expected true",
  );
});

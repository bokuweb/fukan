import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

async function commands(page: Page) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save ITF" }).click();
  const file = await download;
  const saved = JSON.parse(await readFile(await file.path(), "utf8"));
  return saved.states.map((s: { command: string }) => s.command);
}

test("comparing a retry keeps the pinned route separate from export and undo", async ({
  page,
}) => {
  await page.goto("/?explore");
  const choices = page.locator("#choices button");
  for (const status of ["Declined", "Paid", "Shipped"])
    await choices.filter({ hasText: status }).click();
  await page.locator("#pin").click();
  await page.locator("#prev").click();
  await choices.filter({ hasText: "Refunded" }).click();
  await page.locator("#compare-view").click();
  const comparison = page.locator("#comparison");
  await expect(comparison).toBeVisible();
  await expect(comparison).toContainText("Shipped");
  await expect(comparison).toContainText("Refunded");
  const refunded = ["start", "decline", "pay", "refund"];
  expect(await commands(page)).toEqual(refunded);

  await page.locator("#undo").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 3");
  await expect(page.locator("#current-state")).toHaveText("Paid");
  expect(await commands(page)).toEqual(["start", "decline", "pay", "ship"]);
  await page.locator("#redo").click();
  await expect(page.locator("#position")).toHaveText("Step 3 / 3");
  await expect(page.locator("#current-state")).toHaveText("Refunded");
  expect(await commands(page)).toEqual(refunded);
});

test("an invariant failure at the depth limit links to the counterexample", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module counter {
    var x: int
    action init = x' = 0
    action step = any { x' = x + 1, x' = 0 }
    val safe = x < 2
  }`);
  await page.locator("#steps").fill("2");
  await page.locator("#invariant").fill("safe");
  await page.locator("#explore").click();
  await expect(page.locator("#coverage")).toHaveText("Partial");
  await page
    .locator("#choices button")
    .filter({ hasText: "Same state" })
    .click();
  await page.locator("#check-result").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  await expect(page.locator("#detail mark")).toHaveText("2");
  await expect(page.locator("#limit")).toContainText("Depth limit");
  await page.locator("#prev").click();
  await expect(page.locator("#detail mark")).toHaveText("1");
});

test("on mobile the comparison opens at the fork and can restore the original path", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 840 });
  await page.goto("/?compare");
  const panel = page.locator("#comparison");
  await expect(panel).toContainText("First difference · Step 3");
  for (const text of ["Paid", "Shipped", "Refunded"])
    await expect(panel.getByText(text, { exact: true })).toBeInViewport();
  await panel.getByRole("button", { name: "Restore pinned path" }).click();
  await expect(panel).toContainText("Identical paths");
  await page.keyboard.press("Control+z");
  await expect(panel).toContainText("First difference · Step 3");
  await page.locator("#pin").click();
  await expect(page.locator("#map")).toBeVisible();
  await expect(page.locator("#current-state")).toHaveText("Refunded");
});

test("invalid invariants can be corrected and a fresh check replaces old violations", async ({
  page,
}) => {
  await page.goto("/?check");
  await expect(page.locator("#check-result")).toContainText(
    "noRefund · 1 violation",
  );
  await page.locator("#check-result").click();
  expect(await commands(page)).toEqual(["start", "pay", "refund"]);
  await page.locator("#quint").click();
  await page.locator("#invariant").fill("missing");
  await page.locator("#explore").click();
  await expect(page.locator("#quint-error")).toContainText("missing");
  await page.locator("#source").fill(`module counter {
    var x: int
    action init = x' = 0
    action step = x' = x + 1
    val even = x % 2 == 0
    val safe = not(even)
    val positiveOrZero = x >= 0
  }`);
  await page.locator("#steps").fill("2");
  await page.locator("#invariant").fill("safe");
  await page.locator("#explore").click();
  const result = page.locator("#check-result");
  await expect(result).toContainText("2 violations");
  await result.click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  await result.click();
  await expect(page.locator("#position")).toHaveText("Step 0 / 0");
  await page.locator("#quint").click();
  await page.locator("#invariant").fill("positiveOrZero");
  await page.locator("#explore").click();
  await expect(result).toContainText("No violations in 3 checked states");
  await expect(page.locator("#coverage")).toHaveText("Partial");
  await expect(page.locator("#undo")).toBeDisabled();
});

import { test, expect } from "@playwright/test";

test("a range survives a budget stop, edit and condition removal", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?target");
  await page.locator("#target-op").selectOption(">=");
  await page.locator("#target-value").fill("10");
  await page.locator("#target-add").click();
  await page.locator("#target-op-2").selectOption("<");
  await page.locator("#target-value-2").fill("12");
  await page.locator("#target-budget").fill("1");
  expect(
    await page
      .locator("#target-dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.locator("#run-search").click();
  await expect(page.locator("#search-result")).toContainText(
    "No match within budget",
  );
  await page.locator("#resume-search").click();
  await expect(page.locator("#result-state")).toContainText("S9");
  await expect(page.locator("#condition-results")).toContainText("2 of 2 met");
  await page.locator("#edit-search").click();
  await expect(page.locator("#target-value-2")).toHaveValue("12");
  await expect(page.locator("#target-budget")).toHaveValue("1");
  await page.locator("#target-mode").selectOption("any");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toContainText("S0");
  await page.locator("#condition-results summary").click();
  await expect(page.locator("#condition-results li")).toHaveText([
    "× n >= 10",
    "✓ n < 12",
  ]);
  await page.locator("#edit-search").click();
  await page.getByRole("button", { name: "Remove condition 1" }).click();
  await expect(page.locator("#target-value")).toHaveValue("12");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText("S0 · n < 12");
});
test("an invariant and typed fields can narrow the same match", async ({
  page,
}) => {
  await page.goto("/?check");
  await page.locator("#target").click();
  await page.locator("#target-field").selectOption("@violation");
  await page.locator("#target-add").click();
  await page.locator("#target-field-2").selectOption("observation.paid");
  await page.locator("#target-value-2").fill("invalid");
  await page.locator("#run-search").click();
  await expect(page.locator("#target-dialog")).toBeVisible();
  await page.locator("#target-value-2").fill("false");
  await page.locator("#target-add").click();
  await page.locator("#target-field-3").selectOption("observation.status");
  await page.locator("#target-value-3").fill("Refunded");
  await page.locator("#run-search").click();
  await expect(page.locator("#condition-results")).toContainText("3 of 3 met");
  await expect(page.locator("#current-state")).toHaveText("Refunded");
});

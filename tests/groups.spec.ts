import { test, expect } from "@playwright/test";

test("a nested alternative survives a budget stop, edit and group removal on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?target");
  await page.locator("#target-op").selectOption(">=");
  await page.locator("#target-value").fill("10");
  await page.locator("#target-add-group").click();
  const group = page.getByRole("group", { name: "Group 1", exact: true });
  await expect(group.getByLabel("Match")).toHaveValue("any");
  await page.locator("#target-value-2").fill("8");
  await page.locator("#target-value-3").fill("10");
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
  await expect(page.locator("#result-state")).toHaveText("S9 · All of 2");
  await page.locator("#condition-results summary").click();
  await expect(
    page.locator("#condition-results > ul > li").last(),
  ).toContainText("✓ Any of 2");
  await expect(page.locator("#condition-results ul ul li")).toHaveText([
    "× n = 8",
    "✓ n = 10",
  ]);
  await page.locator("#edit-search").click();
  await expect(group.getByLabel("Match")).toHaveValue("any");
  await expect(page.locator("#target-value-3")).toHaveValue("10");
  await group.getByRole("button", { name: "Remove group 1" }).click();
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText("S9 · n >= 10");
});

test("the compound demo accepts nested groups and reports a failed branch", async ({
  page,
}) => {
  await page.goto("/?compound");
  await page.locator("#target-mode").selectOption("any");
  await page.locator("#target-add-group").click();
  await page.locator("#target-field-4").selectOption("phase");
  await page.locator("#target-value-4").fill("Impossible");
  await page.locator("#target-field-5").selectOption("reviews");
  await page.locator("#target-value-5").fill("0");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText("S0 · Any of 4");
  await page.locator("#condition-results summary").click();
  await expect(
    page.locator("#condition-results > ul > li").last(),
  ).toContainText("× All of 2");
  await expect(page.locator("#condition-results ul ul li")).toHaveText([
    "× phase = Impossible",
    "✓ reviews = 0",
  ]);
});

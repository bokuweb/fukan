import { test, expect } from "@playwright/test";

test("checkout overlay highlights replaced branches even when the totals agree", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?snapshots");
  const panel = page.locator("#session-diff");
  const plot = panel.locator(".graph-plot");
  await expect(plot.locator("button")).toHaveCount(7);
  await expect(plot.locator("path.shared")).toHaveCount(4);
  await expect(plot.locator("button.added")).toHaveText(/In review/);
  await expect(plot.locator("button.removed")).toHaveText(/Refunded/);
  await panel.getByRole("button", { name: "Changes only" }).click();
  await expect(plot.locator("path.shared")).toHaveCount(0);
  await expect(plot.locator("path")).toHaveCount(4);
  await plot.locator("button.added").click();
  await expect(panel.locator(".graph-info")).toContainText("In review");
  await panel.getByRole("button", { name: "Next change" }).click();
  await expect(panel.locator(".graph-info")).not.toContainText("In review");
  await panel.getByText("Swap").click();
  await expect(plot.locator("button.added")).toContainText("Refunded");
  expect(
    await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#autosave-dialog")).toBeHidden();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("fukan.snapshot.")),
    ),
  ).toEqual([]);
});

test("large overlay navigates to the last discovered state without rendering thousands of cards", async ({
  page,
}) => {
  await page.goto("/?large");
  await page.locator("#pause-first").check();
  await page.locator("#run-search").click();
  await expect(page.locator("#checkpoint")).toContainText("16 expanded");
  async function save(label: string) {
    await page.locator("#autosave").click();
    await page.getByLabel("Session name", { exact: true }).fill(label);
    await page.getByRole("button", { name: "Save snapshot" }).click();
  }
  await save("Early");
  await page.keyboard.press("Escape");
  await page.locator("#resume-checkpoint").click();
  await expect(page.locator("#result-state")).toContainText(
    "S4095 · n = 4096",
    { timeout: 15000 },
  );
  await save("Full");
  await page.getByRole("button", { name: "Compare snapshots" }).click();
  const panel = page.locator("#session-diff");
  await expect(panel.locator(".graph-key .shared")).toContainText("39 states");
  await expect(panel.locator(".graph-key .added")).toContainText("4057 states");
  await panel.getByRole("button", { name: "Full graph" }).click();
  const full = page.locator("#full-graph");
  await expect(full.locator(".full-legend .added")).toContainText("4,057");
  await full
    .getByRole("button", { name: /Depth 11 · Added/ })
    .first()
    .click();
  await full.getByLabel("Zoom into group").click();
  await expect(full.locator(".full-zoom")).toContainText("Level 1");
  await full.getByLabel("Reset zoom").click();
  await full.locator(".full-legend .added").click();
  await full.locator("input").fill("S4095");
  await full.locator(".full-results button").click();
  await expect(panel.locator(".graph-info")).toContainText("4096");
  const query = panel.getByLabel("Find graph state");
  await query.fill("S1");
  await expect(panel.getByLabel("Inspect state").locator("option")).toHaveCount(
    2,
  );
  await query.fill("n");
  const picker = panel.getByLabel("Inspect state");
  await picker.selectOption("page:64");
  await expect(picker.locator("option").first()).toContainText("65–128");
  await query.fill("S4095");
  await query.press("Enter");
  await expect(panel.locator(".graph-info")).toContainText("4096");
  expect(await panel.locator(".graph-plot button").count()).toBeLessThanOrEqual(
    7,
  );
  await panel.locator(".graph-edges button").first().click();
  await expect(panel.locator(".graph-info")).toContainText("2048");
});

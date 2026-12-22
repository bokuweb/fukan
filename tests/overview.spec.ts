import { test, expect } from "@playwright/test";

test("browse all 16,384 states, isolate violations and jump to a member without changing the map", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?atlas");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText("S16383 · n = 16384", {
    timeout: 20000,
  });
  const launch = page.locator("#map .graph-launch");
  await launch.click();
  const panel = page.locator("#full-graph");
  await expect(panel).toContainText("16,384 states · 16,383 transitions");
  await expect(panel.locator(".full-results")).toContainText("S16383");
  expect(await panel.locator(".full-plot button").count()).toBeLessThanOrEqual(
    63,
  );
  await panel.locator(".full-legend .violation").click();
  await expect(panel.locator(".full-results span")).toHaveText([
    "S8190",
    "S16382",
  ]);
  expect(
    await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await panel.locator(".full-results button").first().click();
  await expect(page.locator('#map [data-node="8190"]')).toHaveAttribute(
    "aria-current",
    "step",
  );
  await launch.click();
  await panel.locator(".full-plot button.pending").first().click();
  await expect(panel.locator(".full-results button")).toHaveCount(4);
  const first = await panel.locator(".full-results span").first().innerText();
  await panel.getByLabel("Next states").click();
  await expect(panel.locator(".full-results span").first()).not.toHaveText(
    first,
  );
  await panel.locator("input").fill("S16383");
  await panel.locator("input").press("Enter");
  await expect(page.locator('#map [data-node="16383"]')).toHaveAttribute(
    "aria-current",
    "step",
  );
  await expect(page.locator("#summary")).toContainText("16384 states");
});

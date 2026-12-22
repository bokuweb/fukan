import { test, expect } from "@playwright/test";

test("browse all 131,072 states, isolate violations and jump to a member without changing the map", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?atlas");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText(
    "S131071 · n = 131072",
    {
      timeout: 20000,
    },
  );
  const launch = page.locator("#map .graph-launch");
  await launch.click();
  const panel = page.locator("#full-graph");
  await expect(panel).toContainText("131,072 states · 131,071 transitions");
  await expect(panel.locator(".full-results")).toContainText("S131071");
  expect(await panel.locator(".full-plot button").count()).toBeLessThanOrEqual(
    63,
  );
  await panel.locator(".full-legend .violation").click();
  await expect(panel.locator(".full-results span")).toHaveText([
    "S32766",
    "S65534",
  ]);
  expect(
    await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  const zoom = panel.getByRole("button", { name: "Zoom into group" });
  await zoom.click();
  await expect(panel.locator(".full-note")).toContainText("2 states in focus");
  await expect(zoom).toBeDisabled();
  await panel.getByLabel("Zoom out").click();
  await expect(panel.locator(".full-legend .violation")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await panel.locator(".full-results button").first().click();
  await expect(page.locator('#map [data-node="32766"]')).toHaveAttribute(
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
  const anchor = await panel.locator(".full-results span").first().innerText();
  await zoom.click();
  const levelOne = await panel.locator(".full-top small").innerText();
  await expect(panel.locator(".full-plot .neighbor").first()).toBeVisible();
  await zoom.click();
  await expect(panel.locator(".full-zoom")).toContainText("Level 2");
  await expect(panel.locator(".full-top small")).not.toHaveText(levelOne);
  await expect(panel.locator(".full-results")).toContainText(anchor);
  await panel.locator("input").fill("S0");
  await expect(panel.locator(".full-pages")).toContainText(
    "No matching states",
  );
  await panel.getByLabel("Zoom out").click();
  await expect(panel.locator(".full-top small")).toHaveText(levelOne);
  await panel.getByLabel("Zoom out").click();
  await expect(panel.locator(".full-results span").first()).toHaveText(anchor);
  await panel.locator("input").fill(anchor);
  await zoom.click();
  await panel.getByLabel("Zoom out").click();
  await expect(panel.locator("input")).toHaveValue(anchor);
  await zoom.click();
  await panel.getByLabel("Reset zoom").click();
  await expect(panel.locator(".full-results")).toContainText("S32766");
  await panel.locator("input").fill("S131071");
  await panel.locator("input").press("Enter");
  await expect(page.locator('#map [data-node="131071"]')).toHaveAttribute(
    "aria-current",
    "step",
  );
  await expect(page.locator("#summary")).toContainText("131072 states");
});

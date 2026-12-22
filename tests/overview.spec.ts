import { test, expect } from "@playwright/test";

test("browse all 262,144 states, isolate violations and jump to a member without changing the map", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?atlas");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText(
    "S262143 · n = 262144",
    {
      timeout: 20000,
    },
  );
  const launch = page.locator("#map .graph-launch");
  await launch.click();
  const panel = page.locator("#full-graph");
  await expect(panel).toContainText("262,144 states · 262,143 transitions");
  await expect(panel.locator(".full-results")).toContainText("S262143");
  expect(await panel.locator(".full-plot button").count()).toBeLessThanOrEqual(
    63,
  );
  await panel.locator(".full-legend .violation").click();
  await expect(panel.locator(".full-results span")).toHaveText([
    "S65534",
    "S131070",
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
  await expect(page.locator('#map [data-node="65534"]')).toHaveAttribute(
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
  await expect(panel.locator(".full-results")).toContainText("S65534");
  await panel.locator("input").fill("S262143");
  await panel.locator("input").press("Enter");
  await expect(page.locator('#map [data-node="262143"]')).toHaveAttribute(
    "aria-current",
    "step",
  );
  await expect(page.locator("#summary")).toContainText("262144 states");
});

test("the larger atlas reports violations while searching and reaches depth 19", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto("/?atlas-xl");
  await page.locator("#run-search").click();
  await expect(page.locator("#live-search small")).toHaveText(
    "2 violations so far",
    { timeout: 25000 },
  );
  await expect(page.locator("#result-state")).toHaveText(
    "S524287 · n = 524288",
    { timeout: 40000 },
  );
  await expect(page.locator("#summary")).toHaveText(
    "524288 states · 524287 transitions",
  );
  await expect(page.locator("#position")).toHaveText("Step 19 / 19");
  await expect(page.locator("#live-search")).toBeHidden();
});

test("a million-state search keeps live violations when paused and reaches depth 20", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.goto("/");
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("button", { name: /Search a million states/ }).click();
  await page.locator("#run-search").click();
  const live = page.locator("#live-search");
  await expect(live.locator(".failed")).toHaveAttribute("d", /M.*M/, {
    timeout: 45000,
  });
  await page.locator("#recheck .primary").click();
  await expect(page.locator("#checkpoint")).toContainText("Search paused", {
    timeout: 30000,
  });
  await expect(live).toBeHidden();
  await page.locator("#resume-checkpoint").click();
  await expect(live.locator(".failed")).toHaveAttribute("d", /M.*M/);
  await expect(page.locator("#result-state")).toHaveText(
    "S1048575 · n = 1048576",
    { timeout: 120000 },
  );
  await expect(page.locator("#position")).toHaveText("Step 20 / 20");
  await page.locator("#map .graph-launch").click();
  await page.locator("#full-graph .full-legend .violation").click();
  await expect(page.locator("#full-graph .full-results span")).toHaveText([
    "S65534",
    "S131070",
  ]);
});

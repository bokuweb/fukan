import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("a mobile map preserves the route into a merge and can find a shorter path", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 840 });
  await page.goto("/?explore");
  await expect(page.locator("#summary")).toHaveText("6 states · 6 transitions");
  await page.locator("#map button").filter({ hasText: "Declined" }).click();
  await page.locator("#choices button").filter({ hasText: "Paid" }).click();
  await expect(page.locator("#trail button")).toHaveText(["S0", "S2", "S1"]);
  await page.locator("#trace-view").click();
  await expect(page.locator("#graph b")).toHaveText([
    "Cart",
    "Declined",
    "Paid",
  ]);
  await page.locator("#space-view").click();
  await page.getByRole("button", { name: "Find a state" }).click();
  const search = page.getByRole("searchbox");
  await search.fill("Shipped ship true S3");
  await expect(page.locator("#results button")).toHaveCount(1);
  await search.press("Enter");
  await expect(page.locator("#current-state")).toHaveText("Shipped");
  await expect(page.locator("#limit")).toContainText("Terminal");
  const download = page.waitForEvent("download");
  await page.locator("#download").click();
  const saved = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(saved.states.map((s: { command: string }) => s.command)).toEqual([
    "start",
    "pay",
    "ship",
  ]);
  await page.locator("#reset").click();
  await expect(page.locator("#trail button")).toHaveCount(1);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375);
});

test("multiple roots and a self-loop survive route selection", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module roots {
  var x: int
  action init = any { x' = 1, x' = 2 }
  action step = x' = x
 }`);
  await page.locator("#explore").click();
  await expect(page.locator("#roots option")).toHaveCount(2);
  await page.locator("#roots").selectOption("1");
  await page.locator("#choices button").click();
  await expect(page.locator("#trail button")).toHaveText(["S1", "S1"]);
  await expect(page.locator("#detail")).toContainText("2");
  await expect(page.locator("#map .current")).toContainText("S1");
});

test("theme preference persists and variable columns seek to the same graph step", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const theme = page.locator("#theme");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await theme.selectOption("light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await theme.selectOption("system");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator("#values-view").click();
  await page
    .locator("#lanes thead button")
    .filter({ hasText: "Step 4" })
    .click();
  await expect(page.locator("#command")).toHaveText("ship");
  await expect(page.locator("#lanes tbody svg").first()).toBeVisible();
  await page.locator("#trace-view").click();
  await expect(page.locator("#graph .selected")).toContainText("In transit");
});

test("preview a transition without moving and choose its edge", async ({
  page,
}) => {
  await page.goto("/?explore");
  const label = page
    .locator("#map button[data-edge]:enabled")
    .filter({ hasText: "decline" });
  await label.hover();
  await expect(page.locator("#variables")).toContainText("Preview");
  await expect(page.locator("#detail")).toContainText("Declined");
  await expect(page.locator("#trail button")).toHaveCount(1);
  await label.click();
  await expect(page.locator("#current-state")).toHaveText("Declined");
  await expect(page.locator("#trail button")).toHaveCount(2);
  await page.locator("#prev").click();
  await page.locator("#choices button").filter({ hasText: "Paid" }).click();
  await expect(page.locator("#trail button")).toHaveText(["S0", "S1"]);
});

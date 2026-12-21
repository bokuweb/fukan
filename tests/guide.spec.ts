import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function exportFile(page: Page, control: string) {
  const pending = page.waitForEvent("download");
  await page.locator(control).click();
  return readFile(await (await pending).path());
}

test("the delivery guide stops for decisions and exports only the selected route", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?guide");
  const current = page.locator("#current-state");
  await expect(current).toHaveText("Packed", { timeout: 12000 });
  const express = page.getByRole("button", { name: "Choose express" });
  await express.hover();
  await expect(page.locator("#watch")).toContainText("→ 18");
  await expect(page.locator("#watch output")).toHaveText("0");
  await page.keyboard.press("1");
  await expect(current).toHaveText("Priority");
  await expect(page.locator("#watch output")).toHaveText("18");
  await page.locator("#speed").selectOption("2");
  await page.locator("#advance").click();
  await expect(current).toHaveText("At door");
  await expect(page.locator("#advance")).toHaveText("Outcomes");
  await page.getByRole("button", { name: "Choose retry" }).click();
  await expect(page.locator("#watch output")).toHaveText("21");
  await page.locator("#visits button").filter({ hasText: "Packed" }).click();
  await page.keyboard.press("2");
  await expect(current).toHaveText("Economy");
  await page.locator("#advance").click();
  await expect(current).toHaveText("At door");
  await page.getByRole("button", { name: "Choose deliver" }).click();
  await expect(current).toHaveText("Delivered");
  await expect(page.locator("#watch output")).toHaveText("5");
  const data = JSON.parse((await exportFile(page, "#download")).toString());
  expect(
    data.states.map((state: { command: string }) => state.command),
  ).toEqual([
    "start",
    "confirm",
    "pack",
    "standard",
    "drive",
    "dispatch",
    "deliver",
  ]);
  await page.locator("#advance").click();
  await expect(current).toHaveText("At door");
});

test("a paused guide saves only completed steps and resumes without a pending timer", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?guide");
  const run = page.locator("#advance");
  await expect(run).toHaveText("Run");
  await page.clock.install();
  await run.click();
  await page.clock.runFor(1150);
  await run.click();
  await page.clock.runFor(3000);
  await expect(page.locator("#current-state")).toHaveText("Confirmed");
  const buffer = await exportFile(page, "#save-session");
  await page.locator("#demo").click();
  await page.locator("#open").click();
  await page
    .locator("header input[type=file]")
    .setInputFiles({
      name: "delivery.fukan.json",
      mimeType: "application/json",
      buffer,
    });
  await expect(page.locator("#guide")).toBeVisible();
  await page.clock.runFor(3000);
  await expect(page.locator("#position")).toHaveText("Step 1 / 1");
  await run.click();
  await page.clock.runFor(1200);
  await expect(page.locator("#current-state")).toHaveText("Packed");
  await expect(page.locator("#guide-status")).toHaveText("Choose a branch");
});

test("mobile Guide fits both branches and respects reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?workspace");
  await page.locator("#guide-view").click();
  for (const label of ["ship", "refund"])
    await expect(
      page.getByRole("button", { name: "Choose " + label }),
    ).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Choose refund" }).click();
  await expect(page.locator("#guide")).toContainText("Refunded");
  expect(
    await page
      .locator("#guide")
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
  await page.locator("#space-view").click();
  await expect(page.locator("#map .current")).toContainText("Refunded");
});

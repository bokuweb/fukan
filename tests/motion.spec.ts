import { test, expect } from "@playwright/test";

test("watch moves between changes and skips repeated values", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Watch observation.shipped" }).click();
  const watch = page.locator("#watch");
  await expect(watch.locator("output")).toHaveText("false");
  await page.getByRole("button", { name: "Next change" }).click();
  await expect(page.locator("#step")).toHaveText("Step 4");
  await expect(watch.locator("output")).toHaveText("true");
  await page.locator("#next").click();
  await page.getByRole("button", { name: "Previous change" }).click();
  await expect(page.locator("#step")).toHaveText("Step 4");
  await page.getByRole("button", { name: "Stop watching" }).click();
  await expect(watch).toBeHidden();
});

test("branch preview leaves the watch untouched and a revised branch replaces its future", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?motion");
  const value = page.locator("#watch output");
  await expect(value).toHaveText('"Cart"');
  await page.locator("#trail button").nth(2).click();
  const refund = page
    .locator("#choices button")
    .filter({ hasText: "Refunded" });
  await refund.hover();
  await expect(refund).toContainText("paid = false");
  await expect(page.locator("#detail")).toContainText("Refunded");
  await expect(value).toHaveText('"Paid"');
  await refund.click();
  await expect(value).toHaveText('"Refunded"');
  await expect(page.locator(".map-pulse")).toHaveCount(0);
  await page.locator("#undo").click();
  await page.getByRole("button", { name: "Next change" }).click();
  await expect(value).toHaveText('"Shipped"');
  await page.locator("#demo").click();
  await expect(page.locator("#watch")).toBeHidden();
});

test("a new transition replaces the moving marker and reduced motion cancels it", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?explore");
  await page.locator("#speed").selectOption("0.5");
  await page.locator("#choices button").last().click();
  await expect(page.locator(".map-pulse")).toHaveCount(1);
  await page.locator("#prev").click();
  await expect(page.locator("#map .current")).toContainText("Cart");
  await expect(page.locator(".map-pulse")).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".map-pulse")).toHaveCount(0);
  await page.locator("#next").click();
  await expect(page.locator("#map .current")).toContainText("Declined");
  await expect(page.locator(".map-pulse")).toHaveCount(0);
});

test("hovering a destination previews the same change as its branch", async ({
  page,
}) => {
  await page.goto("/?explore");
  await page.locator("#map [data-node]").filter({ hasText: "Paid" }).hover();
  await expect(page.locator("#variables")).toContainText("Preview");
  await expect(page.locator("#choices .preview")).toContainText("paid = true");
  await expect(page.locator("#detail")).toContainText("true");
  await expect(page.locator("#position")).toHaveText("Step 0 / 0");
  await page.mouse.move(0, 0);
  await expect(page.locator("#variables")).toHaveText("Variables");
  await expect(page.locator("#detail")).not.toContainText("true");
});

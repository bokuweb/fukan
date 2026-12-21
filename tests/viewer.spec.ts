import { test, expect } from "@playwright/test";
test("load a trace, inspect changes, jump to a Tenkei mismatch", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#open").click();
  await page
    .locator("header input[type=file]")
    .setInputFiles("examples/order.itf.json");
  await expect(page.locator("#step")).toHaveText("Step 0");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#detail")).toContainText("Declined");
  await page.locator("#attach").click();
  await page
    .locator("header input[type=file]")
    .setInputFiles("examples/order.tenkei.json");
  await expect(page.locator(".bad.selected")).toContainText("In transit");
  await expect(page.locator("#failure")).toContainText("Actual false");
  await page.locator("#play").click();
  await expect(page.locator(".selected")).toContainText("Delivered");
  await expect(page.locator("#play")).toHaveText("Play");
});
test("mobile layout and invalid file recovery", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 770 });
  await page.goto("/");
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.locator("#error")).toBeVisible();
  await page.locator("#demo").click();
  await expect(page.locator("#error")).toBeHidden();
  await page.locator("#next").click();
  await expect(page.locator(".selected")).toBeInViewport();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375);
});
test("the graph, timeline and change filter follow the selected step", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator("#filter").click();
  await expect(page.locator("#detail")).not.toContainText(
    "observation.shipped",
  );
  await page.getByRole("button", { name: /STEP 04/ }).click();
  await expect(page.locator("#detail")).toContainText("observation.shipped");
  await expect(page.getByRole("slider")).toHaveValue("4");
  await page.getByRole("slider").press("ArrowLeft");
  await expect(page.locator("[aria-current=step]")).toContainText("Packed");
  await expect(page.locator(".beam")).toHaveCount(0);
  await page.locator("#speed").selectOption("2");
  await page.locator("#play").click();
  await expect(page.locator("[aria-current=step]")).toContainText("Delivered");
  await expect(page.locator("#play")).toHaveText("Play");
});

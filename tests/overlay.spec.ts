import { test, expect } from "@playwright/test";

test("overlay replays two paths, isolates the changed charge and opens the corresponding path", async ({
  page,
}) => {
  await page.goto("/?overlay");
  const changed = page.locator(".vg-node[data-status=changed]");
  await expect(changed).toContainText("A 22 B 25");
  await expect(
    page.locator(".vg-node[data-status=shared]").filter({ hasText: "fee" }),
  ).toContainText("6");
  await page.locator(".vg-replay").click();
  await page.locator(".vg-differences").click();
  await expect(page.locator(".vg-differences")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await changed.click();
  await expect(page.locator(".vg-jump")).toHaveCount(2);
  await page.locator(".vg-jump[data-path=B]").click();
  await page.locator("#explain").click();
  await expect(page.locator(".failure-path .failed")).toContainText("S5");
  await page.keyboard.press("Escape");
  await page.locator("#undo").click();
  await page.locator("#explain").click();
  await expect(page.locator(".failure-path .failed")).toContainText("S4");
});

test("a three-way overlay preserves selection and fits a narrow dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?failures");
  await page.getByRole("button", { name: "+ Add path" }).click();
  await page.locator("#overlay-graphs").click();
  await expect(
    page
      .locator(".vg-node[data-status=exclusive]")
      .filter({ hasText: "attempts" })
      .first(),
  ).toContainText("C");
  await page.locator(".vg-fit").click();
  await expect(page.locator(".vg-fit")).toHaveAttribute("aria-pressed", "true");
  expect(
    await page
      .locator("#counterexample")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Back to comparison" }).click();
  await expect(page.getByRole("button", { name: "Remove C" })).toBeVisible();
});

test("navigate from the changed total to a path-specific input and back", async ({
  page,
}) => {
  await page.goto("/?overlay");
  await page.locator(".vg-differences").click();
  const selected = page.locator(".vg-node[aria-pressed=true]");
  await expect(selected.locator("code")).toHaveText("total");
  await expect(page.locator(".vg-jump")).toHaveCount(2);
  await page.getByRole("button", { name: "Next difference" }).click();
  await expect(selected).toHaveAttribute("data-status", "exclusive");
  await expect(page.locator(".vg-jump")).toHaveCount(1);
  await page.getByRole("button", { name: "Previous difference" }).click();
  await expect(selected.locator("code")).toHaveText("total");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".vg-position")).toHaveText("5 / 5");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".vg-position")).toHaveText("1 / 5");
  await page.locator(".vg-replay").click();
  await expect(page.locator(".vg-differences")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(selected.locator("code")).toHaveText("safeInvoice");
});

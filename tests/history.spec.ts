import { test, expect } from "@playwright/test";

test("follow the inputs before a simultaneous reset, then inspect a different dependency", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?lineage");
  const dialog = page.locator("#counterexample");
  const values = dialog.locator(".history-line code");
  await expect(values).toHaveText([
    "charged = 21",
    "subtotal = 18",
    "units = 2",
    "units = 1",
  ]);
  await expect(dialog.locator(".history-expression")).toHaveText([
    "charged' = subtotal + fee",
    "subtotal' = units * price",
    "units' = units + 1",
  ]);
  expect(await dialog.evaluate((d) => d.clientWidth >= d.scrollWidth)).toBe(
    true,
  );
  await dialog.getByRole("button", { name: /price/ }).click();
  await expect(values).toHaveText([
    "charged = 21",
    "subtotal = 18",
    "price = 9",
  ]);
  await dialog.getByRole("button", { name: /fee/ }).click();
  await expect(values).toHaveText(["charged = 21", "fee = 3"]);
  await dialog.getByRole("button", { name: /violation/i }).click();
  await expect(dialog.locator(".failure-path")).toContainText("Step 3");
  await dialog.getByRole("button", { name: "Trace inputs" }).click();
  await dialog.getByRole("button", { name: /Step 2 · quote/ }).click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 3");
});

test("an equal-value reassignment still reads the previous input, not the guard", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Snapshot {
    var active: bool
    var x: int
    var y: int
    val safe = not(active) or y < 2
    def twice(n: int): int = n * 2
    action init = all { active' = false, x' = 1, y' = 2 }
    action step = all { not(active), active' = true, x' = 9, y' = twice(x) }
  }`);
  await page.locator("#invariant").fill("safe");
  await page.locator("#explore").click();
  await page.locator("#check-result").click();
  await page.locator("#explain").click();
  await page.locator("#trace-inputs").click();
  await page
    .locator(".failure-body > .history-inputs")
    .getByRole("button", { name: /y/ })
    .click();
  await expect(page.locator(".history-line code")).toHaveText([
    "y = 2",
    "x = 1",
  ]);
  await expect(
    page.locator(".history-inputs button").filter({ hasText: "active" }),
  ).toHaveCount(1);
});

test("a merged transition with two different assignments has no invented source", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Ambiguous {
    var x: int
    var y: int
    var command: str
    val safe = y == 0
    action init = all { x' = 1, y' = 0, command' = "start" }
    action step = any {
      all { y' = x, x' = x, command' = "set" },
      all { y' = 1, x' = x, command' = "set" },
    }
  }`);
  await page.locator("#invariant").fill("safe");
  await page.locator("#explore").click();
  await page.locator("#check-result").click();
  await page.locator("#explain").click();
  await page.locator("#trace-inputs").click();
  await expect(page.locator(".history")).toContainText(
    "No unambiguous assignment",
  );
  await expect(page.locator(".history-line code")).toHaveText(["y = 1"]);
});

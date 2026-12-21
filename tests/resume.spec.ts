import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

async function download(page: Page, selector: string) {
  const file = page.waitForEvent("download");
  await page.locator(selector).click();
  return readFile(await (await file).path());
}

async function openSession(page: Page, buffer: Buffer) {
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "checkout.fukan.json",
    mimeType: "application/json",
    buffer,
  });
}

test("resume a comparison at the watched step with both branches tried", async ({
  page,
}) => {
  await page.goto("/?compare");
  await page.getByRole("button", { name: "Watch observation.status" }).click();
  await page.locator("#prev").click();
  await expect(page.locator("#current-state")).toHaveText("Paid");
  const saved = await download(page, "#save-session");
  expect(JSON.parse(saved.toString()).format).toBe("fukan/1");

  await page.goto("/");
  await expect(page.locator("#comparison")).toBeHidden();
  await openSession(page, saved);
  const comparison = page.locator("#comparison");
  await expect(comparison).toBeVisible();
  await expect(comparison).toContainText("Shipped");
  await expect(comparison).toContainText("Refunded");
  await expect(page.locator("#pin")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#position")).toHaveText("Step 2 / 3");
  await expect(page.locator("#watch output")).toHaveText('"Paid"');
  await page.locator("#space-view").click();
  await expect(page.locator("#progress")).toContainText("4/6 tried");
  await page.getByRole("button", { name: "Next change" }).click();
  await expect(page.locator("#watch output")).toHaveText('"Refunded"');
});

test("a broken saved path leaves the current selection and ITF export intact", async ({
  page,
}) => {
  await page.goto("/?compare");
  await expect(page.locator("#current-state")).toHaveText("Refunded");
  const invalid = JSON.parse(
    (await download(page, "#save-session")).toString(),
  );
  invalid.route.edges[0] = -1;
  await page.locator("#prev").click();
  await openSession(page, Buffer.from(JSON.stringify(invalid)));
  await expect(page.locator("#error")).toBeVisible();
  await expect(page.locator("#current-state")).toHaveText("Paid");
  await expect(page.locator("#position")).toHaveText("Step 2 / 3");
  const itf = JSON.parse((await download(page, "#download")).toString());
  expect(itf.states.map((state: { command: string }) => state.command)).toEqual(
    ["start", "decline", "pay", "refund"],
  );
});

test("progress distinguishes converging edges, survives undo and leads to a shortest path", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 820 });
  await page.goto("/?progress");
  const panel = page.locator("#progress-dialog");
  const rows = panel.locator(".progress-list button");
  await expect(panel).toBeVisible();
  await expect(rows).toHaveCount(2);
  await panel.getByRole("button", { name: "All", exact: true }).click();
  await expect(rows).toHaveCount(6);
  await panel.getByRole("button", { name: "Untried", exact: true }).click();
  await rows.filter({ hasText: "cancel" }).click();
  await expect(page.locator("#current-state")).toHaveText("Cancelled");
  const itf = JSON.parse((await download(page, "#download")).toString());
  expect(itf.states.map((s: { command: string }) => s.command)).toEqual([
    "start",
    "decline",
    "cancel",
  ]);
  await page.locator("#undo").click();
  await expect(page.locator("#progress")).toContainText("5/6 tried");
  await page.locator("#progress").click();
  await expect(rows).toHaveCount(1);
  await rows.click();
  await expect(page.locator("#position")).toHaveText("Step 1 / 1");
  await expect(page.locator("#current-state")).toHaveText("Paid");
  await expect(page.locator("#progress")).toContainText("6/6 tried");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375);
});

test("dropping a saved exploration restores the recorded invariant result", async ({
  page,
}) => {
  await page.goto("/?check");
  await page.locator("#check-result").click();
  const saved = await download(page, "#save-session");
  await page.goto("/");
  const dataTransfer = await page.evaluateHandle((data) => {
    const files = new DataTransfer();
    files.items.add(
      new File([data], "saved.fukan.json", { type: "application/json" }),
    );
    return files;
  }, saved.toString());
  await page.dispatchEvent("body", "dragover", { dataTransfer });
  await expect(page.locator("#drop-zone")).toBeVisible();
  await page.dispatchEvent("body", "drop", { dataTransfer });
  await expect(page.locator("#drop-zone")).toBeHidden();
  await expect(page.locator("#check-result")).toContainText("Saved · noRefund");
  await expect(page.locator("#current-state")).toHaveText("Refunded");
});

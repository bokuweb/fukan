import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function snapshot(page: Page) {
  const event = page.waitForEvent("download");
  await page.locator("#save-model").click();
  return JSON.parse(await readFile(await (await event).path(), "utf8"));
}

test("breadth search pauses at the budget and resumes without re-expanding a state", async ({
  page,
}) => {
  await page.goto("/?target");
  await page.locator("#target-value").fill("16");
  await page.locator("#target-budget").fill("3");
  await page.locator("#run-search").click();
  await expect(page.locator("#search-result")).toContainText(
    "No match within budget",
  );
  await expect(page.locator("#position")).toHaveText("Step 0 / 0");
  expect((await snapshot(page)).model.expansions).toEqual([[3], [4], [5]]);
  await page.locator("#resume-search").click();
  await expect(page.locator("#result-state")).toHaveText("S15 · n = 16");
  await expect(page.locator("#position")).toHaveText("Step 4 / 4");
  const saved = await snapshot(page);
  expect(saved.model.expansions).toEqual([[3], [4], [5], [6], [7]]);
  expect(saved.space.nodes).toHaveLength(17);
  await page.locator("#undo").click();
  await expect(page.locator("#position")).toHaveText("Step 0 / 0");
  await page.locator("#result-state").click();
  await expect(page.locator("#position")).toHaveText("Step 4 / 4");
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "target.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await expect(page.locator("#restore-model")).toBeVisible();
  await expect(page.locator("#target")).toBeHidden();
  await page.locator("#restore-model").click();
  await expect(page.locator("#flow")).toBeVisible();
  expect(await snapshot(page)).toEqual(saved);
});

test("depth priority finds the target earlier and known states cost no expansions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?target");
  await page.locator("#target-value").fill("16");
  await page.locator("#target-budget").fill("2");
  await page.getByText("Depth first", { exact: true }).click();
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText("S9 · n = 16");
  await expect(page.locator("#search-result")).toContainText("2 expanded");
  const saved = await snapshot(page);
  expect(saved.model.expansions).toEqual([[3], [7]]);
  await page.locator("#edit-search").click();
  await page.locator("#target-op").selectOption(">=");
  await page.locator("#target-value").fill("1");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText("S0 · n >= 1");
  await expect(page.locator("#search-result")).toContainText(
    "Already known · 0 expanded",
  );
  expect((await snapshot(page)).space).toEqual(saved.space);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
});

test("invariant search stops at a violation, and exhaustion is distinct from a budget stop", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Count {
 var n: int
 action init = n' = 0
 action step = all { n < 4, n' = n + 1 }
 val safe = n < 3
 }`);
  await page.locator("#invariant").fill("safe");
  await page.locator("#start-small").click();
  await page.locator("#target").click();
  await page
    .locator("#target-field")
    .selectOption({ label: "Violation · safe" });
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText(
    "S3 · Invariant violation",
  );
  await expect(page.locator("#check-result")).toContainText("1 violation");
  await page.locator("#edit-search").click();
  await page.locator("#target-field").selectOption("n");
  await page.locator("#target-op").selectOption("!=");
  await page.locator("#target-value").fill("abc");
  await page.locator("#run-search").click();
  await expect(page.locator("#target-dialog")).toBeVisible();
  await page.locator("#target-op").selectOption("=");
  await page.locator("#target-value").fill("9");
  await page.locator("#run-search").click();
  await expect(page.locator("#search-result")).toContainText(
    "No match in reachable states",
  );
  await expect(page.locator("#position")).toHaveText("Step 3 / 3");
  await expect(page.locator("#resume-search")).toBeHidden();
});

test("cancelling a search discards its partial work before retry", async ({
  page,
}) => {
  await page.goto("/?target");
  await page.waitForSelector("#target-dialog");
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>("#run-search")!.click();
    document.querySelector<HTMLButtonElement>("#recheck button")!.click();
  });
  await expect(page.locator("#summary")).toContainText("7 states");
  expect((await snapshot(page)).model.expansions).toBeUndefined();
  await page.locator("#target").click();
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText("S41 · n = 42");
  await expect(page.locator("#summary")).toContainText("43 states");
});

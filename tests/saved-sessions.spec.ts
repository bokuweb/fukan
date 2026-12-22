import { test, expect, type Page } from "@playwright/test";

async function open(page: Page) {
  await page.goto("/?frontier");
  await expect(page.locator("#expand-state")).toHaveText("Expand S4");
  await page.locator("#autosave").click();
}

async function save(page: Page, label: string) {
  await page.getByLabel("Session name", { exact: true }).fill(label);
  await page.getByRole("button", { name: "Save snapshot" }).click();
  await expect(page.locator("#saved-sessions li strong").first()).toHaveText(
    label,
  );
}

test("snapshots retain their own exploration and source after recovery is cleared", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page);
  await save(page, "Before expansion");
  await page.getByLabel("Save locally").selectOption("source");
  await page.keyboard.press("Escape");
  await page.locator("#expand-state").click();
  await expect(page.locator("#summary")).toContainText("9 states");
  await page.locator("#autosave").click();
  await save(page, "After expansion");
  await page.getByLabel("Save locally").selectOption("off");
  await page.locator("#forget-local").click();
  await page.locator("#forget-local").click();
  await open(page);
  await expect(page.locator("#resume-local")).toBeDisabled();
  const rows = page.locator("#saved-sessions li");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Source included");
  await expect(rows.last()).toContainText("No source");
  expect(
    await page
      .locator("#autosave-dialog")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await rows.first().getByText("Restore").click();
  await expect(page.locator("#summary")).toContainText("9 states");
  await expect(page.locator("#restore-model")).toBeVisible();
  await page.locator("#autosave").click();
  await rows.last().getByText("Restore").click();
  await expect(page.locator("#summary")).toContainText("7 states");
  await expect(page.locator("#restore-model")).toBeHidden();
});

test("a rename in another tab cancels a pending deletion", async ({
  page,
  context,
}) => {
  await open(page);
  await save(page, "Baseline");
  const other = await context.newPage();
  await open(other);
  const list = page.locator("#saved-sessions");
  await list.getByText("Delete").click();
  await expect(list.getByText("Confirm delete")).toBeVisible();
  await other.getByText("Rename", { exact: true }).click();
  const input = other.getByLabel("New session name");
  await input.fill("Reference");
  await input.press("Enter");
  await expect(list.getByText("Reference")).toBeVisible();
  await expect(list.getByText("Confirm delete")).toBeHidden();
  await list.getByText("Delete").click();
  await list.getByText("Confirm delete").click();
  await expect(other.locator("#saved-sessions li")).toHaveCount(0);
});

test("a failed save leaves the previous snapshot available", async ({
  page,
}) => {
  await open(page);
  await save(page, "Baseline");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("No space", "QuotaExceededError");
    };
  });
  await page.getByLabel("Session name").fill("Retry");
  await page.getByText("Save snapshot").click();
  await expect(page.locator("#saved-sessions")).toContainText(
    "Could not save snapshot",
  );
  await open(page);
  await expect(page.locator("#saved-sessions li strong")).toHaveText(
    "Baseline",
  );
});

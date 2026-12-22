import { test, expect, type Page } from "@playwright/test";

async function refine(page: Page) {
  await page.goto("/?rounds");
  await page.getByRole("button", { name: "Validate beyond map" }).click();
  const result = page.locator(".condition-validation");
  await expect(result).toContainText("Failures · 16 matched · 0 excluded");
  const picker = result.getByRole("combobox", { name: "Counterexample" });
  await expect(picker.locator("option")).toHaveCount(16);
  await expect(result).toContainText("damage → dispatch");
  await picker.selectOption("1");
  await expect(result).toContainText("recall → dispatch");
  await expect(result).toContainText("recalled false → true");
  const rule = page.locator(".avoid-condition");
  await expect(rule.locator(".avoid-expression code")).toHaveCount(12);
  await expect(rule.locator(".added-check")).toHaveCount(2);
  await expect(rule).toContainText("recalled = false");
  await expect(rule).toContainText("damaged = false");
}

test("two kinds of counterexample refine the rule and survive a reload with comparison", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await refine(page);
  await page.getByRole("button", { name: "Validate refined rule" }).click();
  await expect(page.locator(".condition-validation")).toContainText(
    "Failures · 0 matched · 16 excluded",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#autosave")).toHaveAttribute(
    "data-state",
    "saved",
  );
  await page.reload();
  await expect(page.locator("#counterexample")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#autosave").click();
  await expect(page.locator("#autosave-dialog p")).toContainText(
    "2 validation rounds",
  );
  await page.getByRole("button", { name: "Restore exploration" }).click();
  await expect(page.locator("#restore-model")).toBeHidden();
  await page.locator("#validation-history").click();
  await page.getByRole("button", { name: "Compare latest two" }).click();
  const panel = page.locator(".validation-comparison");
  await expect(panel).toContainText("2 added · 0 removed");
  await expect(panel).toContainText("0 shared transitions");
  await expect(panel.locator("mark")).toHaveCount(2);
  await panel.locator("summary").click();
  await expect(panel.locator("details code")).toContainText("checks.sealed");
  await panel.getByLabel("To round").selectOption("1");
  await expect(panel).toContainText("Choose two different rounds");
  await panel.getByLabel("From round").selectOption("2");
  await expect(panel).toContainText("0 added · 2 removed");
  for (const selector of ["header", "#validation-log"])
    expect(
      await page
        .locator(selector)
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  await page
    .locator("#validation-log li")
    .last()
    .getByRole("button", { name: "Review condition" })
    .click();
  await page.locator(".witness-select select").selectOption("1");
  await page.getByRole("button", { name: "Open counterexample" }).click();
  await expect(page.locator("#position")).toHaveText("Step 3 / 3");
  await expect(page.locator("#trail button").nth(2)).toHaveAttribute(
    "title",
    /^recall →/,
  );
});

test("local source opt-in supports resuming, and off and forget survive reload", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#autosave").click();
  await page.getByLabel("Save locally").selectOption("source");
  await page.getByRole("button", { name: "Close autosave" }).click();
  await refine(page);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator("#counterexample")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#autosave").click();
  await expect(page.locator("#autosave-dialog p")).toContainText(
    "Source included",
  );
  await page.getByRole("button", { name: "Restore exploration" }).click();
  await page.locator("#validation-history").click();
  await page.getByRole("button", { name: "Review condition" }).click();
  await page.getByRole("button", { name: "Validate refined rule" }).click();
  await expect(page.locator(".condition-validation")).toContainText(
    "No counterexample found",
  );
  await page.keyboard.press("Escape");
  await page.locator("#autosave").click();
  await page.getByLabel("Save locally").selectOption("off");
  await expect(page.locator("#autosave-dialog p")).toContainText("No source");
  await page.getByRole("button", { name: "Forget copy" }).click();
  await page.getByRole("button", { name: "Confirm removal" }).click();
  await page.reload();
  await expect(page.locator("#counterexample")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#autosave").click();
  await expect(
    page.getByRole("button", { name: "Restore exploration" }),
  ).toBeDisabled();
  await expect(page.getByLabel("Save locally")).toHaveValue("off");
});

test("automatic example playback cannot overwrite an existing exploration", async ({
  page,
}) => {
  await page.goto("/?audit");
  await page.getByRole("button", { name: "Validate beyond map" }).click();
  await expect(page.locator(".condition-validation")).toContainText(
    "Original condition refuted",
  );
  await page.keyboard.press("Escape");
  await page.locator("#autosave").click();
  await expect(page.locator("#autosave-dialog p")).toContainText("audit.qnt");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?motion");
  await expect(page.locator("#position")).toHaveText("Step 3 / 3", {
    timeout: 9000,
  });
  await page.locator("#autosave").click();
  await expect(page.locator("#autosave-dialog p")).toContainText("audit.qnt");
  await page.getByRole("button", { name: "Restore exploration" }).click();
  await expect(page.locator("#validation-history")).toContainText("1");
});

test("an unavailable browser store leaves manual exports working", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "fukan.autosave")
        throw new DOMException("No space", "QuotaExceededError");
      return write.call(this, key, value);
    };
  });
  await page.goto("/?frontier");
  await expect(page.locator("#autosave")).toHaveAttribute(
    "data-state",
    "error",
  );
  await page.locator("#autosave").click();
  await expect(page.locator("#autosave-dialog p")).toContainText(
    "Could not autosave",
  );
  await page.keyboard.press("Escape");
  const pending = page.waitForEvent("download");
  await page.locator("#save-session").click();
  expect((await pending).suggestedFilename()).toMatch(/\.fukan\.json$/);
});

test("a newly saved copy from another tab needs its own removal confirmation", async ({
  page,
  context,
}) => {
  await page.goto("/?frontier");
  await expect(page.locator("#autosave")).toHaveAttribute(
    "data-state",
    "saved",
  );
  await page.locator("#autosave").click();
  await page.getByRole("button", { name: "Forget copy" }).click();
  await expect(
    page.getByRole("button", { name: "Confirm removal" }),
  ).toBeVisible();
  const next = await context.newPage();
  await next.goto("/?audit");
  await next.getByRole("button", { name: "Validate beyond map" }).click();
  await expect(next.locator(".condition-validation")).toContainText(
    "Original condition refuted",
  );
  await expect(page.locator("#autosave-dialog p")).toContainText("audit.qnt");
  await expect(page.getByRole("button", { name: "Forget copy" })).toBeVisible();
  await page.getByRole("button", { name: "Restore exploration" }).click();
  await expect(page.locator("#validation-history")).toContainText("1");
});

import { test, expect } from "@playwright/test";

test("a late hold refutes the revised rule and the final round survives snapshot restore", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?auto");
  await page
    .getByRole("button", { name: "Auto validate", exact: true })
    .click();
  const summary = page.locator(".auto-validation");
  await expect(summary.locator("li")).toHaveText([
    "R1 · 12 checks · 11 counterexamples",
    "R2 · 13 checks · 7 counterexamples",
    "R3 · 14 checks · 0 counterexamples",
  ]);
  await expect(summary).toContainText("No further counterexample found");
  await expect(page.locator(".condition-validation code")).toHaveCount(14);
  expect(
    await page
      .locator("#counterexample")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  const branches = page.locator(".avoid-ranks button");
  await branches.nth(1).click();
  await expect(summary).toBeHidden();
  await branches.first().click();
  await summary.getByRole("button", { name: "Review rounds" }).click();
  await expect(page.locator("#validation-log li")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await page.locator("#autosave").click();
  await page.getByLabel("Session name", { exact: true }).fill("Release");
  await page.getByRole("button", { name: "Save snapshot" }).click();
  await page.reload();
  await expect(page.locator("#counterexample")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#autosave").click();
  await page
    .locator("#saved-sessions")
    .getByRole("button", { name: "Restore" })
    .click();
  await page.locator("#validation-history").click();
  await expect(page.locator("#validation-log li")).toHaveCount(3);
  await page.getByRole("button", { name: "Compare latest two" }).click();
  await expect(page.locator(".validation-comparison mark")).toContainText(
    "hold",
  );
});

test("auto validation after a manual round keeps history numbering", async ({
  page,
}) => {
  await page.goto("/?rounds");
  await page.getByRole("button", { name: "Validate beyond map" }).click();
  await page
    .getByRole("button", { name: "Auto validate", exact: true })
    .click();
  await expect(page.locator(".auto-validation li")).toHaveText([
    "R2 · 12 checks · 0 counterexamples",
    "R3 · 12 checks · 0 counterexamples",
  ]);
});

test("cancel discards the run and a final refutation stays visible on retry", async ({
  page,
}) => {
  await page.goto("/?audit");
  const button = page.getByRole("button", {
    name: "Auto validate",
    exact: true,
  });
  await button.evaluate((el) => {
    el.click();
    document.querySelector<HTMLButtonElement>("#recheck button")!.click();
  });
  await expect(page.locator("#validation-history")).toBeHidden();
  await page.locator("#explain").click();
  await page.locator("#find-avoidance").click();
  await button.click();
  await expect(page.locator(".auto-validation")).toContainText(
    "Counterexample in the final round",
  );
  await expect(page.locator(".condition-validation")).toContainText(
    "revoked false → true",
  );
  await expect(page.locator(".avoid-condition .added-check")).toContainText(
    "revoked = false",
  );
});

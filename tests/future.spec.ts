import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function partial(page: Page) {
  await page.goto("/");
  await page.locator("#quint").click();
  await page
    .locator("#source")
    .fill(await readFile("examples/future.qnt", "utf8"));
  await page.locator("#invariant").fill("covered");
  await page.locator("#steps").fill("2");
  await page.locator("#explore").click();
  await page.locator("#check-result").click();
  await page.locator("#explain").click();
  await page.locator("#find-avoidance").click();
  await expect(page.locator(".avoid-future")).toContainText(
    "Future checks incomplete",
  );
}
async function save(page: Page) {
  const file = page.waitForEvent("download");
  await page.locator("#save-model").click();
  return JSON.parse(await readFile(await (await file).path(), "utf8"));
}
test("a passing OR condition and a later violation apply at different steps", async ({
  page,
}) => {
  await page.goto("/?future");
  const expr = page.locator(".avoid-expression");
  await expect(expr.locator('[data-matches="true"]')).toHaveText("balance ≤ 2");
  await expect(expr.locator("small")).toHaveText("OR");
  await expect(expr).toContainText("balance ≤ 2");
  await expect(expr).toContainText("balance ≥ 8");
  await expect(page.locator(".avoid-condition")).toContainText(
    "4 passes and 0 of 1 failure",
  );
  const report = page.locator(".avoid-future");
  await expect(report).toContainText("Violation in 2 steps");
  await expect(report.locator(".future-change")).toHaveText("balance 1 → 3");
  await expect(report.locator("span code")).toHaveText(["renew", "addFee"]);
  const choices = page.getByLabel("Passing path", { exact: true });
  await choices.selectOption("1");
  await expect(report).toContainText("No reachable violation found");
  await expect(report).toContainText("3 states checked");
  await expect(expr.locator('[data-matches="true"]')).toHaveText("balance ≥ 8");
  await expect(report.getByRole("button")).toHaveCount(0);
  await choices.selectOption("0");
  await page.getByRole("button", { name: "Open later failure" }).click();
  await expect(page.locator("#position")).toHaveText("Step 4 / 4");
  await page.locator("#explain").click();
  await expect(page.locator(".failure-path")).toContainText("addFee");
  await page.keyboard.press("Escape");
  await page.locator("#undo").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  await page.locator("#explain").click();
  await expect(page.locator(".failure-path")).toContainText("confirm");
});
test("expand only the chosen future, keep that choice and persist each batch", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await partial(page);
  const choices = page.getByLabel("Passing path", { exact: true });
  await choices.selectOption("1");
  const inspect = page.getByRole("button", { name: "Explore future" });
  await inspect.click();
  const report = page.locator(".avoid-future:visible");
  await expect(report).toContainText("No reachable violation found");
  await expect(choices).toHaveValue("1");
  await expect(page.locator(".avoid-trail.success")).toContainText("premium");
  await choices.selectOption("0");
  await expect(report).toContainText("Future checks incomplete");
  await inspect.click();
  await expect(report).toContainText("Violation in 2 steps");
  expect(
    await page
      .locator("#counterexample")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  expect(await report.evaluate((el) => el.clientHeight)).toBeLessThan(230);
  await page.keyboard.press("Escape");
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  const saved = await save(page);
  expect(saved.model.expansions).toHaveLength(5);
  expect(
    saved.model.expansions
      .flat()
      .map((i: number) => saved.space.nodes[i].state.phase),
  ).toEqual(["Open", "Renewing", "Closed", "Open", "Renewing"]);
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "future.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await page.locator("#restore-model").click();
  await expect(page.locator("#flow")).toBeVisible();
  expect(await save(page)).toEqual(saved);
});
test("cancel leaves the saved frontier untouched and retry starts from the original failure", async ({
  page,
}) => {
  await partial(page);
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>(".avoid-future button")!.click();
    document.querySelector<HTMLButtonElement>("#recheck button")!.click();
  });
  expect((await save(page)).model.expansions ?? []).toHaveLength(0);
  await page.locator("#explain").click();
  await page.locator("#find-avoidance").click();
  await page.getByRole("button", { name: "Explore future" }).click();
  await expect(page.locator(".avoid-future:visible")).toContainText(
    "Violation in 2 steps",
  );
  await page.keyboard.press("Escape");
  expect((await save(page)).model.expansions).toHaveLength(2);
});

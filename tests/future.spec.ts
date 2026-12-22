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
  const choices = page.getByRole("group", { name: "Ranked paths" });
  await expect(choices.locator("strong")).toHaveText([
    "premium",
    "plus",
    "basic",
  ]);
  const report = page.locator(".avoid-future");
  await expect(report).toContainText("No reachable violation found");
  await expect(report).toContainText("3 states checked");
  await expect(expr.locator('[data-matches="true"]')).toHaveText("balance ≥ 8");
  await expect(report.getByRole("button")).toHaveCount(0);
  await choices.getByRole("button", { name: /basic/ }).click();
  await expect(expr.locator('[data-matches="true"]')).toHaveText("balance ≤ 2");
  await expect(expr.locator("small")).toHaveText("OR");
  await expect(expr).toContainText("balance ≥ 8");
  await expect(page.locator(".avoid-condition")).toContainText(
    "4 passes and 0 of 1 failure",
  );
  await expect(report).toContainText("Violation in 2 steps");
  await expect(report.locator(".future-change")).toHaveText("balance 1 → 3");
  await expect(report.locator("span code")).toHaveText(["renew", "addFee"]);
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
  const choices = page.getByRole("group", { name: "Ranked paths" });
  await choices.getByRole("button", { name: /premium/ }).click();
  const inspect = page.getByRole("button", { name: "Explore future" });
  await inspect.click();
  const report = page.locator(".avoid-future:visible");
  await expect(report).toContainText("No reachable violation found");
  await expect(choices.getByRole("button").first()).toContainText("premium");
  await expect(choices.getByRole("button").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".avoid-trail.success")).toContainText("premium");
  await choices.getByRole("button", { name: /basic/ }).click();
  await expect(report).toContainText("Future checks incomplete");
  await inspect.click();
  await expect(report).toContainText("Violation in 2 steps");
  await expect(choices.locator("strong")).toHaveText([
    "premium",
    "starter",
    "plus",
    "basic",
  ]);
  await expect(choices.getByRole("button", { name: /basic/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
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

test("the nested admission rule follows the chosen route as its safety changes", async ({
  page,
}) => {
  await page.goto("/?rank");
  const paths = page.getByRole("group", { name: "Ranked paths" });
  await expect(paths.locator("strong")).toHaveText([
    "staff",
    "team",
    "visitor",
  ]);
  await expect(paths.locator(".rank-status")).toHaveText([
    "No violation",
    "Incomplete",
    "Violation in 1 step",
  ]);
  const expr = page.locator(".avoid-expression");
  await expect(expr.locator(":scope > code")).toHaveText("badge = true");
  await expect(expr.locator(":scope > small")).toHaveText("AND");
  await expect(expr.locator(".avoid-group small")).toHaveText("OR");
  await expect(expr).toContainText(
    /badge = true\s*AND\s*\(\s*trained = true\s*OR\s*escort = true\s*\)/,
  );
  await expect(expr.locator('[data-matches="true"]')).toHaveText([
    "badge = true",
    "trained = true",
  ]);
  await expect(page.locator(".avoid-condition")).toContainText(
    "3 passes and 0 of 5 failures",
  );
  const visitor = paths.getByRole("button", { name: /visitor/ });
  await visitor.press("Enter");
  await expect(page.locator(".future-chain")).toContainText("escortLeaves");
  await expect(expr.locator('[data-matches="true"]')).toHaveText([
    "badge = true",
    "escort = true",
  ]);
  await paths.getByRole("button", { name: /team/ }).click();
  await page.getByRole("button", { name: "Explore future" }).click();
  await expect(page.locator(".avoid-future:visible")).toContainText(
    "No reachable violation found",
  );
  await expect(paths.locator("strong")).toHaveText([
    "team",
    "staff",
    "visitor",
  ]);
  await expect(paths.getByRole("button").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Use this path" }).click();
  await expect(page.locator("#explain")).toBeHidden();
  await page.locator("#undo").click();
  await expect(page.locator("#explain")).toBeVisible();
});

test("two nested alternatives fit on a narrow screen without losing either group", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Access {
 var a: bool
 var b: bool
 var c: bool
 var d: bool
 var phase: int
 val allowed = phase < 2 or ((a or b) and (c or d))
 action init = all { a' = false, b' = false, c' = false, d' = false, phase' = 0 }
 action prepare = {
   nondet x = Set(false, true).oneOf()
   nondet y = Set(false, true).oneOf()
   nondet z = Set(false, true).oneOf()
   nondet w = Set(false, true).oneOf()
   all { phase == 0, phase' = 1, a' = x, b' = y, c' = z, d' = w }
 }
 action enter = all { phase == 1, phase' = 2, a' = a, b' = b, c' = c, d' = d }
 action step = any { prepare, enter }
}`);
  await page.locator("#invariant").fill("allowed");
  await page.locator("#steps").fill("3");
  await page.locator("#explore").click();
  await page.locator("#check-result").click();
  await page.locator("#explain").click();
  await page.locator("#find-avoidance").click();
  const expr = page.locator(".avoid-expression");
  await expect(expr.locator(":scope > small")).toHaveText("AND");
  await expect(expr.getByRole("group", { name: "Any of" })).toHaveCount(2);
  await expect(expr.locator("code")).toHaveCount(4);
  const labels = await page.locator(".avoid-ranks strong").allTextContents();
  expect(new Set(labels).size).toBe(3);
  await expect(page.locator(".avoid-condition")).toContainText(
    "9 passes and 0 of 7 failures",
  );
  expect(
    await page
      .locator("#counterexample")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});

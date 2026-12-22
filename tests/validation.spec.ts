import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function save(page: Page) {
  const pending = page.waitForEvent("download");
  await page.locator("#save-model").click();
  return JSON.parse(await readFile(await (await pending).path(), "utf8"));
}

test("a revoked badge refutes the frozen nine checks and opens the exact failure", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?audit");
  const suggestion = page.locator(".avoid-condition");
  await expect(suggestion.locator("code")).toHaveCount(9);
  const original = await suggestion.locator("code").allTextContents();
  await page.getByRole("button", { name: "Validate beyond map" }).click();
  const result = page.locator(".condition-validation");
  await expect(result).toContainText("Original condition refuted");
  await expect(result.locator(".avoid-expression code")).toHaveText(original);
  await expect(result).toContainText("Failures · 1 matched · 0 excluded");
  await expect(result).toContainText("revoked false → true");
  await expect(suggestion.locator("code")).toHaveCount(10);
  await expect(suggestion.locator(".added-check")).toContainText(
    "revoked = false",
  );
  await expect(suggestion).toContainText("0 of 10 failures");
  expect(
    await page
      .locator("#counterexample")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await result.getByRole("button", { name: "Open counterexample" }).click();
  await expect(page.locator("#position")).toHaveText("Step 3 / 3");
  const saved = await save(page);
  const edges = saved.route.edges.map((id: number) => saved.space.edges[id]);
  expect(edges.map((edge: { label: string }) => edge.label)).toEqual([
    "enroll",
    "revoke",
    "enter",
  ]);
  expect(saved.space.check.violations).toContain(edges.at(-1).to);
  await page.locator("#undo").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "audit.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await page.locator("#restore-model").click();
  await expect(page.locator("#flow")).toBeVisible();
  expect(await save(page)).toEqual(saved);
});

test("cancel preserves the old frontier and retry checks the same unseen failure", async ({
  page,
}) => {
  await page.goto("/?audit");
  const validate = page.getByRole("button", { name: "Validate beyond map" });
  await validate.waitFor();
  await validate.evaluate((el) => {
    el.click();
    document.querySelector<HTMLButtonElement>("#recheck button")!.click();
  });
  expect((await save(page)).model.expansions ?? []).toEqual([]);
  await expect(page.locator("#validation-history")).toBeHidden();
  await page.locator("#explain").click();
  await page.locator("#find-avoidance").click();
  await validate.click();
  await expect(page.locator(".condition-validation")).toContainText(
    "Failures · 1 matched · 0 excluded",
  );
});

async function validateExpiry(page: Page, expiry: number) {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Expiry {
    var ok: bool
    var age: int
    var inside: bool
    val safe = not(inside) or (ok and age < ${expiry})
    action init = all {ok'=false, age'=0, inside'=false}
    action prepare = all { age==0, age'=1, inside'=false, { nondet b = Set(false,true).oneOf() ok'=b } }
    action waitMore = all {age>0, age<${expiry === 8 ? 40 : 22}, ok, not(inside), age'=age+1, ok'=ok, inside'=false}
    action enter = all {age>0, not(inside), age'=age, ok'=ok, inside'=true}
    action step = any {prepare, waitMore, enter}
  }`);
  await page.locator("#invariant").fill("safe");
  await page.locator("#steps").fill("2");
  await page.locator("#explore").click();
  await page.locator("#check-result").click();
  await page.locator("#explain").click();
  await page.locator("#find-avoidance").click();
  await page.getByRole("button", { name: "Validate beyond map" }).click();
}

test("testing the refined rule starts a new evidence window", async ({
  page,
}) => {
  await validateExpiry(page, 8);
  const report = page.locator(".condition-validation");
  await expect(report).toContainText("Original condition refuted");
  await expect(page.locator(".added-check")).toContainText("age");
  await page.getByRole("button", { name: "Validate refined rule" }).click();
  await expect(report).toContainText("No new matches");
  await expect(report).toContainText("Failures · 0 matched");
  await page.keyboard.press("Escape");
  const { validations } = await save(page);
  expect(validations).toHaveLength(2);
  expect(validations[1].edgeStart).toBe(validations[0].edgeEnd);
  expect(validations[1].eligible.length).toBeGreaterThan(0);
  expect(validations[1].condition).not.toEqual(validations[0].condition);
});

test("continuing retains the original boundary through several batches", async ({
  page,
}) => {
  await validateExpiry(page, 22);
  const report = page.locator(".condition-validation");
  await expect(report).toContainText("No counterexample found");
  const first = await report.locator(".validation-counts").innerText();
  await page.keyboard.press("Escape");
  const saved = await save(page);
  expect(saved.validations).toHaveLength(1);
  await page.reload();
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "expiry.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  const history = page.locator("#validation-history");
  await history.click();
  const log = page.locator("#validation-log");
  await log.getByRole("button", { name: "Review condition" }).click();
  await expect(report).toContainText("No counterexample found");
  await report.getByRole("button", { name: "Continue validation" }).click();
  await expect(report).toContainText("Original condition refuted");
  await expect(report).toContainText("Passes · 20 matched · 0 excluded");
  await expect(report).toContainText("Failures · 1 matched · 0 excluded");
  await expect(report.locator(".avoid-expression code")).toHaveText(
    "ok = true",
  );
  await page.keyboard.press("Escape");
  await history.click();
  const rounds = log.getByRole("listitem");
  await expect(rounds).toHaveCount(2);
  await expect(rounds.first()).toContainText("Refuted");
  await rounds.last().getByRole("button", { name: "Review condition" }).click();
  await expect(report).toContainText("No counterexample found");
  expect(await report.locator(".validation-counts").innerText()).toEqual(first);
  await page.keyboard.press("Escape");
  expect((await save(page)).validations).toHaveLength(2);
});

test("unrelated new actions give no evidence about the original condition", async ({
  page,
}) => {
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
  await page.getByRole("button", { name: "Validate beyond map" }).click();
  const report = page.locator(".condition-validation");
  await expect(report).toContainText("No new matches");
  await expect(report).toContainText("Failures · 0 matched · 0 excluded");
  await expect(report).toContainText("Passes · 0 matched · 0 excluded");
  await expect(report.getByRole("button")).toHaveCount(0);
});

test("source-free session reopens the original evidence and exact counterexample", async ({
  page,
}) => {
  await page.goto("/?audit");
  await page.getByRole("button", { name: "Validate beyond map" }).click();
  await expect(page.locator(".condition-validation")).toContainText(
    "Original condition refuted",
  );
  await page.keyboard.press("Escape");
  const pending = page.waitForEvent("download");
  await page.locator("#save-session").click();
  const buffer = await readFile(await (await pending).path());
  expect(JSON.parse(buffer).model).toBeUndefined();
  await page.goto("/");
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "archive.fukan.json",
    mimeType: "application/json",
    buffer,
  });
  const history = page.locator("#validation-history");
  await history.click();
  const log = page.locator("#validation-log");
  await expect(log).toContainText("Refuted");
  await log.getByRole("button", { name: "Review condition" }).click();
  await expect(
    page.locator(".condition-validation .avoid-expression code"),
  ).toHaveCount(9);
  await expect(page.locator(".added-check")).toContainText("revoked = false");
  await page.keyboard.press("Escape");
  await history.click();
  await log.getByRole("button", { name: "Open counterexample" }).click();
  await expect(page.locator("#position")).toHaveText("Step 3 / 3");
});

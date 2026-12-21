import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function save(page: Page) {
  const download = page.waitForEvent("download");
  await page.locator("#save-model").click();
  return JSON.parse(await readFile(await (await download).path(), "utf8"));
}
async function find(page: Page, id: number) {
  await page.locator("#browse-frontier").click();
  await page.locator("#finder input").fill("S" + id);
  await page.keyboard.press("Enter");
  await expect(page.locator("#expand-state")).toHaveText("Expand S" + id);
}

test("only expand the selected state and replay the same branches after reopening", async ({
  page,
}) => {
  await page.goto("/?frontier");
  await expect(page.locator("#expand-state")).toHaveText("Expand S4");
  await page.locator("#pin").click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const zoom = await page.locator(".zoom-percent").innerText();
  await page.locator("#expand-state").click();
  await expect(page.locator("#summary")).toContainText("9 states");
  await expect(page.locator(".zoom-percent")).toHaveText(zoom);
  await expect(page.locator("#choices button")).toHaveCount(2);
  await expect(page.locator("#map [data-frontier]")).toHaveCount(5);
  await page.locator("#undo").click();
  await expect(page.locator("#position")).toHaveText("Step 1 / 1");
  await page.locator("#redo").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  await find(page, 3);
  await page.locator("#expand-state").click();
  await expect(page.locator("#summary")).toContainText("11 states");
  const session = await save(page);
  expect(session.model.expansions).toEqual([[4], [3]]);
  expect(
    session.space.edges.slice(6).map((e: { from: number }) => e.from),
  ).toEqual([4, 4, 3, 3]);
  expect(session.pinned.edges).toHaveLength(2);
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "saved.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(session)),
  });
  await expect(page.locator("#restore-model")).toBeVisible();
  await expect(page.locator("#frontier")).toBeHidden();
  await page.locator("#restore-model").click();
  await expect(page.locator("#flow")).toBeVisible();
  expect(await save(page)).toEqual(session);
});

test("a shortcut lowers existing depths and preserves the original violation", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Join {
 var x: int
 action init = x' = 0
 action via = all { x == 0, x' = 1 }
 action shortcut = all { x == 0, x' = 2 }
 action advance = all { x > 0, x' = if (x == 1) 3 else if (x == 2) 4 else x + 1 }
 action step = any { via, shortcut, advance }
 val safe = x < 5
 }`);
  await page.locator("#invariant").fill("safe");
  await page.locator("#start-small").click();
  await expect(page.locator("#summary")).toContainText("3 states");
  for (const id of [1, 3, 4, 2]) {
    await find(page, id);
    await page.locator("#expand-state").click();
    await expect(page.locator("#expand-state")).toBeHidden();
  }
  const { space } = await save(page);
  expect(space.nodes.map((n: { depth: number }) => n.depth)).toEqual([
    0, 1, 1, 2, 2, 3,
  ]);
  expect(space.check.violations).toEqual([5]);
  await page.locator("#find").click();
  await page
    .locator("#state-filters button")
    .filter({ hasText: "Violations" })
    .click();
  await expect(page.locator("#results code")).toHaveText("S5");
});

test("grow past the initial limit and find a distant state on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 810 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?frontier");
  for (const n of [15, 31, 63, 127, 255]) {
    await page.locator("#extend-model").click();
    await expect(page.locator("#summary")).toContainText(n + " states");
  }
  await page.locator("#browse-frontier").click();
  await expect(page.locator("#results code")).toHaveCount(50);
  await page.locator("#results .load-more").click();
  await expect(page.locator("#results code")).toHaveCount(100);
  await page.locator("#finder input").fill("S254");
  await page.keyboard.press("Enter");
  await page.locator("#expand-state").click();
  await expect(page.locator("#summary")).toContainText("257 states");
  await expect(page.locator("#position")).toHaveText("Step 7 / 7");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
});

test("unattempted states remain expandable after the evaluation budget runs out", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Budget {
 var x: int
 action init = x' = 0
 action step = { nondet n = 1.to(128).oneOf() x' = if(n == 129) 0 else x + 1 }
 }`);
  await page.locator("#steps").fill("90");
  await page.locator("#explore").click();
  await expect(page.locator("#summary")).toContainText("65 states");
  await find(page, 64);
  await page.locator("#expand-state").click();
  await expect(page.locator("#summary")).toContainText("66 states");
});

test("a capped graph can still be searched and exported", async ({ page }) => {
  await page.goto("/");
  await page.locator("#quint").click();
  const source = await readFile("examples/frontier.qnt", "utf8");
  await page.locator("#source").fill(source.replaceAll("512", "1024"));
  await page.locator("#steps").fill("10");
  await page.locator("#explore").click();
  await expect(page.locator("#summary")).toContainText("128 states");
  for (const count of [257, 515, 1024]) {
    await page.locator("#extend-model").click();
    await expect(page.locator("#summary")).toContainText(count + " states");
  }
  await expect(page.locator("#frontier")).toBeHidden();
  await page.locator("#find").click();
  await page.locator("#finder input").fill("S1023");
  await page.keyboard.press("Enter");
  await expect(page.locator("#limit")).toContainText("1024 states");
  const session = await save(page);
  expect(session.space.nodes).toHaveLength(1024);
  expect(session.space.edges).toHaveLength(1023);
});

test("cancel leaves the saved frontier intact and the next expansion recovers", async ({
  page,
}) => {
  await page.goto("/?frontier");
  await page.locator("#expand-state").click();
  await expect(page.locator("#summary")).toContainText("9 states");
  await find(page, 7);
  const before = await save(page);
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>("#expand-state")!.click();
    document.querySelector<HTMLButtonElement>("#recheck button")!.click();
  });
  expect(await save(page)).toEqual(before);
  await page.locator("#expand-state").click();
  await expect(page.locator("#summary")).toContainText("11 states");
  const after = await save(page);
  expect(after.model.expansions).toEqual([[4], [7]]);
  expect(after.space.edges.slice(0, 8)).toEqual(before.space.edges);
});

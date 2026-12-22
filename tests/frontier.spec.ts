import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function save(page: Page) {
  const download = page.waitForEvent("download");
  await page.locator("#save-model").click();
  return JSON.parse(await readFile(await (await download).path(), "utf8"));
}
async function restore(page: Page, session: unknown) {
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "large.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(session)),
  });
  await page.locator("#restore-model").click();
  await expect(page.locator("#flow")).toBeVisible();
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
  await page.locator("#source").fill(source.replaceAll("512", "4096"));
  await page.locator("#steps").fill("10");
  await page.locator("#explore").click();
  await expect(page.locator("#summary")).toContainText("128 states");
  for (const count of [257, 515, 1031, 2063, 4096]) {
    await page.locator("#extend-model").click();
    await expect(page.locator("#summary")).toContainText(count + " states");
  }
  await expect(page.locator("#frontier")).toBeHidden();
  await page.locator("#find").click();
  await page.locator("#finder input").fill("S4095");
  await page.keyboard.press("Enter");
  await expect(page.locator("#limit")).toContainText("4096 states");
  const session = await save(page);
  expect(session.space.nodes).toHaveLength(4096);
  expect(session.space.edges).toHaveLength(4095);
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

test("breadth search reaches the last state and replays every expansion", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  const source = await readFile("examples/frontier.qnt", "utf8");
  await page.locator("#source").fill(source.replaceAll("512", "4096"));
  await page.locator("#start-small").click();
  await page.locator("#target").click();
  await page.locator("#target-value").fill("4096");
  await page.locator("#target-budget").fill("4096");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText("S4095 · n = 4096");
  await expect(page.locator("#position")).toHaveText("Step 12 / 12");
  const session = await save(page);
  expect(session.model.expansions).toEqual(
    Array.from({ length: 2047 }, (_, i) => [i + 1]),
  );
  await restore(page, session);
  expect(await save(page)).toEqual(session);
});

test("a dense graph stops at the transition cap before the state cap", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Dense {
 var x: int
 action init = { nondet n = 1.to(128).oneOf() x' = n }
 action step = { nondet n = 1.to(128).oneOf() x' = n }
 }`);
  await page.locator("#start-small").click();
  await expect(page.locator("#summary")).toHaveText(
    "128 states · 256 transitions",
  );
  await page.locator("#extend-model").click();
  await expect(page.locator("#summary")).toHaveText(
    "128 states · 8192 transitions",
  );
  await expect(page.locator("#frontier")).toBeHidden();
  const legacy = await save(page);
  expect(legacy.space.edges).toHaveLength(8192);
  legacy.space.edges.length = 2048;
  for (const node of legacy.space.nodes.slice(16)) node.limit = "transitions";
  await restore(page, legacy);
  expect((await save(page)).space).toEqual(legacy.space);
  await page.locator("#extend-model").click();
  await expect(page.locator("#summary")).toContainText("8192 transitions");
});

test("restore a branch cut short at the old state cap and continue it", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  const source = await readFile("examples/frontier.qnt", "utf8");
  await page.locator("#source").fill(source.replaceAll("512", "4096"));
  await page.locator("#start-small").click();
  await page.locator("#target").click();
  await page.locator("#target-value").fill("1024");
  await page.locator("#target-budget").fill("512");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText("S1023 · n = 1024");
  const legacy = await save(page);
  expect(legacy.space.nodes.pop().state).toEqual({ n: { "#bigint": "1025" } });
  expect(legacy.space.edges.pop()).toMatchObject({ from: 511, to: 1024 });
  legacy.space.nodes[511].limit = "states";
  await restore(page, legacy);
  expect((await save(page)).space).toEqual(legacy.space);
  await find(page, 511);
  await page.locator("#expand-state").click();
  await expect(page.locator("#summary")).toContainText("1025 states");
  const continued = await save(page);
  expect(continued.space.edges).toHaveLength(1024);
  await restore(page, continued);
  expect(await save(page)).toEqual(continued);
});

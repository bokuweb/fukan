import { test, expect, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

async function save(page: Page) {
  const download = page.waitForEvent("download");
  await page.locator("#save-model").click();
  return JSON.parse(await readFile(await (await download).path(), "utf8"));
}
async function restore(page: Page, session: unknown) {
  await page.locator("#open").click();
  const file = test.info().outputPath("large.fukan.json");
  await writeFile(file, JSON.stringify(session));
  await page.locator("header input[type=file]").setInputFiles(file);
  await page.locator("#restore-model").click();
  await expect(page.locator("#flow")).toBeVisible({ timeout: 120000 });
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
  await expect(page.locator("#flow")).toBeVisible({ timeout: 120000 });
  assert.deepStrictEqual(await save(page), session);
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
  test.setTimeout(180000);
  await page.goto("/");
  await page.locator("#quint").click();
  const source = await readFile("examples/frontier.qnt", "utf8");
  await page.locator("#source").fill(source.replaceAll("512", "1048576"));
  await page.locator("#start-small").click();
  await page.locator("#target").click();
  await page.locator("#target-value").fill("1044000");
  await page.locator("#target-budget").fill("522000");
  await page.locator("#run-search").click();
  await expect(page.locator("#summary")).toContainText("1044001 states", {
    timeout: 120000,
  });
  await page.locator("#extend-model").click();
  await expect(page.locator("#summary")).toContainText("1048576 states", {
    timeout: 45000,
  });
  await expect(page.locator("#frontier")).toBeHidden();
  await page.locator("#find").click();
  await page.locator("#finder input").fill("S1048575");
  await page.keyboard.press("Enter");
  await expect(page.locator("#limit")).toContainText("1048576 states");
  const session = await save(page);
  expect(session.space.nodes).toHaveLength(1048576);
  expect(session.space.edges).toHaveLength(1048575);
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
  test.setTimeout(240000);
  await page.goto("/");
  await page.locator("#quint").click();
  const source = await readFile("examples/frontier.qnt", "utf8");
  await page.locator("#source").fill(source.replaceAll("512", "1048576"));
  await page.locator("#start-small").click();
  await page.locator("#target").click();
  await page.locator("#target-value").fill("1048576");
  await page.locator("#target-budget").fill("1048576");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toHaveText(
    "S1048575 · n = 1048576",
    {
      timeout: 120000,
    },
  );
  await expect(page.locator("#position")).toHaveText("Step 20 / 20");
  const session = await save(page);
  assert.deepStrictEqual(
    session.model.expansions,
    Array.from({ length: 524287 }, (_, i) => [i + 1]),
  );
  await restore(page, session);
  assert.deepStrictEqual(await save(page), session);
});

test("a dense graph replays historical transition caps before growing further", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Dense {
 var x: int
 action init = { nondet n = 1.to(128).oneOf() x' = n }
 action first = { nondet n = 1.to(128).oneOf() x' = n }
 action second = { nondet n = 1.to(128).oneOf() x' = n }
 action step = any { first, second }
 }`);
  await page.locator("#start-small").click();
  await expect(page.locator("#summary")).toHaveText(
    "128 states · 256 transitions",
  );
  await page.locator("#extend-model").click();
  await expect(page.locator("#summary")).toContainText("8448 transitions");
  for (const cap of [2048, 8192]) {
    const legacy = await save(page);
    legacy.space.edges.length = cap;
    for (const node of legacy.space.nodes.slice(cap / 256))
      node.limit = "transitions";
    if (cap === 8192) {
      legacy.model.legacyLimitBatch = 0;
      delete legacy.model.batchCaps;
    }
    await restore(page, legacy);
    assert.deepStrictEqual((await save(page)).space, legacy.space);
    await page.locator("#extend-model").click();
    await expect(page.locator("#summary")).toContainText(
      cap + 8192 + " transitions",
    );
  }
  for (const size of [24576, 32768]) {
    await page.locator("#extend-model").click();
    await expect(page.locator("#summary")).toContainText(size + " transitions");
  }
  await expect(page.locator("#frontier")).toBeHidden();
  const continued = await save(page);
  await restore(page, continued);
  assert.deepStrictEqual(await save(page), continued);
});

for (const cap of [1024, 4096, 16384, 65536, 131072, 262144, 524288])
  test(`restore a branch cut short at ${cap} states and continue it`, async ({
    page,
  }) => {
    const parent = cap / 2 - 1;
    test.setTimeout(240000);
    await page.goto("/");
    await page.locator("#quint").click();
    const source = await readFile("examples/frontier.qnt", "utf8");
    await page.locator("#source").fill(source.replaceAll("512", "1048576"));
    await page.locator("#start-small").click();
    await page.locator("#target").click();
    await page.locator("#target-value").fill(String(cap));
    await page.locator("#target-budget").fill(String(cap / 2));
    await page.locator("#run-search").click();
    await expect(page.locator("#result-state")).toHaveText(
      `S${cap - 1} · n = ${cap}`,
      { timeout: 120000 },
    );
    const legacy = await save(page);
    expect(legacy.space.nodes.pop().state).toEqual({
      n: { "#bigint": String(cap + 1) },
    });
    expect(legacy.space.edges.pop()).toMatchObject({ from: parent, to: cap });
    legacy.space.nodes[parent].limit = "states";
    if (cap >= 16384) {
      const earlier = cap >= 131072 ? cap / 2 : cap / 4;
      const previous = earlier / 2 - 1;
      const batch = legacy.model.expansions.findIndex(
        ([id]: number[]) => id === previous,
      );
      legacy.model.batchCaps = { [batch]: earlier };
      legacy.model.expansions.splice(batch + 1, 0, [previous]);
    }
    await restore(page, legacy);
    assert.deepStrictEqual((await save(page)).space, legacy.space);
    await find(page, parent);
    await page.locator("#expand-state").click();
    await expect(page.locator("#summary")).toContainText(cap + 1 + " states");
    const continued = await save(page);
    expect(continued.space.edges).toHaveLength(cap);
    await restore(page, continued);
    assert.deepStrictEqual(await save(page), continued);
  });

test("a dense graph stops on the transition cap with reachable states remaining", async ({
  page,
}) => {
  test.setTimeout(240000);
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Dense {
 var x: int
 action init = x' = 0
 action step = { nondet n = 1.to(128).oneOf() x' = x + n + 128 }
 }`);
  await page.locator("#start-small").click();
  await page.locator("#target").click();
  await page.locator("#target-value").fill("20000");
  await page.locator("#target-budget").fill("20000");
  await page.locator("#run-search").click();
  await expect(page.locator("#summary")).toHaveText(
    "16640 states · 2097152 transitions",
    { timeout: 120000 },
  );
  await expect(page.locator("#frontier")).toBeHidden();
  const session = await save(page);
  await restore(page, session);
  expect(await page.locator("#map [data-edge]").count()).toBeLessThan(512);
  assert.deepStrictEqual(await save(page), session);
});

import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function queueNames(page: Page) {
  return page.evaluate(async () => {
    const directory = await navigator.storage.getDirectory();
    const names = [];
    for await (const name of directory.keys())
      if (name.startsWith("fukan-search-")) names.push(name);
    return names;
  });
}

async function temporaryFiles(page: Page) {
  return page.evaluate(async () => {
    const directory = await navigator.storage.getDirectory();
    const files = [];
    for await (const [name, entry] of directory.entries()) {
      if (name.startsWith("fukan-") && entry.kind === "file")
        files.push((await entry.getFile()).size);
    }
    return files;
  });
}
test("a cancelled file-backed search leaves no queue or map changes and restart returns the exact first path", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?disk");
  const run = page.locator("#run-search");
  const disk = page.locator("#disk-search");
  await expect(page.locator("#use-disk")).toBeChecked();
  await run.click();
  await expect
    .poll(async () => (await temporaryFiles(page))[0], { timeout: 20000 })
    .toBeGreaterThan(1048576);
  await page.keyboard.press("Escape");
  await expect.poll(() => queueNames(page)).toEqual([]);
  await expect(page.locator("#summary")).toHaveText("7 states · 6 transitions");
  await page.locator("#target").click();
  await expect(page.locator("#use-disk")).not.toBeChecked();
  await page.locator("#use-disk").check();
  await page.locator("#target-value").fill("65535");
  await page.locator("#target-budget").fill("1100000");
  await run.click();
  await expect(disk.locator("h2")).toHaveText("Match at depth 15", {
    timeout: 30000,
  });
  await expect(disk.locator("pre")).toContainText("65535");
  await disk.locator("input").press("Home");
  await expect(disk.locator("output")).toHaveText("Step 0 / 15");
  await expect(disk.locator("pre")).toContainText('"1"');
  const event = page.waitForEvent("download");
  await page.locator("#disk-download").click();
  const trace = JSON.parse(await readFile(await (await event).path(), "utf8"));
  expect(trace.states).toEqual(
    Array.from({ length: 16 }, (_, i) => ({
      n: { "#bigint": String(2 ** (i + 1) - 1) },
    })),
  );
  await expect.poll(() => queueNames(page)).toEqual([]);
  await page.locator("#disk-dismiss").click();
  await expect(page.locator("#summary")).toHaveText("7 states · 6 transitions");
});

test("disk search separates cycles, a spent budget and a matched initial state", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Cycle {
    var n: int
    action init = n' = 1
    action step = any { n' = 1, n' = 3 - n }
  }`);
  await page.locator("#start-small").click();
  for (const [target, budget, title] of [
    ["4", "1", "Expansion budget reached"],
    ["4", "10", "No match in reachable states"],
    ["1", "1", "Match at depth 0"],
  ]) {
    await page.locator("#target").click();
    await page.locator("#use-disk").check();
    await page.locator("#target-value").fill(target);
    await page.locator("#target-budget").fill(budget);
    await page.locator("#run-search").click();
    await expect(page.locator("#disk-title")).toHaveText(title);
    await page.locator("#disk-dismiss").click();
    await expect.poll(() => queueNames(page)).toEqual([]);
  }
});

test("another tab leaves active files alone and reload reclaims the interrupted queue", async ({
  page,
  context,
}) => {
  await page.goto("/?disk");
  await page.locator("#run-search").click();
  await expect
    .poll(async () => (await temporaryFiles(page))[0], { timeout: 15000 })
    .toBeGreaterThan(1048576);
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.locator("#quint")).toBeVisible();
  await expect
    .poll(async () => (await temporaryFiles(other))[0])
    .toBeGreaterThan(1048576);
  await page.reload();
  await expect.poll(() => queueNames(page), { timeout: 10000 }).toEqual([]);
});

test("disk search matches an invariant and a nested field without changing the active path", async ({
  page,
}) => {
  await page.goto("/?check");
  await page.locator("#target").click();
  const before = await page.locator("#current-state").innerText();
  await page.locator("#target-field").selectOption("@violation");
  await page.locator("#target-add").click();
  await page.locator("#target-field-2").selectOption("observation.status");
  await page.locator("#target-value-2").fill("Refunded");
  await page.locator("#use-disk").check();
  await page.locator("#run-search").click();
  await expect(page.locator("#disk-title")).toContainText("Match at depth");
  await expect(page.locator("#disk-search pre")).toContainText("Refunded");
  await page.locator("#disk-dismiss").click();
  await expect(page.locator("#current-state")).toHaveText(before);
});

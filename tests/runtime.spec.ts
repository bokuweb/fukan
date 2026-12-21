import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function exported(page: Page) {
  const event = page.waitForEvent("download");
  await page.locator("#download").click();
  return JSON.parse(await readFile(await (await event).path(), "utf8"));
}
function file(name: string, text: string) {
  return { name, mimeType: "text/plain", buffer: Buffer.from(text) };
}

test("preview an unsafe branch, trace the check and take a different path", async ({
  page,
}) => {
  await page.goto("/?flow");
  const flow = page.locator("#flow");
  await expect(flow).toBeVisible();
  const before = await exported(page);
  await flow.getByText("express", { exact: true }).click();
  await expect(flow.locator(".flow-check")).toContainText("Pass → Fail");
  await expect(
    flow.locator(".changed").filter({ hasText: "onHand" }).locator("del"),
  ).toHaveText("2");
  expect(await exported(page)).toEqual(before);
  await flow.locator(".flow-check").click();
  await expect(page.locator("#actions")).toContainText("Preview · S1 → S5");
  await expect(
    page.locator("#body-tree").getByText("2 → 0", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("#spec-text [data-selected]")).toContainText(
    "stockSafe = available",
  );
  await page.keyboard.press("Escape");
  await flow
    .locator(".flow-choices")
    .getByText("ship", { exact: true })
    .click();
  await expect(flow.locator(".flow-check b")).toHaveText("Pass");
  await flow.getByRole("button", { name: "Take ship" }).click();
  expect(
    (await exported(page)).states.map((s: { command: string }) => s.command),
  ).toEqual(["start", "reserve", "ship"]);
  await page.locator("#prev").click();
  await expect(flow.locator(".flow-step")).toContainText("Undo ship");
  await flow
    .locator(".flow-choices")
    .getByText("express", { exact: true })
    .click();
  await flow.getByRole("button", { name: "Take express" }).click();
  await expect(flow.locator(".flow-check b")).toHaveText("Pass → Fail");
  expect(
    (await exported(page)).states.map((s: { command: string }) => s.command),
  ).toEqual(["start", "reserve", "express"]);
});

test("Run and Explore keep entry separate from edited library and check imported names", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  const editor = page.locator("#source");
  await page.locator("#model").setInputFiles([
    file(
      "library.qnt",
      `module Library {
  var count: int
  action init = count' = 0
  action step = any { count' = count + 1, count' = count + 2 }
  invariant small = count < 2
 }`,
    ),
    file(
      "entry.qnt",
      `module Entry {
 import Library as L from "./library"
 action init = L::init
 action step = L::step
 }`,
    ),
    file("unused.qnt", "module broken {"),
  ]);
  await page.locator("#entry-file").selectOption("entry.qnt");
  await expect(page.locator("#edit-file")).toHaveValue("library.qnt");
  await editor.fill(
    (await editor.inputValue()).replace("count' = 0", "count' = 1"),
  );
  await page.locator("#steps").fill("1");
  await page.locator("#run").click();
  await expect(page.locator("#file")).toHaveText("entry.qnt");
  const trace = await exported(page);
  expect(trace.states).toHaveLength(2);
  expect(trace.states[0].count).toEqual({ "#bigint": "1" });
  await page.locator("#flow-toggle").click();
  await page
    .locator(".flow-values button")
    .filter({ hasText: "count" })
    .click();
  await expect(page.locator("#spec-file")).toHaveValue("library.qnt");
  await page.keyboard.press("Escape");
  await page.locator("#quint").click();
  await page.locator("#invariant").fill("L::small");
  await page.locator("#explore").click();
  await expect(page.locator("#map [data-violation]")).toHaveCount(2);
  await page.locator("#source-toggle").click();
  await expect(page.locator("#run-source")).toContainText("library.qnt");
  await expect(page.locator("#run-source pre")).not.toContainText(
    "module Entry",
  );
  await page.locator("#flow-toggle").click();
  await page.locator(".flow-check").click();
  await expect(page.locator("#spec-text [data-selected]")).toContainText(
    "small = count < 2",
  );
});

test("preserve identically named state in two libraries and reject a missing import", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#model").setInputFiles([
    file(
      "main.qnt",
      `module Main {
 import A as Left from "./a"
 import B as Right from "./b"
 action init = all { Left::x' = 0, Right::x' = 5 }
 action step = all { Left::x' = Left::x + 1, Right::x' = Right::x - 1 }
 }`,
    ),
    file("a.qnt", "module A {var x: int}"),
    file("b.qnt", "module B {var x: int}"),
  ]);
  await page.locator("#steps").fill("1");
  await page.locator("#explore").click();
  await page.locator("#choices button[data-edge]").click();
  const snapshot = await exported(page);
  expect(snapshot.states[1]).toMatchObject({
    "A::x": { "#bigint": "1" },
    "B::x": { "#bigint": "4" },
  });
  await page.locator("#quint").click();
  const editor = page.locator("#source");
  await editor.fill((await editor.inputValue()).replace("./b", "./missing"));
  await page.locator("#run").click();
  await expect(page.locator("#quint-error")).toContainText(
    "main.qnt · Unresolved import B from ./missing",
  );
  await page.locator("#cancel").click();
  expect(await exported(page)).toEqual(snapshot);
});

test("mobile Flow links to the executed snapshot and clears stale evidence after edits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?flow");
  await expect(page.locator("#flow")).toBeVisible();
  await page.locator("#quint").click();
  await page.locator("#structure").click();
  await expect(page.locator("#spec-mode")).toHaveText("Explored · S1");
  await page.keyboard.press("Escape");
  await page.locator("#edit-file").selectOption("lib/inventory.qnt");
  const editor = page.locator("#source");
  await editor.fill(
    (await editor.inputValue()).replace(
      "onHand - reserved",
      "onHand + reserved",
    ),
  );
  await page.locator("#structure").click();
  await expect(page.locator("#spec-mode")).toHaveText("3 files");
  await page.keyboard.press("Escape");
  await page.locator("#cancel").click();
  await page
    .locator(".flow-values button")
    .filter({ hasText: "reserved" })
    .click();
  await expect(page.locator("#spec-text")).toContainText("onHand - reserved");
  await page.keyboard.press("Escape");
  expect(
    await page.locator("#flow").evaluate((e) => e.scrollWidth <= e.clientWidth),
  ).toBe(true);
});

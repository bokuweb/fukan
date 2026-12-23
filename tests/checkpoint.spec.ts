import { test, expect, type Page, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
async function save(page: Page) {
  const event = page.waitForEvent("download");
  await page.locator("#save-model").click();
  return JSON.parse(await readFile(await (await event).path(), "utf8"));
}
async function pause(button: Locator) {
  await button.evaluate((el) => {
    el.click();
    document.querySelector<HTMLButtonElement>("#recheck .primary")!.click();
  });
}
async function reopen(page: Page, data: unknown) {
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "paused.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(page.locator("#restore-model")).toBeVisible();
}
test("two pauses and a cold resume reach the uninterrupted target with identical expansion order", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  async function start() {
    await page.goto("/?target");
    await page.locator("#target-value").fill("400");
    await page.locator("#target-budget").fill("256");
    return page.locator("#run-search");
  }
  await (await start()).click();
  await expect(page.locator("#result-state")).toContainText("n = 400");
  const baseline = await save(page);
  await pause(await start());
  const bar = page.locator("#checkpoint");
  await expect(bar).toContainText("16 expanded · 240 remaining");
  await pause(page.locator("#resume-checkpoint"));
  await expect(bar).toContainText("32 expanded · 224 remaining");
  const paused = await save(page);
  expect(paused.model.expansions).toEqual(
    baseline.model.expansions.slice(0, 32),
  );
  await reopen(page, paused);
  await expect(bar).toBeVisible();
  await page.locator("#resume-checkpoint").click();
  await expect(page.locator("#result-state")).toContainText("n = 400");
  await expect(bar).toBeHidden();
  const result = await save(page);
  expect(result.model).toEqual(baseline.model);
  expect(result.space).toEqual(baseline.space);
  expect(result.route).toEqual(baseline.route);
});
test("auto validation saves the next rule and resumes with exactly the original evidence", async ({
  page,
}) => {
  const button = page.getByRole("button", {
    name: "Auto validate",
    exact: true,
  });
  await page.goto("/?auto");
  await button.click();
  await expect(page.locator(".auto-validation")).toBeVisible();
  await page.keyboard.press("Escape");
  const baseline = await save(page);
  await page.reload();
  await pause(button);
  await expect(page.locator("#checkpoint")).toContainText("Validation paused");
  const paused = await save(page);
  expect(paused.validations).toHaveLength(1);
  await reopen(page, paused);
  await page.locator("#resume-checkpoint").click();
  await expect(page.locator(".auto-validation")).toContainText(
    "R3 · 14 checks · 0 counterexamples",
  );
  await expect(page.locator(".auto-validation li")).toHaveCount(3);
  await expect(page.locator(".auto-validation")).toContainText(
    "91 states expanded",
  );
  await page.keyboard.press("Escape");
  const result = await save(page);
  expect(result.model).toEqual(baseline.model);
  expect(result.validations).toEqual(baseline.validations);
  expect(result.space).toEqual(baseline.space);
});

test("a scheduled pause survives snapshot restore and Finish here keeps the partial map", async ({
  page,
}) => {
  await page.goto("/?target");
  await page.locator("#pause-first").check();
  await page.locator("#run-search").click();
  await expect(page.locator("#checkpoint")).toContainText("16 expanded");
  await page.locator("#autosave").click();
  await page.getByLabel("Save locally").selectOption("source");
  await page.getByLabel("Session name", { exact: true }).fill("Before match");
  await page.getByRole("button", { name: "Save snapshot" }).click();
  await page.keyboard.press("Escape");
  await page.locator("#end-checkpoint").click();
  const partial = await save(page);
  expect(partial.model.checkpoint).toBeUndefined();
  expect(partial.model.expansions).toHaveLength(16);
  await page.reload();
  await expect(page.locator("#target-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#autosave").click();
  await page
    .locator("#saved-sessions")
    .getByRole("button", { name: "Restore" })
    .click();
  await page.locator("#resume-checkpoint").click();
  await expect(page.locator("#result-state")).toHaveText("S41 · n = 42");
  await expect(page.locator("#search-result")).toContainText("18 expanded");
  await page.locator("#edit-search").click();
  await expect(page.locator("#target-value")).toHaveValue("42");
});

test("live layers grow on mobile and cancelling preserves the original graph", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?atlas");
  const original = "7 states · 6 transitions";
  await expect(page.locator("#summary")).toHaveText(original);
  await page.locator("#run-search").click();
  const plot = page.locator("#live-search");
  await expect(plot).toBeVisible();
  const graph = plot.locator("svg");
  await expect(graph).toHaveAccessibleName(/Live graph of/);
  const edges = graph.locator(".edges");
  const initialEdges = await edges.getAttribute("d");
  expect(initialEdges).toContain("C");
  const first = await plot.locator("strong").innerText();
  await expect(plot.locator("strong")).not.toHaveText(first);
  await expect(
    plot.getByRole("img", { name: /States by depth/ }),
  ).toHaveAccessibleName(/States by depth/);
  await expect(edges).not.toHaveAttribute("d", initialEdges!);
  await expect(graph.locator(".route")).toHaveAttribute("d", /C/);
  const frame = await plot.evaluate((el) => ({
    states: el.querySelector("strong")!.innerText,
    layers: Array.from(el.querySelectorAll("i"), (bar) => bar.title),
  }));
  const count = (text: string) => Number(text.replace(/\D/g, ""));
  expect(
    frame.layers.reduce((sum, layer) => sum + count(layer.split("·")[1]), 0),
  ).toBe(count(frame.states));
  const cancel = page.locator("#recheck").getByText("Cancel");
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await cancel.click();
  await expect(plot).toBeHidden();
  await expect(page.locator("#summary")).toHaveText(original);
  await page.locator("#target").click();
  await page.locator("#pause-first").check();
  await page.locator("#run-search").click();
  await expect(page.locator("#checkpoint")).toContainText("16 expanded");
  await expect(page.locator("#summary")).toContainText("39 states");
});

test("live search separates incoming and returning edges on a cycle", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Cycle {
    var n: int
    action init = n' = 1
    action left = n' = 2 * n
    action right = n' = 2 * n + 1
    action reset = n' = 1
    action step = any { left, right, reset }
  }`);
  await page.locator("#start-small").click();
  await page.locator("#target").click();
  await page.locator("#target-value").fill("1000000");
  await page.locator("#target-budget").fill("500000");
  await page.locator("#run-search").click();
  await expect(page.locator(".live-graph .edges")).toHaveAttribute("d", /C/);
  await expect(page.locator(".live-graph .returns")).toHaveAttribute("d", /Q/);
  await page.keyboard.press("Escape");
  await expect(page.locator("#summary")).toHaveText("3 states · 3 transitions");
});

test.describe("live graph controls", () => {
  test.use({
    hasTouch: true,
    viewport: { width: 375, height: 812 },
    colorScheme: "dark",
  });
  test("inspect, zoom and pan while the search grows, then cancel and start fresh", async ({
    page,
  }) => {
    await page.goto("/?million");
    await page.locator("#run-search").click();
    const figure = page.locator("#live-search");
    const graph = figure.locator("svg");
    await expect(graph).toBeVisible();
    const box = (await graph.boundingBox())!;
    await graph.tap({ position: { x: 12, y: box.height / 2 } });
    const detail = figure.locator(".live-controls span");
    await expect(detail).toHaveText("Depth 0 · 1 state · 0 violations");
    const previous = await figure.locator("strong").innerText();
    await graph.press("ArrowRight");
    await expect(detail).toContainText("Depth 1 · 1 state");
    await expect(figure.locator("strong")).not.toHaveText(previous);
    const reset = figure.getByRole("button", { name: "Reset live graph" });
    await figure.getByRole("button", { name: "Zoom into live graph" }).tap();
    await expect(reset).toHaveText("200%");
    const prior = await graph.getAttribute("viewBox");
    await page.mouse.move(box.x + 100, box.y + 80);
    await page.mouse.down();
    await page.mouse.move(box.x + 40, box.y + 90, { steps: 4 });
    await page.mouse.up();
    await expect(graph).not.toHaveAttribute("viewBox", prior!);
    await reset.tap();
    await expect(detail).toHaveText("Select a dot to inspect");
    await graph.press("+");
    await expect(reset).toHaveText("200%");
    await page.locator("#recheck").getByText("Cancel").tap();
    await expect(page.locator("#summary")).toHaveText(
      "7 states · 6 transitions",
    );
    await page.locator("#target").click();
    await page.locator("#target-value").fill("1000000");
    await page.locator("#target-budget").fill("500000");
    await page.locator("#run-search").click();
    await expect(reset).toHaveText("100%");
    await page.keyboard.press("Escape");
  });
});

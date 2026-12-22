import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("a distant state is rendered on demand and remains selectable across pan and zoom", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.locator("#quint").click();
  const source = await readFile("examples/frontier.qnt", "utf8");
  await page.locator("#source").fill(source.replaceAll("512", "16384"));
  await page.locator("#steps").fill("10");
  await page.locator("#explore").click();
  await expect(page.locator("#summary")).toContainText("128 states");
  for (const count of [257, 515, 1031, 2063, 4127, 8255, 16447]) {
    await page.locator("#extend-model").click();
    await expect(page.locator("#summary")).toContainText(count + " states");
  }
  const cards = page.locator("#map [data-node]");
  const distant = page.locator('#map [data-node="16446"]');
  await expect(distant).toHaveCount(0);
  for (const id of [1, 2])
    await expect(
      page.locator('#map [data-node="' + id + '"]'),
    ).toBeInViewport();
  expect(await cards.count()).toBeLessThan(200);
  expect(await page.locator("#map [data-edge]").count()).toBeLessThan(200);
  await page.locator("#find").click();
  await page.locator("#finder input").fill("S16446");
  await page.keyboard.press("Enter");
  await expect(distant).toBeInViewport();
  await expect(distant).toHaveAttribute("aria-current", "step");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.getByRole("button", { name: "Pan map overview" }).click();
  await expect(distant).not.toBeInViewport();
  await page.locator("#undo").click();
  await expect(page.locator('#map [data-node="0"]')).toBeInViewport();
  await page.locator("#redo").click();
  await expect(distant).toBeInViewport();
  await page.getByRole("button", { name: "Fit to view" }).click();
  await expect(distant).toBeInViewport();
  expect(await cards.count()).toBeLessThan(200);
  expect(errors).toEqual([]);
});

test("a result reached from the compact map opens at a readable scale", async ({
  page,
}) => {
  await page.goto("/?target");
  await page.locator("#target-value").fill("120");
  await page.locator("#target-budget").fill("64");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toContainText("S119");
  await page.getByRole("button", { name: "Fit to view" }).click();
  await page.locator("#edit-search").click();
  await page.locator("#target-value").fill("220");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toContainText("S219");
  await expect(page.locator(".zoom-percent")).toHaveText("100%");
  await expect(page.locator('#map [data-node="219"]')).toBeInViewport();
});

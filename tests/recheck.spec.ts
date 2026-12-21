import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
async function saved(page: Page, button: string) {
  const event = page.waitForEvent("download");
  await page.locator(button).click();
  return JSON.parse(await readFile(await (await event).path(), "utf8"));
}
async function open(page: Page, value: unknown) {
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "replay.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(value)),
  });
  await expect(page.locator("#restore-model")).toBeVisible();
}

test("rebuild references only on request using the executed files", async ({
  page,
}) => {
  await page.goto("/?nested");
  await expect(page.locator("#flow")).toBeVisible();
  await page.locator("#quint").click();
  await page.locator("#source").fill("module New {}");
  await page.locator("#cancel").click();
  expect((await saved(page, "#save-session")).model).toBeUndefined();
  const session = await saved(page, "#save-model");
  expect(session.model.files).toHaveLength(3);
  await page.goto("/");
  await open(page, session);
  await expect(page.locator("#flow-toggle")).toBeHidden();
  await page.locator("#restore-model").click();
  await expect(page.locator("#flow")).toBeVisible();
  await expect(page.locator("#position")).toHaveText("Step 1 / 1");
  await page.locator(".flow-check").click();
  await expect(page.locator(".read-paths")).toContainText("withinLimit");
  await page.keyboard.press("Escape");
  expect(await saved(page, "#save-session")).toEqual({
    ...session,
    model: undefined,
  });
});
test("a changed model cannot attach evidence to a saved history", async ({
  page,
}) => {
  await page.goto("/?guards");
  const session = await saved(page, "#save-model");
  session.model.files[0].source = session.model.files[0].source.replace(
    "stock' = 1",
    "stock' = 9",
  );
  await open(page, session);
  await page.locator("#restore-model").click();
  await expect(page.locator("#recheck")).toContainText("does not match");
  await page.locator("#recheck button").click();
  await expect(page.locator("#source-toggle")).toBeHidden();
  expect((await saved(page, "#save-session")).space).toEqual(session.space);
});
test("expand depth without losing the chosen prefix, progress or pin", async ({
  page,
}) => {
  await page.goto("/?guards");
  await expect(page.locator("#flow")).toBeVisible();
  await page.locator("#quint").click();
  await page.locator("#steps").fill("1");
  await page.locator("#explore").click();
  await expect(page.locator("#extend-model")).toBeVisible();
  await page.getByRole("button", { name: "restock · S0 → S1" }).click();
  await page.locator("#pin").click();
  const first = await saved(page, "#save-session");
  await page.locator("#flow-toggle").click();
  await page.locator("#extend-model").click();
  await expect(page.locator(".flow-choices")).toContainText("approve");
  const extended = await saved(page, "#save-model");
  expect(extended.model.maxSteps).toBe(2);
  expect(extended.space.nodes.length).toBeGreaterThan(first.space.nodes.length);
  expect(extended.route).toEqual(first.route);
  expect(extended.pinned).toEqual(first.pinned);
  expect(extended.taken).toEqual(first.taken);
  expect(extended.cursor).toEqual(first.cursor);
  await page.locator("#extend-model").click();
  await expect(
    page.locator(".blocked-branches details").filter({ hasText: "ship" }),
  ).toContainText("Preview approve");
});

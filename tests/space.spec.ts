import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

async function explore(page: Page, source: string, depth: number) {
  await page.goto("/");
  await page.locator("#quint").click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("textarea").fill(source);
  await dialog.locator("#steps").fill(String(depth));
  await dialog.locator("#explore").click();
  await expect(dialog).toBeHidden({ timeout: 15000 });
  return page.locator("#choices button[data-edge]");
}

test("backtracking replaces the saved path and leaves the other branches available", async ({
  page,
}) => {
  const choices = await explore(
    page,
    `module counter {
      var x: int
      action init = x' = 100
      action step = any { x' = x + 10, x' = x + 20 }
    }`,
    2,
  );
  await expect(page.locator("#map button[data-node]")).toHaveCount(5);
  await expect(choices).toHaveCount(2);
  await choices.filter({ hasText: "110" }).click();
  await expect(page.locator("#detail")).toContainText("110");
  await page.locator("#prev").click();
  await expect(choices).toHaveCount(2);
  await choices.filter({ hasText: "120" }).click();
  await choices.filter({ hasText: "140" }).click();
  await expect(page.locator("#limit")).toContainText("Depth limit");
  await expect(choices).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save ITF" }).click();
  const file = await download;
  const saved = JSON.parse(await readFile(await file.path(), "utf8"));
  expect(saved.states).toMatchObject([
    { x: { "#bigint": "100" } },
    { x: { "#bigint": "120" } },
    { x: { "#bigint": "140" } },
  ]);
});

test("a cycle reuses the initial state and keeps its outgoing edge", async ({
  page,
}) => {
  const choices = await explore(
    page,
    `module toggle {
      var x: int
      action init = x' = 0
      action step = x' = 77 - x
    }`,
    2,
  );
  await expect(page.locator("#map button[data-node]")).toHaveCount(2);
  await choices.click();
  await expect(page.locator("#detail")).toContainText("77");
  await choices.click();
  await expect(page.locator("#detail mark")).toHaveText("0");
  await expect(choices).toContainText("77");
});

test("oneOf exposes both values until the guard disables the action", async ({
  page,
}) => {
  const choices = await explore(
    page,
    `module guarded {
      var x: int
      action init = x' = 0
      action step = {
        nondet n = Set(41, 42).oneOf()
        all { x == 0, x' = n }
      }
    }`,
    2,
  );
  await expect(choices).toHaveCount(2);
  await expect(choices.filter({ hasText: "41" })).toBeVisible();
  await choices.filter({ hasText: "42" }).click();
  await expect(page.locator("#detail")).toContainText("42");
  await expect(page.locator("#limit")).toContainText("Terminal");
  await expect(choices).toHaveCount(0);
});

test("partial enumeration never labels a truncated branch terminal", async ({
  page,
}) => {
  const choices = await explore(
    page,
    `module limited {
 var x: int
 action init = x' = 0
 action step = {
   nondet n = 1.to(129).oneOf()
   x' = if(n == 129) 1 else 0
 }
 }`,
    2,
  );
  await expect(page.locator("#coverage")).toHaveText("Partial");
  await expect(page.locator("#limit")).toContainText("Choice limit");
  await expect(choices).toHaveCount(1);
  await expect(page.locator("#map button[data-node]")).toHaveCount(1);
});

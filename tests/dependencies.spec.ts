import { test, expect, type Page } from "@playwright/test";

async function open(page: Page, source: string) {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(source);
  await page.locator("#structure").click();
  await expect(page.locator("#spec")).toBeVisible();
}

test("separate helper arguments from guards and write-only targets", async ({
  page,
}) => {
  await open(
    page,
    `module Store {
 var a: int
 var b: int
 var ready: bool
 var result: int
 action setResult(n: int): bool = all { ready, result' = n }
 action step = any { setResult(a), setResult(b) }
 action reset = result' = 0
 }`,
  );
  await page.getByRole("button", { name: "Variables" }).click();
  const map = page.locator("#body-tree");
  await expect(
    map.getByText("ready", { exact: true }).locator(".."),
  ).toContainText("Read only");
  await expect(map.getByText("result", { exact: true })).toHaveCount(0);
  const writes = map.getByRole("button", { name: /result′/ });
  await expect(writes).toHaveCount(2);
  await expect(writes.first()).toHaveAccessibleDescription("Linked to a");
  await expect(writes.last()).toHaveAccessibleDescription("Linked to b");
  await writes.last().click();
  await expect(page.locator("#spec-text [data-selected]")).toHaveText(
    "result' = n",
  );
  await page.locator("#actions").getByText("reset").click();
  await expect(writes).toHaveAccessibleDescription("No connections");
  await expect(map.getByText("None")).toBeVisible();
  await page.locator("#spec-views").getByText("Actions").click();
  await expect(page.locator("#actions [aria-pressed=true]")).toHaveText(
    "reset",
  );
  await page.locator("#actions").getByText("setResult").click();
  await page.locator("#spec-views").getByText("Variables").click();
  await expect(page.locator("#actions [aria-pressed=true]")).toHaveText(
    "setResult",
  );
});

test("inspect named values, shadowing and invariant references across modules", async ({
  page,
}) => {
  await open(
    page,
    `module Limits { var maxSize: int }
 module Buffer {
 import Limits as L
 var filled: int
 val valid = filled <= L::maxSize
 invariant bounded = valid
 invariant unrelated = Set(1).exists(filled => filled > 0)
 }`,
  );
  await page.getByRole("button", { name: "Invariants" }).click();
  const map = page.locator("#body-tree");
  await expect(
    map.getByRole("button", { name: /valid Named value/ }),
  ).toBeVisible();
  await expect(
    map.getByRole("button", { name: /unrelated/ }),
  ).toHaveAccessibleDescription("No connections");
  const bounded = map.getByRole("button", { name: /bounded/ });
  await expect(bounded).toHaveAccessibleDescription(
    "Linked to filled, Limits::maxSize",
  );
  await page
    .locator("#spec-text")
    .getByText(/bounded = valid/)
    .click();
  await expect(bounded).toBeFocused();
  await page.getByRole("button", { name: "Modules" }).click();
  await map.getByRole("button", { name: /Limits import as L/ }).click();
  await expect(page.locator("#spec-text [data-selected]")).toHaveText(
    "import Limits as L",
  );
  await page.getByRole("button", { name: "Invariants" }).click();
  await page.locator("#spec-module").selectOption("Limits");
  await expect(map.getByText("maxSize")).toBeVisible();
  await expect(bounded).toHaveCount(0);
});

test("show missing and external imports without guessing bindings", async ({
  page,
}) => {
  await open(
    page,
    `module Local {} module Consumer {
 import Local.* from "./remote"
 import Missing.*
 }`,
  );
  await expect(
    page
      .locator("#body-tree")
      .getByText(/Unresolved/, { exact: false })
      .first(),
  ).toContainText("./remote");
  await expect(
    page
      .locator("#body-tree")
      .getByRole("button", { name: /Missing Unresolved/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Variables" })).toBeDisabled();
});

test("navigate dependencies in dark mode on a narrow screen without changing the trace", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?dependencies");
  const target = page
    .locator("#body-tree")
    .getByRole("button", { name: /revenue′/ });
  await target.click();
  await expect(target).toHaveAccessibleDescription(
    "Linked to revenue, stock, orders",
  );
  await expect(page.locator("#spec-text [data-selected]")).toContainText(
    "Rate::price(batch)",
  );
  await expect(page.locator(".dep-sheet path.active")).toHaveCount(3);
  expect(
    await page
      .locator("#body-tree")
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await page.locator("#cancel").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 5");
});

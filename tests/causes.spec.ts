import { test, expect, type Page } from "@playwright/test";

async function explore(page: Page, source: string) {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(source);
  await page.locator("#invariant").fill("safe");
  await page.locator("#explore").click();
  await expect(page.locator("#check-result")).toBeVisible();
}

test("a charge reads the selected rate and can trace its decision and authorization separately", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?causes");
  const dialog = page.locator("#counterexample");
  const values = dialog.locator(".history-line code");
  const charge = dialog.locator(".history > li").first();
  await expect(values).toHaveText(["invoice.total = 24", "rates.premium = 24"]);
  await expect(charge.locator(".history-decision")).toContainText("Then");
  await expect(charge.getByRole("button", { name: /standard/ })).toHaveCount(0);
  await charge
    .locator(".history-decision")
    .getByRole("button", { name: /rush/ })
    .click();
  await expect(values).toHaveText(["invoice.total = 24", "rush = true"]);
  const guard = charge.locator(".history-guard");
  await expect(guard).toContainText("credit");
  await expect(guard).toContainText("manual");
  await guard.getByRole("button", { name: /approved/ }).click();
  await expect(values).toHaveText([
    "invoice.total = 24",
    "approved = true",
    "credit = 1",
  ]);
  await expect(charge.locator("button[aria-pressed=true]")).toHaveCount(1);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await dialog.getByRole("button", { name: /Back to violation/ }).click();
  await expect(dialog.locator(".failure-path")).toContainText("Step 2");
  await page.keyboard.press("Escape");
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
});

test("the same action chooses a different nested field on each branch", async ({
  page,
}) => {
  await explore(
    page,
    `module Routing {
    var fast: bool
    var ready: bool
    var prices: { a: int, b: int }
    var bill: { item: { total: int, tax: int }, stamp: int }
    val safe = bill.item.total == 0
    action init = all {
      fast' = false, ready' = false, prices' = { a: 7, b: 9 },
      bill' = { item: { total: 0, tax: 2 }, stamp: 0 },
    }
    action choose(flag: bool): bool = all {
      not(ready), ready' = true, fast' = flag, prices' = prices, bill' = bill,
    }
    action express = choose(true)
    action economy = choose(false)
    action post = all {
      ready, bill.item.total == 0,
      bill' = bill.with("item", bill.item.with("total", if (fast) prices.a else prices.b)),
      fast' = not(fast), ready' = ready, prices' = { a: 0, b: 0 },
    }
    action step = any { express, economy, post }
  }`,
  );
  for (const [route, arm, key, amount] of [
    ["express", "Then", "a", 7],
    ["economy", "Else", "b", 9],
  ] as const) {
    for (const name of [route, "post"])
      await page.locator("#choices button").filter({ hasText: name }).click();
    await page.locator("#explain").click();
    await page.locator("#trace-inputs").click();
    await expect(page.locator(".history-line code")).toHaveText([
      "bill.item.total = " + amount,
      "prices." + key + " = " + amount,
    ]);
    await expect(page.locator(".history-decision")).toContainText(arm);
    await page.keyboard.press("Escape");
    await page.locator("#prev").click();
    await page.locator("#prev").click();
  }
});

test("an unsupported condition cannot invent an input even when the outputs coincide", async ({
  page,
}) => {
  await explore(
    page,
    `module Uncertain {
    var x: int
    var y: int
    var total: int
    val safe = total == 0
    action init = all { x' = 4, y' = 4, total' = 0 }
    action step = all { total' = if (x.in(Set(4))) x else y, x' = x, y' = y }
  }`,
  );
  await page.locator("#check-result").click();
  await page.locator("#explain").click();
  await page.locator("#trace-inputs").click();
  await expect(page.locator(".history-line code")).toHaveText(["total = 4"]);
  await expect(page.locator(".history-decision")).toHaveCount(0);
  await expect(page.locator(".history")).toContainText(
    "No unambiguous assignment",
  );
});

test("a conditional action keeps its chosen guard and a literal record tracks only the selected field", async ({
  page,
}) => {
  await explore(
    page,
    `module Split {
    var order: { count: int, cost: int }
    var open: bool
    var units: int
    var price: int
    val safe = order.cost == 0
    action init = all { open' = false, units' = 2, price' = 8, order' = { count: 0, cost: 0 } }
    action submit(n: int): bool = all {
      n > 0,
      order' = { count: units, cost: n },
      open' = true, units' = units, price' = 0,
    }
    action step = if (open) submit(units) else submit(price)
  }`,
  );
  await page.locator("#check-result").click();
  await page.locator("#explain").click();
  await page.locator("#trace-inputs").click();
  await expect(page.locator(".history-line code")).toHaveText([
    "order.cost = 8",
    "price = 8",
  ]);
  await expect(page.locator(".history-decision")).toContainText("Else");
  await expect(page.locator(".history-guard")).toContainText("n > 0");
  await expect(page.locator(".history-guard button")).toContainText("price");
  await expect(page.locator(".history .history-inputs button")).toHaveCount(1);
});

test("a known branch stays traceable when its selected calculation is unsupported", async ({
  page,
}) => {
  await explore(
    page,
    `module Partial {
    var flag: bool
    var xs: List[int]
    var x: int
    val safe = x == 0
    action init = all { flag' = true, xs' = [1, 2], x' = 0 }
    action step = all {
      if (flag) x' = xs.length() else x' = 0,
      xs' = xs, flag' = false,
    }
  }`,
  );
  await page.locator("#check-result").click();
  await page.locator("#explain").click();
  await page.locator("#trace-inputs").click();
  await expect(page.locator(".history")).toContainText("Value inputs unknown");
  await expect(page.locator(".history-decision")).toContainText("Then");
  await page.locator(".history-decision button").click();
  await expect(page.locator(".history-line code")).toHaveText([
    "x = 2",
    "flag = true",
  ]);
});

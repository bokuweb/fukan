import { test, expect } from "@playwright/test";

test("five signed release checks fit on mobile and cached previews keep their own matches", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?infer");
  const card = page.locator(".avoid-condition");
  await expect(card).toContainText("9 passes and 0 of 23 failures");
  await expect(card.locator("code")).toHaveCount(5);
  await expect(card.getByRole("group", { name: "Any of" })).toHaveCount(2);
  const checks = card.locator('[data-matches="true"]');
  await expect(checks).toHaveCount(3);
  const initial = await checks.allTextContents();
  const choices = page.locator(".avoid-ranks button");
  await card.getByRole("button", { name: "Search wider" }).click();
  await expect(card).toContainText("Wider search complete");
  await choices.nth(1).click();
  await expect(checks).toHaveCount(3);
  expect(await checks.allTextContents()).not.toEqual(initial);
  await choices.first().click();
  await expect(card).toContainText("Wider search complete");
  expect(await checks.allTextContents()).toEqual(initial);
  expect(
    await page
      .locator("#counterexample")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});

test("a pending request can be cancelled, retried and replaced when the user switches branches", async ({
  page,
}) => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => (release = resolve));
  let pending = true;
  await page.route(/condition\.worker[^/]*\.(js|ts)(\?|$)/, async (route) => {
    if (pending) await hold;
    await route.continue();
  });
  try {
    await page.goto("/?rank");
    const card = page.locator(".avoid-condition");
    await card.getByRole("button", { name: "Cancel" }).click();
    await expect(card).toContainText("Search cancelled");
    await card.getByRole("button", { name: "Retry" }).click();
    await expect(card).toContainText("Comparing");
    await page
      .locator(".avoid-ranks")
      .getByRole("button", { name: /visitor/ })
      .click();
    await expect(page.locator(".future-chain")).toContainText("escortLeaves");
    pending = false;
    release();
    await expect(card.locator('[data-matches="true"]')).toHaveText([
      "badge = true",
      "escort = true",
    ]);
    await card.getByRole("button", { name: "Inspect inputs" }).click();
    await expect(page.locator("#position")).toHaveText("Step 1 / 2");
  } finally {
    release();
  }
});

test("widening recovers the three checks hidden by 56 misleading inputs", async ({
  page,
}) => {
  const rows = [0, -1, ...Array.from({ length: 60 }, (_, i) => i + 1)].map(
    (i) => ({
      ...Object.fromEntries(
        Array.from({ length: 56 }, (_, n) => ["n" + n, i < 3 || i === 3 + n]),
      ),
      x: i % 3 !== 0,
      y: i % 3 !== 1,
      z: i % 3 !== 2,
    }),
  );
  const n = rows.length;
  const session = {
    format: "fukan/1",
    name: "Payment",
    route: { root: 0, edges: [0, n] },
    cursor: 2,
    visited: [0, 1, n + 1],
    taken: [0, n],
    view: "space",
    space: {
      vars: Object.keys(rows[0]),
      initialLimited: false,
      roots: [0],
      nodes: [
        { state: {}, depth: 0 },
        ...rows.map((state) => ({ state, depth: 1 })),
        { state: {}, depth: 2 },
        { state: {}, depth: 2 },
      ],
      edges: [
        ...rows.map((_, i) => ({ from: 0, to: i + 1, label: "choose" })),
        ...rows.map((_, i) => ({
          from: i + 1,
          to: i === 1 ? n + 2 : n + 1,
          label: "pay",
        })),
      ],
      check: { name: "safe", violations: [n + 1] },
    },
  };
  await page.goto("/");
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles({
    name: "payment.fukan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(session)),
  });
  await page.locator("#explain").click();
  await page.locator("#find-avoidance").click();
  const card = page.locator(".avoid-condition");
  await expect(card).toContainText("No distinguishing condition");
  await card.getByRole("button", { name: "Search wider" }).click();
  await expect(card).toContainText("1 pass and 0 of 61 failures");
  await expect(
    card.getByRole("button", { name: "Inspect inputs" }),
  ).toBeFocused();
  await expect(card.locator("code")).toHaveCount(3);
});

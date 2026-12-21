import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.beforeEach(async ({ page }) => {
  await page.goto("/?instances");
  await expect(page.locator("#flow")).toBeVisible();
});

test("follow a preview to either binding of the same declaration", async ({
  page,
}) => {
  await page
    .locator(".flow-choices")
    .getByText("east", { exact: true })
    .click();
  await expect(page.locator(".flow-check")).toContainText("Pass → Fail");
  await page.locator(".flow-check").click();
  const cards = page.locator("#body-tree button");
  await expect(cards.filter({ hasText: "East::count" })).toContainText(
    /cap = 1\s*1 → 2/,
  );
  const west = cards.filter({ hasText: "West::count" });
  await expect(west).toContainText(/cap = 2\s*0/);
  await west.click();
  await page.locator("#spec-instance").selectOption({ label: "East::count" });
  await page.locator("#spec-jump").click();
  await expect(page.locator(".impact-definition")).toContainText(
    "Queues::East::count",
  );
  await page.locator(".instance-link").click();
  await expect(page.locator("#spec-text [data-selected]")).toContainText(
    "Counter(cap = 1) as East",
  );
  await page
    .getByLabel("State variable", { exact: true })
    .selectOption({ label: "Queues::West::count" });
  await page.locator(".instance-link").click();
  await expect(page.locator("#spec-text [data-selected]")).toContainText(
    "Counter(cap = 2) as West",
  );
});

for (const [name, cap, violations] of [
  ["East", 1, 1],
  ["West", 2, 0],
] as const) {
  test("explore with only " + name + "::safe", async ({ page }) => {
    await page.locator("#quint").click();
    await page.locator("#invariant").fill(name + "::safe");
    await page.locator("#explore").click();
    await expect(page.locator("#explore")).toBeHidden();
    await expect(page.locator("#map [data-violation]")).toHaveCount(violations);
    await page.locator("#flow-toggle").click();
    const input = page
      .locator(".flow-values button")
      .filter({ hasText: "Input" });
    await expect(input).toHaveCount(1);
    await expect(input).toContainText(name + "::count");
    await page.locator(".flow-check").click();
    await expect(page.locator("#spec-module")).toHaveValue("Queues::" + name);
    await expect(page.locator("#instance-banner")).toContainText(
      "cap = " + cap,
    );
    await expect(page.locator("#spec-text [data-selected]")).toContainText(
      "safe = count <= cap",
    );
    await page.locator("#spec-views").getByText("References").click();
    await expect(page.locator(".impact-definition")).toContainText(
      "Queues::" + name + "::count",
    );
  });
}

async function history(page: Page) {
  const event = page.waitForEvent("download");
  await page.locator("#download").click();
  return JSON.parse(await readFile(await (await event).path(), "utf8")).states;
}
test("only commit the chosen branch and export distinct instance values", async ({
  page,
}) => {
  const before = await history(page);
  const choices = page.locator(".flow-choices");
  await choices.getByText("east", { exact: true }).click();
  expect(await history(page)).toEqual(before);
  await choices.getByText("west", { exact: true }).click();
  await expect(page.locator(".flow-check b")).toHaveText("Pass");
  await page.getByRole("button", { name: "Take west" }).click();
  expect(await history(page)).toEqual(
    [
      ["start", "0", "0"],
      ["east", "1", "0"],
      ["west", "1", "1"],
    ].map(([command, east, west], index) => ({
      "#meta": { index },
      command,
      "Queues::East::count": { "#bigint": east },
      "Queues::West::count": { "#bigint": west },
    })),
  );
});

test("Run links a simulated variable to its own binding on a narrow screen", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator("#quint").click();
  await page.locator("#run").click();
  await expect(page.locator("#run")).toBeHidden();
  await page.locator("#flow-toggle").click();
  await page
    .locator(".flow-values button")
    .filter({ hasText: "West::count" })
    .click();
  await expect(page.locator(".impact-definition")).toContainText(
    "Queues::West::count",
  );
  await expect(page.locator(".instance-link")).toContainText("cap = 2");
});

test("trace assignments and keep the chosen module instance when changing views", async ({
  page,
}) => {
  await page.locator(".flow-check").click();
  const nav = page.locator("#spec-views");
  await nav.getByText("Variables").click();
  await page.locator("#actions").getByText("east", { exact: true }).click();
  for (const queue of ["East", "West"]) {
    await expect(
      page.locator("#body-tree button").filter({ hasText: queue + "::count′" }),
    ).toHaveAccessibleDescription("Linked to " + queue + "::count");
  }
  await nav.getByText("Modules").click();
  await page
    .locator("#body-tree button")
    .filter({ hasText: "instance as West" })
    .click();
  await page.locator("#spec-jump").click();
  await nav.getByText("Invariants").click();
  await expect(page.locator("#spec-module")).toHaveValue("Queues::West");
  await expect(page.locator("#instance-banner")).toContainText("cap = 2");
});

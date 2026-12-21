import { test, expect, type Page } from "@playwright/test";

const file = (name: string, text: string) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});
async function open(page: Page, ...files: ReturnType<typeof file>[]) {
  await page.goto("/");
  await page.locator("#open").click();
  await page.locator("header input[type=file]").setInputFiles(files);
  await expect(page.locator("#spec")).toBeVisible();
}

test("follow aliases to their exact file, switch direction, edit and reopen", async ({
  page,
}) => {
  await open(
    page,
    file(
      "checks.qnt",
      `// 🍎
module Checks {
 import Stock as S from "./stock"
 invariant ok = S::count >= 0
}`,
    ),
    file("stock.qnt", "module Stock {\n var count: int\n}"),
  );
  const tree = page.locator("#body-tree");
  const source = page.locator("#spec-text");
  await tree.getByRole("button", { name: /Stock import as S/ }).click();
  await expect(source.locator("[data-selected]")).toHaveText(
    'import Stock as S from "./stock"',
  );
  await expect(page.locator("#spec-location")).toHaveText("Line 3");
  await page.locator("#spec-jump").click();
  await expect(page.locator("#spec-file")).toHaveValue("stock.qnt");
  await expect(source).toHaveText("module Stock {\n var count: int\n}");
  await page.getByRole("button", { name: "Used by" }).click();
  await expect(
    tree.getByRole("button", { name: /Stock stock.qnt/ }),
  ).toHaveAccessibleDescription("Linked to Checks");
  await page.keyboard.press("Escape");
  await page
    .locator("#source")
    .fill(
      `module Checks { import Stock.* from "./stock" invariant positive = count > 0 }`,
    );
  await page.locator("#edit-file").selectOption("stock.qnt");
  await page.locator("#structure").click();
  await page.locator("#spec-views").getByText("Invariants").click();
  await expect(tree.getByText("positive")).toBeVisible();
  await tree.getByText("Stock::count").click();
  await expect(source.locator("[data-selected]")).toHaveText("var count: int");
  await expect(page.locator("#spec-location")).toHaveText("Line 2");
});

test("folder selection links a transitive check to the original read and writes", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#folder").setInputFiles("examples/project");
  await expect(page.locator("#edit-file option")).toHaveCount(4);
  await page.locator("#structure").click();
  await page.locator("#spec-views").getByText("Invariants").click();
  await page.locator("#spec-module").selectOption("Audit");
  const tree = page.locator("#body-tree");
  await tree.getByText("Stock::reserved").click();
  await page.locator("#spec-jump").click();
  await expect(
    tree.getByRole("button", { name: /dispatch Write/ }),
  ).toBeVisible();
  await page.getByLabel("Filter references").fill("validOrder");
  await expect(tree.getByText("dispatch")).toHaveCount(0);
  await tree.getByText("validOrder").click();
  const selected = page.locator("#spec-text [data-selected]");
  await expect(selected).toContainText("validOrder = Order::withinBudget");
  await tree
    .locator(".impact-chain")
    .getByText(/withinBudget/)
    .click();
  await expect(page.locator("#spec-file")).toHaveValue("orders.qnt");
  await expect(selected).toContainText("withinBudget = cost");
  await tree.getByText("Indirect").click();
  await expect(selected).toHaveText("Items::reserved");
  await page.keyboard.press("Escape");
  await page.locator("#cancel").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 5");
});

test("wrong paths and import cycles leave unrelated modules available", async ({
  page,
}) => {
  await open(
    page,
    file("a.qnt", 'module A { import B.* from "./b" }'),
    file("b.qnt", 'module B { import A.* from "./a" }'),
    file("other.qnt", 'module Other { import Stock.* from "./missing" }'),
    file(
      "stock.qnt",
      "module Stock { var units: int invariant valid = units >= 0 }",
    ),
  );
  await page.locator("#spec-issues summary").click();
  await expect(page.locator("#spec-issues")).toContainText("A → B → A");
  await expect(page.locator("#spec-issues")).toContainText(
    "Unresolved import Stock from ./missing",
  );
  await page.locator("#spec-views").getByText("Invariants").click();
  await expect(page.locator("#body-tree").getByText("valid")).toBeVisible();
  await expect(page.locator("#spec-file")).toHaveValue("stock.qnt");
});

test("navigate dark mobile references without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?project");
  await page.locator("#spec-views").getByText("References").click();
  await page
    .getByLabel("State variable")
    .selectOption({ label: "Stock::reserved" });
  await page.locator("#body-tree").getByText("validOrder").click();
  for (const id of ["spec", "spec-views", "body-tree", "spec-text"])
    expect(
      await page
        .locator("#" + id)
        .evaluate((e) => e.scrollWidth <= e.clientWidth),
      id,
    ).toBe(true);
});

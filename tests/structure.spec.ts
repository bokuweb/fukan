import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("opening a Quint module shows the six alternatives with distinct pay sites", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#open").click();
  await page
    .locator("header input[type=file]")
    .setInputFiles("examples/checkout.qnt");
  const spec = page.locator("#spec");
  await expect(spec).toBeVisible();
  await expect(page.locator("#spec-mode")).toHaveText("Static view");
  const source = page.locator("#spec-text");
  expect(await source.textContent()).toBe(
    await readFile("examples/checkout.qnt", "utf8"),
  );
  const options = spec.locator("[data-kind=all]");
  await expect(options).toHaveCount(6);
  const pay = options.filter({ hasText: 'move("pay"' });
  await expect(pay.first()).toContainText('== "Cart"');
  await expect(pay.last()).toContainText('== "Declined"');
  const calls = pay
    .locator("[data-kind=call] button")
    .filter({ hasText: "pay" });
  await calls.first().click();
  await expect(page.locator("#spec-location")).toHaveText("Line 13");
  await calls.last().click();
  await expect(page.locator("#spec-location")).toHaveText("Line 17");
  await expect(source.locator("[data-selected]")).toHaveText(
    'move("pay", "Paid", true, false)',
  );
  await source
    .getByText('observation.status == "Cart"', { exact: true })
    .first()
    .click();
  await expect(options.first().locator("[data-selected]")).toContainText(
    '== "Cart"',
  );
  await spec.getByRole("button", { name: "Open action move" }).first().click();
  await expect(spec.locator("[data-kind=update]")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await page.locator("#cancel").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 5");
});

test("static structure accepts a module without init or step and displays parse errors", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill("module broken { action choose = }");
  await page.locator("#structure").click();
  await expect(page.locator("#quint-error")).toBeVisible();
  await page.locator("#source").fill(`module standalone {
    var x: int
    action choose = {
      nondet n = Set(1, 2).oneOf()
      if (x == 0) x' = n else x' = 0
    }
  }`);
  await page.locator("#structure").click();
  await expect(page.locator("#actions")).toContainText("choose");
  await expect(page.locator("#body-tree")).toContainText("nondet n");
  await expect(page.locator("#body-tree b")).toHaveText([
    "Condition",
    "Then",
    "Else",
  ]);
});

test("runtime evidence only appears for the matching specification", async ({
  page,
}) => {
  await page.goto("/?workspace");
  await page.locator("#quint").click();
  await page.locator("#structure").click();
  await expect(page.locator("#spec-mode")).toHaveText("Explored · S1");
  await expect(page.locator("#body-tree [data-guard=passed]")).toHaveCount(2);
  await expect(page.locator("#body-tree").getByText("On path")).toHaveCount(2);
  await page.locator("#spec-close").click();
  const editor = page.locator("#source");
  await editor.fill("\n" + (await editor.inputValue()));
  await page.locator("#structure").click();
  await expect(page.locator("#spec-mode")).toHaveText("Static view");
  await expect(page.locator("#body-tree [data-guard]")).toHaveCount(0);
});

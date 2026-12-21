import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";

async function itf(page: Page) {
  const saved = page.waitForEvent("download");
  await page.locator("#download").click();
  return readFile(await (await saved).path(), "utf8");
}

test("source follows the actual pay edge on preview, replay and reverse", async ({
  page,
}) => {
  await page.goto("/?source");
  const source = page.locator("#run-source");
  const refund = source.locator("[data-status]").filter({ hasText: "refund" });
  const active = source.locator("pre [aria-pressed=true]");
  const direct = page.getByRole("button", { name: "pay · S0 → S1" });
  await direct.hover();
  await expect(active).toContainText('status == "Cart"');
  await expect(refund).toHaveAttribute("data-status", "failed");
  await expect(refund).toContainText("Blocked");
  await expect(refund).toContainText('Actual "Cart" · Expected "Paid"');
  await page.mouse.move(0, 0);
  const before = await itf(page);
  await source
    .getByRole("button", { name: "Locate branch at line 17" })
    .click();
  await expect(source.getByRole("status")).toContainText("S2 → S1");
  await expect(page.locator("#progress")).toContainText("0/6");
  expect(await itf(page)).toEqual(before);
  await page.getByRole("button", { name: "decline · S0 → S2" }).click();
  const retry = page.getByRole("button", { name: "pay · S2 → S1" });
  await retry.hover();
  await expect(active).toContainText('status == "Declined"');
  await retry.click();
  await expect(refund).toHaveAttribute("data-status", "passed");
  await expect(refund).toContainText("Enabled");
  await page.locator("#prev").click();
  await expect(active).toContainText('status == "Declined"');
  await page.locator("#play").click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  await expect(active).toContainText('status == "Declined"');
  await page.locator("#quint").click();
  await page.locator("textarea").fill("module replacement {}");
  await page.locator("#cancel").click();
  await expect(source.locator("pre")).toContainText("module checkout");
  await page.locator("#demo").click();
  await expect(page.locator("#source-toggle")).toBeHidden();
});

test("an unsupported condition is unknown and a cutoff is unevaluated", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("textarea").fill(`module bounded {
    var x: int
    action init = x' = 0
    action step = all { x.in(Set(0,1)), x' = x + 1 }
  }`);
  await page.locator("#steps").fill("1");
  await page.locator("#explore").click();
  await page.locator("#source-toggle").click();
  const guard = page.locator("#run-source [data-status]");
  await expect(guard).toHaveAttribute("data-status", "unknown");
  await page.locator("#map [data-edge]").click();
  await expect(guard).toHaveAttribute("data-status", "unevaluated");
  await expect(page.locator("#run-source")).not.toContainText("Failed");
});

test("a merged edge retains both matching source ranges after Unicode text", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  const model = `module merged {
    var x: int
    var command: str
    action init = all { x' = 0, command' = "⭐🚲" }
    action step = any {
      all { x == 0, x' = 1, command' = "move" },
      all { x != 1, x' = 1, command' = "move" },
    }
  }`;
  await page.locator("textarea").fill(model);
  await page.locator("#explore").click();
  await page.locator("#source-toggle").click();
  await expect(page.locator("#run-source pre")).toHaveText(model);
  await page.locator("#map [data-edge]").hover();
  await expect(page.locator("#run-source pre [aria-pressed=true]")).toHaveText([
    "all { x == 0, x' = 1, command' = \"move\" }",
    "all { x != 1, x' = 1, command' = \"move\" }",
  ]);
});

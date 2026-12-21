import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

test("simulate the order model and locate the shipping divergence", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Run", exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 15000 });
  await expect(page.locator("#graph b")).toHaveText([
    "Created",
    "Declined",
    "Paid",
    "Packed",
    "In transit",
    "Delivered",
  ]);
  await expect(page.locator("#step")).toHaveText("Step 0");
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save ITF" }).click();
  const file = await event;
  expect(file.suggestedFilename()).toBe("order.itf.json");
  const saved = await readFile(await file.path());
  const result = JSON.parse(saved.toString());
  expect(result["#meta"]).toMatchObject({ format: "ITF", status: "ok" });
  const reference = JSON.parse(
    await readFile("examples/order.itf.json", "utf8"),
  );
  expect(result.states).toEqual(reference.states);
  await page.locator("#open").click();
  await page
    .locator("header input[type=file]")
    .setInputFiles({
      name: "saved.itf.json",
      mimeType: "application/json",
      buffer: saved,
    });
  await expect(page.locator("#file")).toHaveText("saved.itf.json");
  await page.locator("#attach").click();
  await page
    .locator("header input[type=file]")
    .setInputFiles("examples/order.tenkei.json");
  await expect(page.locator(".bad.selected")).toContainText("In transit");
  await expect(page.locator("#failure")).toContainText("Actual false");
});

test("a failed run keeps the inspection and a corrected file replaces it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 770 });
  await page.goto("/");
  await page.locator("#attach").click();
  await page
    .locator("header input[type=file]")
    .setInputFiles("examples/order.tenkei.json");
  await expect(page.locator(".bad.selected")).toContainText("In transit");
  await page.locator("#quint").click();
  const dialog = page.getByRole("dialog");
  const run = dialog.getByRole("button", { name: "Run", exact: true });
  await dialog.locator("textarea").fill("module unfinished {");
  await run.click();
  await expect(dialog.getByRole("alert")).toHaveText(/QNT[0-9]+/, {
    timeout: 15000,
  });
  await expect(page.locator(".bad.selected")).toContainText("In transit");
  await dialog.locator("input[type=file]").setInputFiles({
    name: "counter.qnt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "module counter { var x: int action init = x' = 40 action step = x' = x + 2 }",
    ),
  });
  await expect(dialog.locator("textarea")).toHaveValue(/module counter/);
  await dialog.getByRole("spinbutton").fill("1");
  await run.click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#file")).toContainText("counter.qnt");
  await expect(page.locator("#failure")).toBeEmpty();
  await expect(page.locator("#graph button")).toHaveCount(2);
  await expect(page.locator("#detail")).toContainText("40");
  await page.locator("#next").click();
  await expect(page.locator("#detail mark")).toHaveText("42");
});

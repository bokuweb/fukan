import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("preview and comparison leave the retry intact until a branch is taken", async ({
  page,
}) => {
  await page.goto("/?workspace");
  const watch = page.locator("#watch");
  const options = page.locator("#choices button");
  await options.filter({ hasText: "ship" }).hover();
  await expect(watch).toContainText("No change");
  await options.filter({ hasText: "refund" }).hover();
  await expect(watch).toContainText("→ false");
  await expect(watch.locator("output")).toHaveText("true");
  await page.locator("#outcomes").click();
  const fork = page.getByRole("dialog", { name: "Branch outcomes" });
  await expect(
    fork.getByRole("row", { name: /observation.paid/ }).locator("td"),
  ).toHaveText(["true", "true", "false"]);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  await expect(page.locator("#progress")).toContainText("2/6");
  await page.keyboard.press("c");
  await fork.getByRole("button", { name: "Take refund" }).click();
  await expect(watch.locator("output")).toHaveText("false");
  await expect(page.locator("#progress")).toContainText("3/6");
  await expect(page.locator("#outcomes")).toBeHidden();
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.locator("#current-state")).toHaveText("Paid");
  await page.keyboard.press("c");
  await expect(fork.getByRole("columnheader").last()).toContainText("Tried");
  await fork.getByRole("button", { name: "Take ship" }).click();
  const download = page.waitForEvent("download");
  await page.locator("#download").click();
  const data = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(
    data.states.map((state: { command: string }) => state.command),
  ).toEqual(["start", "decline", "pay", "ship"]);
});

test("mobile outcomes show the two actions together and flag the unsafe choice", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?check");
  await page.locator("#choices button").filter({ hasText: "Paid" }).click();
  await page.locator("#outcomes").click();
  const fork = page.getByRole("dialog", { name: "Branch outcomes" });
  for (const action of ["ship", "refund"])
    await expect(
      fork.getByRole("button", { name: "Take " + action }),
    ).toBeInViewport({ ratio: 1 });
  await expect(fork.getByRole("columnheader").last()).toContainText(
    "Violates noRefund",
  );
});

test("branch navigation skips linear steps without replacing the path", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("textarea").fill(`module forks {
    var x: int
    action init = x' = 0
    action step = any {
      all {x == 0, x' = 1},
      all {x == 0, x' = 4},
      all {x == 1, x' = 2},
      all {x == 2, x' = 3},
      all {x == 2, x' = 5}
    }
  }`);
  await page.locator("#explore").click();
  for (const x of [1, 2, 3])
    await page
      .locator("#choices button")
      .filter({ hasText: "x = " + x })
      .click();
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.locator("#position")).toHaveText("Step 2 / 3");
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.locator("#position")).toHaveText("Step 0 / 3");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator("#position")).toHaveText("Step 2 / 3");
});

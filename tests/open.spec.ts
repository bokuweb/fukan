import { spawn, spawnSync } from "node:child_process";
import { get } from "node:http";
import { test as base, expect } from "@playwright/test";

const fixture = (name: string) => `tests/fixtures/${name}`;
const test = base.extend<{ start: (...args: string[]) => Promise<string> }>({
  start: async ({}, use) => {
    const children: ReturnType<typeof spawn>[] = [];
    await use(async (...args) => {
      const child = spawn(process.execPath, [
        "bin/fukan.mjs",
        "open",
        "--no-browser",
        ...args,
      ]);
      children.push(child);
      let output = "";
      for await (const chunk of child.stdout!) {
        output += chunk;
        const url = output.match(/http:\S+/)?.[0];
        if (url && output.includes("\n")) return url;
      }
      throw Error("fukan stopped before it printed an address");
    });
    for (const child of children) child.kill();
  },
});

test("open a report at the step that diverged", async ({ page, start }) => {
  await page.goto(
    await start(
      "--trace",
      fixture("stock.itf.json"),
      "--report",
      fixture("stock.tenkei.json"),
    ),
  );
  await expect(page.locator("#step")).toHaveText("Step 2");
  await expect(page.locator("#failure")).toContainText("Actual true");
  await expect(page.locator("#file")).toHaveText("stock.itf.json");
});
test("open a report whose command is a tagged tuple", async ({
  page,
  start,
}) => {
  await page.goto(
    await start(
      "--trace",
      fixture("todo.itf.json"),
      "--report",
      fixture("todo.tenkei.json"),
    ),
  );
  await expect(page.locator("#step")).toHaveText("Step 0");
  await expect(page.locator("#failure")).toContainText('Actual "WRONG"');
});
test("start on the failed history and switch between histories", async ({
  page,
  start,
}) => {
  await page.goto(
    await start(
      "--trace",
      fixture("stock-first.itf.json"),
      "--trace",
      fixture("stock.itf.json"),
      "--report",
      fixture("stock-two.tenkei.json"),
    ),
  );
  const picker = page.getByRole("combobox", { name: /Histories/ });
  await expect(picker).toHaveValue("1");
  await expect(page.locator("#step")).toHaveText("Step 2");
  await expect(page.locator("#history-summary")).toHaveText("1 of 2 diverged");
  await picker.selectOption("0");
  await expect(page.locator("#count")).toHaveText("2 states");
  await expect(page.locator("#failure")).toBeEmpty();
  await picker.selectOption("1");
  await expect(page.locator("#failure")).toContainText("Actual true");
  await page.locator("#open").click();
  await page
    .locator("header input[type=file]")
    .setInputFiles("examples/order.itf.json");
  await expect(picker).toBeHidden();
});
test("show missing coverage when every history matched", async ({
  page,
  start,
}) => {
  await page.goto(
    await start(
      "--trace",
      fixture("stock-first.itf.json"),
      "--report",
      fixture("stock-gap.tenkei.json"),
    ),
  );
  await expect(page.locator("#history-summary")).toHaveText("0 of 1 diverged");
  const gaps = page.locator("#gaps");
  await expect(gaps).toContainText("1 of 2 transitions confirmed");
  await expect(gaps.getByText("Only in a reference trace")).toBeVisible();
});
test("follow a missing transition into its reference trace", async ({
  page,
  start,
}) => {
  await page.goto(
    await start(
      "--trace",
      fixture("stock-first.itf.json"),
      "--reference",
      fixture("stock.itf.json"),
      "--report",
      fixture("stock-gap.tenkei.json"),
    ),
  );
  await expect(page.locator("#history-summary")).toHaveText("0 of 1 diverged");
  await expect(page.locator("#count")).toHaveText("2 states");
  await page
    .locator("#gaps")
    .getByRole("button", { name: /Reference 1 · Step 2/ })
    .click();
  await expect(page.locator("#step")).toHaveText("Step 2");
  await expect(page.locator("#file")).toHaveText("stock.itf.json");
  await expect(page.locator("#history option:checked")).toHaveText(
    "Reference 1. stock.itf.json · not run",
  );
  await expect(page.locator("#failure")).toBeEmpty();
});
test("jump to an unconfirmed transition and mark steps after a divergence", async ({
  page,
  start,
}) => {
  await page.goto(
    await start(
      "--trace",
      fixture("todo.itf.json"),
      "--report",
      fixture("todo.tenkei.json"),
    ),
  );
  await expect(
    page.getByRole("button", { name: /STEP 01 · not compared/ }),
  ).toBeVisible();
  await expect(page.locator(".bad")).not.toContainText("not compared");
  await page.locator("#gaps summary").click();
  await page
    .locator("#gaps")
    .getByRole("button", { name: /Step 2/ })
    .click();
  await expect(page.locator("#step")).toHaveText("Step 2");
  await expect(page.locator("#failure")).toContainText('Actual "WRONG"');
});
test("explain a report from another run", async ({ page, start }) => {
  await page.goto(
    await start(
      "--trace",
      fixture("stock.itf.json"),
      "--report",
      fixture("stock-two.tenkei.json"),
    ),
  );
  await expect(page.locator("#error")).toContainText("covers 2 histories");
});
test("serve only the requested files to this host", async ({ start }) => {
  const url = new URL(await start("--trace", fixture("stock.itf.json")));
  const status = (path: string, host = url.host) =>
    new Promise((resolve, reject) =>
      get(
        { host: url.hostname, port: url.port, path, headers: { host } },
        (response) => resolve(response.resume().statusCode),
      ).on("error", reject),
    );
  expect(await status("/input.json")).toBe(200);
  expect(await status("/input.json", "example.com")).toBe(403);
  expect(await status("/../package.json")).toBe(404);
  expect(await status("/..%2fpackage.json")).toBe(404);
});
test("reject missing arguments and unreadable files", () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ["bin/fukan.mjs", ...args], {
      encoding: "utf8",
    });
  expect(run("open")).toMatchObject({ status: 2 });
  expect(run("open", "--trace", "missing.json")).toMatchObject({ status: 2 });
  expect(run("open", "--trace", "README.md").stderr).toContain(
    "README.md is not valid JSON",
  );
});

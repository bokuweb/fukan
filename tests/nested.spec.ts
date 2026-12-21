import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function exported(page: Page) {
  const event = page.waitForEvent("download");
  await page.locator("#download").click();
  return JSON.parse(await readFile(await (await event).path(), "utf8")).states;
}

test("preview both nested branches, follow read paths and commit only the safe one", async ({
  page,
}) => {
  await page.goto("/?nested");
  const choices = page.locator(".flow-choices button");
  await expect(choices).toHaveCount(2);
  await expect(page.locator("#map [data-node]")).toHaveCount(7);
  await expect(page.locator("#map [data-violation]")).toHaveCount(1);
  const before = await exported(page);
  const east = choices.filter({ hasText: "East::count" });
  await expect(east).toContainText("Fail");
  await east.click();
  await expect(page.locator("#map .field-change")).toContainText("East::count");
  await page.locator(".flow-check").click();
  const diagram = page.locator(".dep-sheet");
  await expect(
    diagram.locator("button").filter({ hasText: "East::Counter::count" }),
  ).toContainText("1 → 2");
  await expect(
    diagram.locator("button").filter({ hasText: "West::Counter::count" }),
  ).toContainText("limit = 2 → cap = limit");
  const paths = page.locator(".read-paths");
  await paths.getByRole("button", { name: "Open East::Counter::safe" }).click();
  await expect(page.locator("#spec-file")).toHaveValue("counter.qnt");
  await expect(page.locator("#spec-text [data-selected]")).toContainText(
    "safe = count <= cap",
  );
  await paths.getByRole("button", { name: "Open West::withinLimit" }).click();
  await expect(page.locator("#spec-file")).toHaveValue("lane.qnt");
  await expect(page.locator("#spec-text [data-selected]")).toContainText(
    "withinLimit = safe",
  );
  await diagram.getByText("West::Counter::count", { exact: true }).click();
  await page.locator("#spec-jump").click();
  await expect(page.locator(".impact-definition")).toContainText(
    "Queues::West::Counter::count",
  );
  for (const [label, source] of [
    ["Binding", "Lane(limit = 2) as West"],
    ["Anonymous", "Counter(cap = limit).*"],
  ]) {
    await page.locator(".instance-link").filter({ hasText: label }).click();
    await expect(page.locator("#spec-text [data-selected]")).toContainText(
      source,
    );
  }
  await page.keyboard.press("Escape");
  expect(await exported(page)).toEqual(before);
  const west = choices.filter({ hasText: "West::count" });
  await expect(west).toContainText("Pass");
  await west.click();
  await expect(page.locator("#map .field-change")).toContainText("West::count");
  await page.getByRole("button", { name: "Take west" }).click();
  expect(await exported(page)).toEqual(
    [
      ["start", "0", "0"],
      ["east", "1", "0"],
      ["west", "1", "1"],
    ].map(([command, east, west], index) => ({
      "#meta": { index },
      command,
      "Queues::East::Counter::count": { "#bigint": east },
      "Queues::West::Counter::count": { "#bigint": west },
    })),
  );
});

test("an anonymous import can supply init, step and the check", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  const source =
    (await readFile("examples/instances/counter.qnt", "utf8")).replace(
      "action add",
      "action step",
    ) + "\nmodule Main { import Counter(cap=1).* }";
  await page.locator("#model").setInputFiles({
    name: "main.qnt",
    mimeType: "text/plain",
    buffer: Buffer.from(source),
  });
  await page.locator("#invariant").fill("safe");
  await page.locator("#explore").click();
  await expect(page.locator("#map [data-violation]")).toHaveCount(2);
  await page.locator("#flow-toggle").click();
  await page.locator(".flow-check").click();
  await expect(page.locator("#spec-module")).toHaveValue("Main::Counter");
  await expect(page.locator("#instance-banner")).toContainText("cap = 1");
});

test("named inner instances keep their parent in Explore and Run", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  const files = await Promise.all(
    ["counter", "lane", "main"].map(async (name) => {
      const source = await readFile("examples/nested/" + name + ".qnt", "utf8");
      const text =
        name !== "lane"
          ? source.replaceAll("command", "count")
          : source
              .replace(").* from", ") as Cell from")
              .replace(/= (init|add|hold|count|safe)\b/g, "= Cell::$1");
      return {
        name: name + ".qnt",
        mimeType: "text/plain",
        buffer: Buffer.from(text),
      };
    }),
  );
  await page.locator("#model").setInputFiles(files);
  await page.locator("#invariant").fill("East::withinLimit");
  await page.locator("#explore").click();
  await expect(page.locator("#map [data-violation]")).toHaveCount(1);
  await page.locator("#flow-toggle").click();
  await expect(
    page.locator(".flow-values button").filter({ hasText: "Input" }),
  ).toHaveCount(1);
  await expect(
    page.locator(".flow-values button").filter({ hasText: "Input" }),
  ).toContainText("East::Cell::count");
  await expect(page.locator(".flow-values")).toContainText("Queues::count");
  await page.locator("#quint").click();
  await page.locator("#run").click();
  await expect(page.locator("#run")).toBeHidden();
  await page.locator("#flow-toggle").click();
  await page
    .locator(".flow-values button")
    .filter({ hasText: "West::Cell::count" })
    .click();
  await expect(page.locator(".impact-definition")).toContainText(
    "Queues::West::Cell::count",
  );
  await expect(page.locator(".instance-link")).toHaveCount(2);
});

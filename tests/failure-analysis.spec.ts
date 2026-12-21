import { test, expect } from "@playwright/test";

test("shared writes distinguish different amounts, and an unrelated third failure removes the overlap", async ({
  page,
}) => {
  await page.goto("/?failures");
  const panel = page.locator(".case-panel");
  const shared = panel.locator(".case-shared");
  await expect(shared.locator("summary code")).toHaveText([
    "total <= 20",
    "total' = if (rush) subtotal + fee else subtotal",
    "Then · rush",
    "(subtotal > 0 AND attempts == 0)",
  ]);
  await expect(
    shared.locator("tr").filter({ hasText: "subtotal" }).locator("td"),
  ).toHaveText(["16", "19"]);
  await expect(
    shared.locator("tr").filter({ hasText: "fee" }).locator("td"),
  ).toHaveText(["6", "6"]);
  await expect(panel.locator(":scope > table td")).toHaveText(["22", "25"]);
  await panel.getByRole("button", { name: "+ Add path" }).click();
  await expect(shared).toContainText("No confirmed explanation in common");
  await panel.locator(".case-other summary").click();
  await expect(panel.locator(".case-other")).toContainText("attempts <= 1");
  await panel.getByRole("button", { name: "Remove C" }).click();
  await panel.getByRole("button", { name: "Graph B" }).click();
  await expect(
    page
      .locator(".vg-node")
      .filter({ hasText: "total" })
      .filter({ hasText: "25" }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Back to comparison" }).click();
  await expect(panel.locator(".case-other")).not.toHaveAttribute("open");
  await panel.getByRole("button", { name: "Open path B" }).click();
  await expect(page.locator("#position")).toHaveText("Step 2 / 2");
  await page.locator("#explain").click();
  await expect(page.locator(".failure-path .failed")).toContainText("S5");
  await page.getByRole("button", { name: "Dependency graph" }).click();
  await expect(page.locator(".vg-detail")).toContainText("Checked total");
  await expect(page.locator(".vg-detail")).not.toContainText("attempts");
  await expect(
    page
      .locator(".vg-node")
      .filter({ hasText: "total" })
      .filter({ hasText: "25" }),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.locator("#undo").click();
  await page.locator("#explain").click();
  await expect(page.locator(".failure-path .failed")).toContainText("S4");
});

test("switching compared failures and previewing a graph preserves the original route on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?failures");
  const panel = page.locator(".case-panel");
  await panel.getByLabel("Path B", { exact: true }).selectOption("2");
  await expect(panel.locator(".case-shared")).toContainText(
    "No confirmed explanation",
  );
  await panel.getByRole("button", { name: "Graph B" }).click();
  await expect(page.locator(".vg-detail")).toContainText("attempts");
  await page.getByRole("button", { name: "Back to comparison" }).click();
  await expect(panel.getByLabel("Path B", { exact: true })).toHaveValue("2");
  expect(
    await page
      .locator("#counterexample")
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await page.locator("#explain").click();
  await expect(page.locator(".failure-path .failed")).toContainText("S4");
});

test("graph replay flows through value, decision and guard edges, and a jump keeps the route", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?graph");
  await expect(page.locator(".value-graph")).toBeVisible();
  for (const kind of ["decision", "guard", "value"])
    expect(
      await page
        .locator(".vg-edge[data-kind=" + kind + "]")
        .evaluateAll((edges) =>
          edges.some(
            (edge) =>
              (edge as SVGPathElement).getTotalLength() > 0 &&
              getComputedStyle(edge).stroke !== "none",
          ),
        ),
    ).toBe(true);
  const graph = page.locator(".value-graph");
  const charge = graph
    .locator(".vg-node")
    .filter({ hasText: "invoice.total" })
    .filter({ hasText: "24" });
  await charge.click();
  await expect(graph.locator(".vg-detail")).toContainText("Then branch");
  await expect(graph.locator(".vg-detail")).toContainText("credit > 0");
  await graph.getByRole("button", { name: "Replay" }).click();
  expect(
    await graph.evaluate((node) =>
      node
        .getAnimations({ subtree: true })
        .some(
          (a) => a instanceof CSSAnimation && a.animationName === "vg-flow",
        ),
    ),
  ).toBe(true);
  await expect(graph.locator(".vg-failure")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await graph
    .locator(".vg-node")
    .filter({ hasText: "approved" })
    .filter({ hasText: "true" })
    .click();
  await graph.locator(".vg-jump").click();
  await expect(page.locator("#position")).toHaveText("Step 1 / 2");
});

test("reduced motion keeps the graph static and narrow layouts offer fit", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/?graph");
  const graph = page.locator(".value-graph");
  await graph.getByRole("button", { name: "Fit graph" }).click();
  await expect(graph.locator(".vg-replay")).toBeHidden();
  await expect(graph.locator(".vg-fit")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    await graph
      .locator(".vg-viewport")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  expect(
    await graph.evaluate(
      (n) =>
        n
          .getAnimations({ subtree: true })
          .filter((a) => a instanceof CSSAnimation).length,
    ),
  ).toBe(0);
});

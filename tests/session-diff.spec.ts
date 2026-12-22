import { test, expect } from "@playwright/test";

test("compare saved steps without restoring or rewriting snapshots", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?frontier");
  await expect(page.locator("#expand-state")).toHaveText("Expand S4");
  await page.evaluate(() => {
    const session = {
      format: "fukan/1",
      name: "queue.qnt",
      view: "space",
      route: { root: 0, edges: [0, 1] },
      visited: [0, 1],
      taken: [0, 1],
      space: {
        vars: ["queue"],
        roots: [0],
        initialLimited: false,
        nodes: [
          { depth: 0, state: { queue: { size: 2 }, removed: true } },
          { depth: 1, state: { queue: { size: 3 }, added: "<script>" } },
        ],
        edges: [
          { from: 0, to: 1, label: "send" },
          { from: 1, to: 0, label: "take" },
        ],
        check: { name: "bounded", violations: [1] },
      },
    };
    for (const time of [1, 2, 3]) {
      if (time === 3) {
        session.space.nodes.push({ ...session.space.nodes[1] });
        session.space.edges.push({ from: 0, to: 2, label: "send" });
        session.space.check.violations.push(2);
      }
      localStorage.setItem(
        "fukan.snapshot." + time,
        JSON.stringify({
          time,
          label: "Checkpoint",
          session: { ...session, cursor: time - 1 },
        }),
      );
    }
    localStorage.setItem("fukan.snapshot.broken", "?");
  });
  const snapshots = () =>
    page.evaluate(() =>
      Object.entries(localStorage).filter(([key]) =>
        key.startsWith("fukan.snapshot."),
      ),
    );
  await page.locator("#autosave").click();
  const saved = await snapshots();
  const compare = page.getByRole("button", { name: "Compare snapshots" });
  await compare.click();
  const panel = page.locator("#session-diff");
  await expect(panel.getByLabel("Before").locator("option")).toHaveCount(3);
  await expect(panel.locator("tbody td")).toHaveText([
    "2",
    "3",
    "+1",
    "2",
    "3",
    "+1",
    "1",
    "2",
    "+1",
    "0",
    "0",
    "0",
  ]);
  await expect(panel.getByText("queue.size")).toBeVisible();
  await expect(panel.locator("code")).toHaveText([
    "3",
    "2",
    '"<script>"',
    "—",
    "—",
    "true",
  ]);
  expect(
    await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await panel.getByText("Swap").click();
  await expect(panel.locator("tbody td").last()).toHaveText("0");
  await expect(
    panel.getByRole("row", { name: /Violations/ }).locator("td"),
  ).toHaveText(["2", "1", "-1"]);
  await expect(panel.locator("code").first()).toHaveText("2");
  await panel.getByLabel("After").selectOption({ index: 2 });
  await expect(panel).toContainText("No variable changes");
  await panel.getByLabel("Before").selectOption({ index: 2 });
  await expect(panel).toContainText("Choose two different");
  expect(await snapshots()).toEqual(saved);
  const other = await context.newPage();
  await other.goto("/");
  await other.evaluate(() => localStorage.removeItem("fukan.snapshot.1"));
  await expect(panel).toBeHidden();
  await expect(
    page.getByText("Snapshots updated in another tab."),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#expand-state")).toHaveText("Expand S4");
});

import { expect, test } from "@playwright/test";

test("gallery opens an interactive example and focus keeps the chosen branch", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("button", { name: /Explore the map/ }).click();
  await expect(page.locator("#map")).toBeVisible();
  await page.locator("#choices button").filter({ hasText: "Paid" }).click();
  await page.keyboard.press("f");
  await expect(page.locator("aside")).toBeHidden();
  await expect(page.locator("#map .current")).toContainText("Paid");
  await page.keyboard.press("Escape");
  await expect(page.locator("#current-state")).toHaveText("Paid");
  await page.getByRole("button", { name: "Toggle overview" }).click();
  const mini = page.getByRole("button", { name: "Pan map overview" });
  await expect(mini).toBeVisible();
  const percent = page.getByRole("button", { name: "Reset zoom to 100%" });
  await percent.click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(percent).toHaveText("125%");
  await mini.click({ position: { x: 15, y: 20 } });
  await expect(page.locator("#current-state")).toHaveText("Paid");
});

test("a watched field is visible on every branch and follows view changes", async ({
  page,
}) => {
  await page.goto("/?explore");
  await page.getByRole("button", { name: "Watch observation.paid" }).click();
  const cards = page.locator("#map [data-node]");
  await expect(cards.filter({ hasText: "Paid" }).locator("code")).toHaveText(
    "true",
  );
  await expect(
    cards.filter({ hasText: "Declined" }).locator("code"),
  ).toHaveText("false");
  await page.locator("#choices button").filter({ hasText: "Paid" }).click();
  await page.locator("#trace-view").click();
  await expect(page.locator("#graph code")).toHaveText(["false", "true"]);
  await page.getByRole("button", { name: "Stop watching" }).click();
  await expect(page.locator("#graph code")).toHaveCount(0);
  await page.locator("#space-view").click();
  await expect(cards.locator("code")).toHaveCount(0);
});

test("playback pauses at a marked visit and resumes from there", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#speed").selectOption("2");
  await page.keyboard.press("b");
  await expect(page.locator("#breakpoint")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("#prev").click();
  await page.locator("#play").click();
  await expect(page.locator("#play")).toHaveText("Play");
  await expect(page.locator("#step")).toHaveText("Step 2");
  await page.locator("#play").click();
  await expect(page.locator("#step")).toHaveText("Step 5");
  await page.locator("#demo").click();
  await expect(page.locator("#breakpoint")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("replacing a route clears its playback stops", async ({ page }) => {
  await page.goto("/?workspace");
  await expect(page.locator("#map .current code")).toHaveText("true");
  await page.locator("#prev").click();
  await page.keyboard.press("b");
  const marker = page.locator("#breakpoint");
  await expect(marker).toHaveAttribute("aria-pressed", "true");
  await page
    .locator("#choices button")
    .filter({ hasText: "Cancelled" })
    .click();
  await page.locator("#prev").click();
  await expect(marker).toHaveAttribute("aria-pressed", "false");
});

test("the mobile checkout fits above the watch controls", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?workspace");
  const cards = page.locator("#map [data-node]");
  await expect(cards.locator("code")).toHaveCount(6);
  await expect(page.locator("#map")).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      page.locator("#map").evaluate((map) => {
        const bounds = map.getBoundingClientRect();
        const nodes = [...map.querySelectorAll("[data-node]")];
        return nodes.filter((node) => {
          const rect = node.getBoundingClientRect();
          return (
            rect.left >= bounds.left &&
            rect.right <= bounds.right &&
            rect.top >= bounds.top &&
            rect.bottom <= bounds.bottom
          );
        }).length;
      }),
    )
    .toBe(6);
});

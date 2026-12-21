import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function history(page: Page) {
  const event = page.waitForEvent("download");
  await page.locator("#download").click();
  return JSON.parse(await readFile(await (await event).path(), "utf8")).states;
}

test("a blocked shipment explains both alternatives, previews a route and links to the helper", async ({
  page,
}) => {
  await page.goto("/?guards");
  const card = page
    .locator(".blocked-branches details")
    .filter({ hasText: "ship" });
  await expect(card).toContainText("At least one");
  await expect(card).toContainText("Need ≥ 2");
  await expect(card.locator(".guard-leaf[data-met=false]")).toHaveCount(3);
  await expect(card.locator(".guard-leaf[data-met=true]")).toContainText(
    "not(held)",
  );
  await expect(card.locator(".guard-route span")).toHaveText([
    "restock",
    "approve",
  ]);
  const before = await history(page);
  await card.locator(".guard-leaf").filter({ hasText: "approved" }).click();
  await expect(page.locator("#run-source pre mark")).toHaveText("approved");
  await page.locator("#flow-toggle").click();
  await card.getByRole("button", { name: "Preview restock" }).hover();
  await expect(page.locator("#map button[data-located]")).toHaveCount(2);
  await card.getByRole("button", { name: "Preview restock" }).click();
  await expect(page.locator(".flow-step")).toContainText("restock");
  expect(await history(page)).toEqual(before);
  await page.getByRole("button", { name: "Take restock" }).click();
  await card.locator("summary").click();
  await expect(card.locator(".guard-leaf[data-met=false]")).toHaveCount(2);
  await expect(card.locator(".guard-route span")).toHaveText(["approve"]);
  await page
    .locator(".flow-choices")
    .getByText("expedite", { exact: true })
    .click();
  await page.getByRole("button", { name: "Take expedite" }).click();
  await expect(page.locator(".flow-choices")).toContainText("ship");
  await page.locator("#source-toggle").click();
  const ship = page
    .locator("#run-source [data-status]")
    .filter({ hasText: "ship" });
  await expect(ship).toContainText("Enabled");
  await expect(ship).not.toContainText("Need true");
  await page.locator("#prev").click();
  await expect(ship).toContainText("Blocked");
});

test("partial knowledge never turns an unexplained alternative into a blocker", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#quint").click();
  await page.locator("#source").fill(`module Partial {
 var n: int
 action init = n' = 0
 action advance = all { n + 1 >= 2, n.in(Set(1,2)), n' = n + 1 }
 action other = all { n > 2 or n.in(Set(1,2)), n' = n + 1 }
 action step = any { advance, other }
 }`);
  await page.locator("#explore").click();
  await page.locator("#source-toggle").click();
  const rows = page.locator("#run-source [data-status]");
  await expect(rows.nth(0)).toHaveAttribute("data-status", "failed");
  await expect(rows.nth(0)).toContainText("Now 1");
  await expect(rows.nth(1)).toHaveAttribute("data-status", "unknown");
  await page.locator("#flow-toggle").click();
  await expect(page.locator(".blocked-branches summary")).toHaveText([
    "advance",
  ]);
  await expect(page.locator(".guard-route")).toContainText("No route found");
});

test("distinguish two pay branches by their source location", async ({
  page,
}) => {
  await page.goto("/?explore");
  await page.locator("#blocked-toggle").click();
  await expect(page.locator(".flow-choices")).toContainText("pay");
  const retry = page
    .locator(".blocked-branches details")
    .filter({ hasText: "pay · L17" });
  await retry.locator("summary").click();
  await expect(retry).toContainText('Need "Declined"');
  await expect(retry).toContainText("Preview decline");
});

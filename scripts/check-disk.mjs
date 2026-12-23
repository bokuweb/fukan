import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const url = new URL("?disk", process.argv[2]);
const profile = await mkdtemp(join(tmpdir(), "fukan-disk-"));
try {
  const context = await chromium.launchPersistentContext(profile, {
    channel: process.env.CHROME_CHANNEL,
    args: ["--js-flags=--max-old-space-size=96"],
  });
  try {
    const page = await context.newPage();
    await page.goto(url.href);
    await page.locator("#run-search").click();
    const disk = page.locator("#disk-search");
    await page.waitForFunction(
      () => document.querySelector("#disk-dismiss").textContent === "Close",
      null,
      { timeout: 360000 },
    );
    console.log(await disk.innerText());
    assert.equal(
      await page.locator("#disk-title").textContent(),
      "Match at depth 21",
    );
    assert.equal(
      (await disk.locator("dd").first().innerText()).replace(/\D/g, ""),
      "2097152",
    );
    const event = page.waitForEvent("download");
    await page.locator("#disk-download").click();
    const result = JSON.parse(
      await readFile(await (await event).path(), "utf8"),
    );
    assert.deepEqual(
      result.states,
      Array.from({ length: 22 }, (_, i) => ({
        n: { "#bigint": String(2 ** i) },
      })),
    );
    await page.waitForFunction(
      async () => {
        const dir = await navigator.storage.getDirectory();
        for await (const name of dir.keys())
          if (name.startsWith("fukan-")) return false;
        return true;
      },
      null,
      { timeout: 10000 },
    );
    console.log("Verified all 22 states and temporary file removal.");
  } finally {
    await context.close();
  }
} finally {
  await rm(profile, { recursive: true, force: true });
}

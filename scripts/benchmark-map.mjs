import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const source = readFileSync("examples/frontier.qnt", "utf8").replaceAll(
  "512",
  "4096",
);
const urls = process.argv.slice(2);
if (urls.length !== 2)
  throw Error("Provide the baseline and candidate Vite preview URLs.");
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL });
try {
  for (let i = 0; i < 5; i++)
    for (const url of urls) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 920 },
        reducedMotion: "reduce",
      });
      page.on("pageerror", (e) => {
        throw e;
      });
      await page.goto(url);
      await page.locator("#quint").click();
      await page.locator("#source").fill(source);
      await page.locator("#steps").fill("10");
      await page.locator("#explore").click();
      await page.waitForFunction(() =>
        document.querySelector("#summary").textContent.includes("128 states"),
      );
      const data = await page.evaluate(async () => {
        const q = (s) => document.querySelector(s),
          frame = () => new Promise((r) => requestAnimationFrame(r));
        let ms;
        for (const n of [257, 515, 1031, 2063, 4096]) {
          await frame();
          const start = performance.now();
          q("#extend-model").click();
          while (
            !q("#summary").textContent.includes(n + " states") &&
            performance.now() - start < 10000
          )
            await frame();
          await frame();
          await frame();
          ms = Math.round(performance.now() - start);
          if (!q("#summary").textContent.includes(n + " states"))
            throw Error("failed to expand " + n);
        }
        return {
          ms,
          cards: document.querySelectorAll("#map [data-node]").length,
          edges: document.querySelectorAll("#map [data-edge]").length,
          summary: q("#summary").textContent,
        };
      });
      await page.locator("#find").click();
      await page.locator("#finder input").fill("S4095");
      await page.keyboard.press("Enter");
      await page.waitForSelector(
        '#map [data-node="4095"][aria-current="step"]',
        { timeout: 3000 },
      );
      console.log(url, JSON.stringify(data));
      await page.close();
    }
} finally {
  await browser.close();
}

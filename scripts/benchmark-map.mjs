import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const [baseline, candidate, size = "4096"] = process.argv.slice(2);
if (
  !baseline ||
  !candidate ||
  !["4096", "16384", "65536", "131072", "262144", "524288", "1048576"].includes(
    size,
  )
)
  throw Error(
    "Provide the baseline and candidate Vite preview URLs and optionally 4096, 16384, 65536, 131072, 262144, 524288 or 1048576.",
  );
const urls = [baseline, candidate];
const target = Number(size);
const counts = [
  257,
  515,
  1031,
  2063,
  4127,
  ...Array.from({ length: 127 }, (_, i) => 8255 + 8192 * i),
]
  .filter((n) => n < target)
  .concat(target);
const source = readFileSync("examples/frontier.qnt", "utf8")
  .replace("512", String(target / 2 + 1))
  .replace("512", String(target / 2));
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
      const data = await page.evaluate(async (counts) => {
        const q = (s) => document.querySelector(s),
          frame = () => new Promise((r) => requestAnimationFrame(r));
        let ms;
        for (const n of counts) {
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
      }, counts);
      await page.locator("#find").click();
      await page.locator("#finder input").fill("S" + (target - 1));
      await page.keyboard.press("Enter");
      await page.waitForSelector(
        `#map [data-node="${target - 1}"][aria-current="step"]`,
        { timeout: 3000 },
      );
      console.log(url, JSON.stringify(data));
      await page.close();
    }
} finally {
  await browser.close();
}

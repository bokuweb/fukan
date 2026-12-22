import { test, expect } from "@playwright/test";

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

test("fit draws the whole tree, opens a red marker and survives loss of the WebGL context", async ({
  page,
}) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?atlas");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toContainText("S262143", {
    timeout: 25000,
  });
  const fit = page.getByRole("button", { name: "Fit to view" });
  const canvas = page.locator("#map canvas");
  const marker = await fit.evaluate((button) => {
    button.click();
    const canvas = document.querySelector<HTMLCanvasElement>("#map canvas")!;
    const gl = canvas.getContext("webgl2")!;
    const { width, height } = canvas;
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const box = canvas.getBoundingClientRect();
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 240 && pixels[i + 1] < 100 && pixels[i + 2] < 110)
        return {
          x: box.left + ((((i / 4) % width) + 0.5) * box.width) / width,
          y:
            box.bottom -
            ((Math.floor(i / 4 / width) + 0.5) * box.height) / height,
          error: gl.getError(),
        };
    }
    throw Error("No violation marker");
  });
  expect(marker.error).toBe(0);
  await page.mouse.click(marker.x, marker.y);
  await expect(page.locator('#map [aria-current="step"]')).toHaveAttribute(
    "data-violation",
    "allowed",
  );
  await expect(page.locator(".zoom-percent")).toHaveText("100%");
  await expect(canvas).toBeHidden();
  await page.locator("#undo").click();
  await expect(page.locator('#map [aria-current="step"]')).toHaveAttribute(
    "data-node",
    "262143",
  );
  await fit.click();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.width))
    .toBeLessThanOrEqual(375);
  await canvas.evaluate((c: HTMLCanvasElement) =>
    c.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext(),
  );
  await expect(canvas).toHaveCount(0);
  await expect(page.locator(".map-outline .map-dots")).toHaveAttribute(
    "d",
    /^M/,
  );
  await page.locator(".compact-key button").first().click();
  await expect(page.locator('#map [data-node="262143"]')).toBeInViewport();
  expect(errors).toEqual([]);
});

test("without WebGL a compact SVG remains navigable", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2"
        ? null
        : Reflect.apply(get, this, [type, ...rest]);
    };
  });
  await page.goto("/?large");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toContainText("S4095", {
    timeout: 15000,
  });
  await page.getByRole("button", { name: "Fit to view" }).click();
  await expect(page.locator("#map canvas")).toHaveCount(0);
  await expect(page.locator(".map-outline .map-dots")).toHaveAttribute(
    "d",
    /^M/,
  );
  await page.locator(".compact-key button").first().click();
  await expect(page.locator(".zoom-percent")).toHaveText("100%");
  await expect(page.locator('#map [data-node="4095"]')).toBeInViewport();
});

test("a dense selection previews nearby states without committing until a row is chosen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/?large");
  await page.locator("#run-search").click();
  await expect(page.locator("#result-state")).toContainText("S4095", {
    timeout: 15000,
  });
  await page.getByRole("button", { name: "Fit to view" }).click();
  const map = page.locator("#map");
  const active = map.locator('[aria-current="step"]');
  const box = (await map.boundingBox())!;
  const hint = map.locator(".map-hint");
  const y = box.y + box.height * 0.41;
  for (let x = box.x + box.width - 20; x > box.x; x -= 8) {
    await page.mouse.move(x, y);
    if (
      (await hint.isVisible()) &&
      (await hint.innerText()).includes("Inspect")
    )
      break;
  }
  await expect(hint).toContainText("Inspect");
  const count = (await hint.innerText()).split(" ")[0];
  await page.mouse.down();
  await page.mouse.up();
  const panel = page.getByRole("dialog", { name: "Overlapping states" });
  await expect(panel).toContainText(count + " selected");
  await expect(panel.locator(".nearest")).toHaveCount(1);
  const id = await panel.locator(".nearest > span").innerText();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(active).toHaveAttribute("data-node", "4095");
  await page.mouse.down();
  await page.mouse.up();
  await panel.locator("input").fill(id);
  await expect(panel.locator(".full-results button")).toHaveCount(1);
  await panel.locator("input").press("Enter");
  await expect(active).toHaveAttribute("data-node", id.slice(1));
  await expect(page.locator(".zoom-percent")).toHaveText("100%");
  await page.locator("#undo").click();
  await expect(active).toHaveAttribute("data-node", "4095");
});

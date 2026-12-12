import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import path from "node:path";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
try {
  for (const renderer of ["canvas", "three"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 850 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.addInitScript((type) => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (name, opts) {
        if (name === "webgl2") {
          if (type === "canvas") return null;
          opts = { ...opts, failIfMajorPerformanceCaveat: false };
        }
        return original.call(this, name, opts);
      };
    }, renderer);
    await page.goto(process.env.JARVIS_URL || "http://127.0.0.1:3210");
    const earth = page.locator(".earth");

    await page.waitForSelector('.earth[data-renderer="' + renderer + '"]', { timeout: 12000 });
    const angle = async () => earth.getAttribute("data-longitude");
    await page.waitForSelector(".earth[data-longitude]");
    const start = await angle();
    await page.waitForTimeout(600);
    assert.notEqual(await angle(), start);
    await earth.press("Space");
    await page.waitForSelector('.earth[data-paused="true"]');
    await earth.press("Home");
    await page.waitForSelector('.earth[data-longitude="0.3200"]');
    await page.getByLabel("Command", { exact: true }).focus();
    await page.waitForTimeout(200);
    if (process.env.SHOTS)
      await page.screenshot({ path: path.join(process.env.SHOTS, renderer + ".png") });
    const measure = () =>
      earth.evaluate((canvas) => {
        const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        let red = 0,
          blue = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] > 150 && data[i + 1] < 110 && data[i + 2] < 125) red++;
          if (data[i + 2] > 90 && data[i] < 70) blue++;
        }
        return { red, blue };
      });
    const first = await measure();
    assert(first.red > 120 && first.blue > 13000, JSON.stringify(first));
    await page.waitForTimeout(410);
    assert.notEqual((await measure()).red, first.red);
    const bounds = await earth.boundingBox();
    const radius = Math.min(0.249 * bounds.width, 0.338 * bounds.height);
    const longitude = (31.236 * Math.PI) / 180 - 0.32;
    const latitude = (30.044 * Math.PI) / 180;
    const px = Math.sin(longitude) * Math.cos(latitude);
    const py =
      -Math.sin(latitude) * Math.cos(0.25) +
      Math.cos(longitude) * Math.cos(latitude) * Math.sin(0.25);
    await page.mouse.move(
      bounds.x + bounds.width / 2 + radius * px,
      bounds.y + bounds.height * 0.385 + radius * py,
    );
    await page.getByText(/Cairo.*30.04°N.*31.24°E/).waitFor({ timeout: 4000 });
    await earth.press("ArrowUp");
    await page.waitForSelector('.earth[data-latitude="0.4200"]');
    await earth.press("ArrowRight");
    await page.waitForSelector('.earth[data-longitude="0.5500"]');
    const rect = await earth.boundingBox();
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height * 0.385;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 140, y - 60, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(260);
    assert(Number(await angle()) < 0.2);
    assert(Number(await earth.getAttribute("data-latitude")) < 0.32);
    assert.deepEqual(errors, []);
    console.log("PASS", renderer, "rotation, red pulses, tilt, keyboard, drag", first);
    await page.close();
  }
} finally {
  await browser.close();
}

import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage();
  page.on("pageerror", console.error);
  page.on("console", (m) => console.log(m.text().slice(0, 200)));
  await page.goto("http://127.0.0.1:3210");
  for (const [width, height] of [
    [1500, 900],
    [1024, 680],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(800);
    await page.screenshot({ path: "/tmp/hud" + width + ".png", fullPage: true });
  }
} finally {
  await browser.close();
}

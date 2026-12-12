import { python, windows } from "../scripts/platform.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { chromium } from "playwright-core";

const folder = await mkdtemp(path.join(os.tmpdir(), "jarvis-ui-"));
let backend, browser;
async function serve() {
  const packaged = process.env.JARVIS_SERVICE;
  backend = spawn(
    packaged || python,
    [...(packaged ? [] : ["-m", "backend.main"]), "--port", "0"],
    {
      env: { ...process.env, JARVIS_DATA: folder },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  for await (const line of createInterface({ input: backend.stdout })) {
    if (line.startsWith("READY ")) return line.slice(6);
  }
  throw Error("Service failed to start");
}
async function shutdown() {
  if (backend?.exitCode === null) {
    backend.kill();
    await once(backend, "exit");
  }
}
try {
  let url = await serve();
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM ||
      (windows
        ? path.join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe")
        : "/usr/bin/chromium"),
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("response", async (r) => {
    if (r.url().endsWith("/recognize")) console.log("Recognized", await r.text());
  });
  // Only the device is simulated. The audio graph, gate, ASR and output are real.
  await page.addInitScript(() => {
    if (location.protocol !== "http:") return;
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const stream = ctx.createMediaStreamDestination();
      window.utter = async (text) => {
        const wav = await fetch("/api/speech", {
          method: "POST",
          headers: { "X-Jarvis": "1", "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        const input = ctx.createBufferSource();
        input.buffer = await ctx.decodeAudioData(await wav.arrayBuffer());
        input.connect(stream);
        input.start();
      };
      return stream.stream;
    };
  });
  const state = async (name) =>
    page.locator('[data-state="' + name + '"]').waitFor({ timeout: 12000 });
  const wave = async (active) =>
    page.locator('.wave[data-active="' + active + '"]').waitFor({ timeout: 4000 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const close = () => button("Close panel").click();
  const cmd = async (query) => {
    await page.getByLabel("Command", { exact: true }).fill(query);
    await button("Send").click();
  };
  await page.goto(url);
  await state("LISTENING");
  await wave(false);
  await page.waitForFunction(() => document.querySelector("canvas.earth").width > 500);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/ready.png" });
  for (const phrase of ["what time is it", "show system information"]) {
    await page.waitForTimeout(500);
    await page.evaluate((text) => window.utter(text), phrase);
    await state("USER_SPEAKING");
    await wave(true);
    await state("SPEAKING");
    await wave(true);
    if (phrase === "what time is it") {
      assert.match(await page.locator(".chat").innerText(), /The time is/);
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/speech.png" });
    } else {
      await dialog.waitFor();
      assert.match(await dialog.innerText(), /available memory/);
      await close();
      const recognized = page.waitForResponse((r) => r.url().endsWith("/recognize"), {
        timeout: 5500,
      });
      await page.evaluate(() => window.utter("stop talking"));
      assert.equal((await (await recognized).json()).text, "stop talking");
      await page.locator('[data-state="LISTENING"]').waitFor({ timeout: 1800 });
    }
    await state("LISTENING");
    await wave(false);
  }
  console.log("PASS hands-free commands, playback, stop, silence and automatic return");
  await button("Preferences").click();
  await button("Calibrate microphone").click();
  await page.getByText(/Measuring background noise/).waitFor();
  assert.equal(await button("Save settings").isEnabled(), false);
  await page.getByText(/Suggested threshold 0.006/).waitFor({ timeout: 8000 });
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/calibration.png" });
  await page.getByLabel("Spoken responses").uncheck();
  await page.getByLabel("Development mode").check();
  await button("Save settings").click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Preferences" }).click();
  assert.equal(await page.getByLabel(/Noise threshold/).inputValue(), "0.006");
  console.log("PASS local microphone calibration and saved threshold");
  await page.getByLabel("Listening mode").selectOption("wake");
  await button("Save settings").click();
  await dialog.waitFor({ state: "hidden" });
  await page.evaluate(() => window.utter("jarvis go to sleep"));
  await state("USER_SPEAKING");
  await state("STANDBY");
  await page.waitForTimeout(500);
  await page.evaluate(() => window.utter("jarvis wake up"));
  await state("USER_SPEAKING");
  await state("LISTENING");
  await cmd("something unregistered");
  await page
    .getByText("That command is not currently registered.", { exact: false })
    .first()
    .waitFor();
  await button("Queries").click();
  await button("Add query").click();
  await page.getByLabel(/Trigger phrases/).fill("launch music\nblue moon");
  await page.getByLabel(/Answers/).fill("Orbital test {time}");
  await button("Save query").click();
  await page.getByText("Query saved").waitFor();
  await page.getByPlaceholder(/Test a phrase/).fill("blue moon");
  await button("Test").click();
  await page.locator(".result").getByText(/exact/).waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/queries.png" });
  const download = page.waitForEvent("download");
  await button("Backup").click();
  const file = await download;
  const backup = JSON.parse(await readFile(await file.path(), "utf8"));
  assert.equal(backup.rules[0].patterns[1], "blue moon");
  await button("Delete launch music").click();
  await button("Confirm delete").click();
  await page.getByText("Query removed").waitFor();
  await page.locator("input[type=file]").setInputFiles(await file.path());
  await button("Replace").click();
  await page.getByText("Import complete").waitFor();
  await close();
  await page.goto("about:blank");
  await shutdown();
  url = await serve();
  await page.goto(url);
  await state("LISTENING");
  await cmd("blue moon");
  await page
    .locator(".chat")
    .getByText(/Orbital test/)
    .waitFor();
  console.log("PASS fallback, settings, sleep/wake, edit, backup, restore, restart persistence");
  await button("Custom Workflows").click();
  await button("Morning template").click();
  assert.equal(await page.getByLabel("Workflow name").inputValue(), "Morning briefing");
  assert.equal(await page.getByLabel("Step 3").inputValue(), "system_status");
  await button("Weekdays").click();
  assert.equal(await button("Sun").getAttribute("aria-pressed"), "false");
  await button("Sat").click();
  assert.equal(await button("Sat").getAttribute("aria-pressed"), "true");
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/schedule.png" });
  await button("Cancel").click();
  await button("New workflow").click();
  await page.getByLabel("Workflow name").fill("Morning briefing");
  await page.getByLabel("Step 1").selectOption("time");
  await button("Add step").click();
  await page.getByLabel("Step 2").selectOption("date");
  await button("Move up").last().click();
  await button("Save workflow").click();
  await button("Run").click();
  await page
    .locator(".chat")
    .getByText(/Today is .+ The time is/)
    .waitFor();
  await button("Automation").click();
  await button("Schedule").click();
  const next = new Date(Date.now() + 3600000);
  const localTime = [next.getHours(), next.getMinutes()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  await page.getByLabel("Daily time").fill(localTime);
  await button("Save workflow").click();
  await page.getByText("Daily · " + localTime, { exact: false }).waitFor();
  await button("Schedule").click();
  await button("Weekdays").click();
  await button("Save workflow").click();
  await page.getByText("Weekdays · " + localTime, { exact: false }).waitFor();
  await button("Pause schedule for Morning briefing").click();
  await button("Resume schedule for Morning briefing").waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/workflow.png" });
  await close();
  await page.reload();
  await state("LISTENING");
  await page.evaluate(() => window.utter("jarvis run morning briefing"));
  await page
    .locator(".chat")
    .getByText(/Today is .+ The time is/)
    .waitFor({ timeout: 15000 });
  await button("Automation").click();
  await page.getByText("Paused · Weekdays", { exact: false }).waitFor();
  await button("Schedule").click();
  await button("Daily").click();
  // Use the browser's real local clock and leave time for the five-second polling loop.
  await page.waitForFunction(() => new Date().getSeconds() < 45);
  const now = await page.evaluate(() => new Date().toTimeString().slice(0, 5));
  await page.getByLabel("Daily time").fill(now);
  await button("Save workflow").click();
  await button("Resume schedule for Morning briefing").click();
  await page
    .locator(".chat")
    .getByText(/Daily · Morning briefing/)
    .waitFor({ timeout: 12000 });
  await close();
  await button("Custom Workflows").click();
  await button("Delete Morning briefing").click();
  await button("Confirm delete").click();
  await page.getByText(/Try a morning briefing/).waitFor();
  await close();
  console.log(
    "PASS template, reorder, pause, spoken workflow, reload, resume, scheduled delivery and delete",
  );
  await button("Open calculator").click();
  for (const key of ["2", "×", "7", "="]) await button(key).click();
  assert.equal(await dialog.locator("output").innerText(), "14");
  await close();
  await cmd("clear conversation");
  await button("Clear now").click();
  await page.getByText("I'm ready. Tell me what you need.", { exact: false }).waitFor();
  for (const [width, height] of [
    [1440, 810],
    [1024, 680],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(180);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  assert.deepEqual(errors, []);
  console.log("PASS calculator, confirmation, responsive widths and renderer checks");
} finally {
  await browser?.close();
  await shutdown();
  await rm(folder, { recursive: true, force: true });
}

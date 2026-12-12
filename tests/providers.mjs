// An isolated desktop service, a real HTTP listener and a local JSON lines process.
// No provider accounts or model files are used, including during screenshot capture.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { chromium } from "playwright-core";
import { python, windows } from "../scripts/platform.mjs";

const folder = await mkdtemp(path.join(os.tmpdir(), "jarvis-providers-"));
const shots = process.env.SHOTS;
let backend, browser;
const requests = [];
const local = createServer(async (req, res) => {
  let input = "";
  for await (const chunk of req) input += chunk;
  const body = JSON.parse(input);
  requests.push({ body, key: req.headers.authorization });
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ response: "Loopback test reply", action: "calculator" }));
});
async function serve(privateOnly) {
  const service = process.env.JARVIS_SERVICE;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^JARVIS_|_API_KEY$/i.test(key)),
  );
  backend = spawn(service || python, [...(service ? [] : ["-m", "backend.main"]), "--port", "0"], {
    env: {
      ...env,
      JARVIS_DATA: folder,
      JARVIS_PRIVATE_ONLY: privateOnly ? "1" : "0",
      ...(privateOnly
        ? {
            JARVIS_PRIVATE_RUNTIME: python,
            JARVIS_PRIVATE_ARGS: JSON.stringify(["-u", path.resolve("tests/runtime_fixture.py")]),
          }
        : {}),
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  for await (const line of createInterface({ input: backend.stdout })) {
    if (line.startsWith("READY ")) return line.slice(6);
  }
  throw Error("Provider service failed to start");
}
async function shutdown() {
  if (backend?.exitCode === null) {
    backend.kill();
    await once(backend, "exit");
  }
}
try {
  local.listen(0, "127.0.0.1");
  await once(local, "listening");
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM ||
      (windows
        ? path.join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe")
        : "/usr/bin/chromium"),
    args: ["--disable-webgl"],
  });
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    if (location.protocol !== "http:") return;
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Test profile", "NotAllowedError");
    };
  });
  const button = (name, root = page) => root.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const choose = async (name) => button(name, dialog).click();
  const close = () => choose("Close panel");
  const open = async (name) => {
    await button(name).first().click();
    await dialog.waitFor();
  };
  const shot = async (name) => {
    if (!shots) return;
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, "Jarvis-" + name + ".png") });
  };
  const prompt = page.getByLabel("AI prompt");
  const status = dialog.locator(".aiFeedback");
  const save = async () => {
    await choose("Save provider");
    await status.getByText(/Saved ·/).waitFor();
    console.log(await status.innerText());
  };
  const command = async (query) => {
    await page.getByLabel("Command", { exact: true }).fill(query);
    await button("Send").click();
  };
  const visit = async (privateOnly) => {
    await page.goto(await serve(privateOnly));
    await page.locator('[data-state="STANDBY"]').waitFor();
  };
  await visit(false);
  await open("Preferences");
  await shot("settings");
  await page.getByLabel("Spoken responses").uncheck();
  await choose("Save settings");
  await dialog.waitFor({ state: "hidden" });
  if (shots) {
    await command("what time is it");
    await page
      .locator(".chat")
      .getByText(/The time is/)
      .waitFor();
    await command("what is today's date");
    await page.locator(".chat").getByText(/today/i).first().waitFor();
    await open("System Control");
    await shot("system");
    await close();
    await open("Open calculator");
    for (const key of ["7", "×", "8", "="]) await choose(key);
    await shot("calculator");
    await close();
    await open("System Control");
    await choose("Lighting");
    await shot("lighting");
    await close();
    await open("Web Search");
    await dialog.getByLabel("Search terms").fill("Python documentation");
    await shot("search");
    await close();
    await open("Browser");
    await shot("browser");
    await close();
    await open("Memory");
    await shot("memory");
    await choose("Clear conversation");
    await shot("clear");
    await close();
    await open("Logs");
    await shot("logs");
    await close();
    await open("Queries");
    await shot("commands");
    await choose("Add query");
    await page.getByLabel(/Trigger phrases/).fill("check my workstation\nworkstation report");
    await page.getByLabel(/Answers/).fill("CPU is at {cpu}% and memory is at {ram}%.");
    await shot("editor");
    await close();
    await open("Custom Workflows");
    await choose("Morning template");
    await choose("Save workflow");
    await button("Run", dialog).waitFor();
    await shot("workflows");
    await close();
    await command("go to sleep");
    await page.getByText("Standing by", { exact: true }).waitFor();
    await shot("sleep");
    await command("wake up");
    await page.getByText("Standing by", { exact: true }).waitFor({ state: "hidden" });
    await open("Codex");
    await shot("codex");
    await close();
  }
  await open("AI providers");
  for (const [name, id] of [
    ["Codex", "providers"],
    ["Claude", "claude"],
    ["Ollama", "ollama"],
    ["Custom API", "custom"],
  ]) {
    await choose(name);
    assert.equal(await button("Test connection", dialog).isEnabled(), false);
    await shot(id);
  }
  await page.getByLabel("Request format").selectOption("simple");
  await page.getByLabel("Endpoint URL").fill("http://127.0.0.1:" + local.address().port + "/ask");
  await page.getByLabel(/API key/).fill("jarvis-local-fixture");
  await save();
  assert.equal(await page.getByLabel(/API key/).inputValue(), "");
  await choose("Test connection");
  await status.getByText(/Connection verified/).waitFor();
  await prompt.fill("loopback check");
  await choose("Send to Custom API");
  await dialog.getByText("Loopback test reply").waitFor();
  assert.equal(requests[0].key, "Bearer jarvis-local-fixture");
  assert.equal(requests[1].body.query, "loopback check");
  await choose("Private runtime");
  assert.equal(await dialog.locator(".exchange").count(), 0);
  await page.getByLabel("Unmatched requests").selectOption("typed");
  await save();
  await shot("private");
  assert.equal(await button("Test connection", dialog).isEnabled(), false);
  await page.goto("about:blank");
  await shutdown();
  await visit(true);
  await open("AI providers");
  await choose("Test connection");
  await status.getByText(/Connection verified/).waitFor();
  await prompt.fill("first");
  await choose("Send to Private runtime");
  await dialog.getByText("fixture 2 chat 1 first").waitFor();
  await prompt.fill("second");
  await prompt.press("Control+Enter");
  await dialog.getByText("fixture 3 chat 3 second").waitFor();
  await choose("Clear AI conversation");
  await prompt.fill("stall");
  await choose("Send to Private runtime");
  await choose("Stop");
  console.log("After stop", await status.innerText());
  await status.getByText(/Stopped waiting/).waitFor();
  await prompt.fill("recovered");
  await choose("Send to Private runtime");
  await dialog.getByText(/chat 1 recovered/).waitFor({ timeout: 10000 });
  await close();
  console.log(
    "PASS custom API over HTTP, process inference, isolation, history, stop and recovery",
  );
  await open("Code Generation");
  await prompt.fill("Write a Python function that groups daily readings by month. Include tests.");
  await shot("code");
  await choose("Send to Private runtime");
  await dialog.getByText(/code 1 Write/).waitFor();
  await close();
  await open("Debug & Analyze");
  await prompt.fill(
    "Why does this raise IndexError?\nvalues = [2, 4, 6]\nprint(values[len(values)])",
  );
  await shot("debug");
  await close();
  await command("what time is it");
  await page
    .locator(".chat")
    .getByText(/The time is/)
    .waitFor();
  await command("unmatched typed prompt");
  await page
    .locator(".chat")
    .getByText(/chat 1 unmatched typed prompt/)
    .waitFor();
  await open("Queries");
  await page.getByPlaceholder(/Test a phrase/).fill("unmatched typed prompt");
  await choose("Test");
  await page
    .locator(".result")
    .getByText(/fallback/)
    .waitFor();
  await close();
  await page.goto("about:blank");
  await shutdown();
  await visit(true);
  await open("AI providers");
  for (const name of ["Codex", "Claude", "Ollama", "Custom API"]) {
    assert.equal(await button(name, dialog).count(), 0);
  }
  await shot("private-only");
  assert.equal(requests.length, 2);
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 820 });
    assert.equal(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS queries first, manual testing stays local, persistent routing and private-only lock",
  );
} finally {
  await browser?.close();
  local.close();
  await shutdown();
  await rm(folder, { recursive: true, force: true });
}

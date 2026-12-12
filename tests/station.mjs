import { randomBytes } from "node:crypto";
import { python, windows } from "../scripts/platform.mjs";
import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

import { detector } from "../frontend/src/services/signals.ts";
const sample = detector(),
  limits = { enabled: true, samples: 2, cpu: 95 };
const tick = (value) => sample({ cpu: value }, limits, Date.now());
assert.deepEqual(tick(100), []);
assert.deepEqual(tick(10), []);
assert.deepEqual(tick(99), []);
assert.equal(tick(99)[0].recovery, false);
assert.deepEqual(tick(99), []);
assert.deepEqual(tick(85), []);
assert.equal(tick(87)[0].recovery, true);

const dir = await mkdtemp(path.join(os.tmpdir(), "jarvis-station-"));
const service = process.env.JARVIS_SERVICE;
const keyfile = path.join(dir, "example.key"),
  pack = path.join(dir, "plugin.json");
const fingerprint = execFileSync(process.execPath, ["scripts/sign-plugin.mjs", "keygen", keyfile], {
  encoding: "utf8",
})
  .trim()
  .split(" ")[1];
const children = [];
async function launch(env, worker = false) {
  const child = spawn(
    service || python,
    [...(service ? [] : ["-m", "backend.main"]), ...(worker ? ["--worker"] : []), "--port", "0"],
    {
      env: {
        ...Object.fromEntries(
          Object.entries(process.env).filter(([k]) => !/^JARVIS_|_API_KEY$/i.test(k)),
        ),
        ...env,
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  children.push(child);
  for await (const line of createInterface({ input: child.stdout })) {
    if (line.startsWith("READY ")) return line.slice(6);
  }
  throw Error("Could not start service.");
}
let browser;
try {
  const nodes = {},
    tokens = {};
  for (const name of ["EAST", "WEST"]) {
    const token = randomBytes(32).toString("hex");
    tokens["JARVIS_WORKER_" + name + "_TOKEN"] = token;
    nodes[name] = await launch(
      {
        JARVIS_WORKER_TOKEN: token,
        JARVIS_WORKER_DATA: path.join(dir, name),
        JARVIS_WORKER_PUBLISHERS: fingerprint,
      },
      true,
    );
  }
  const url = await launch({
    JARVIS_DATA: dir,
    JARVIS_PRIVATE_ONLY: "1",
    JARVIS_PRIVATE_RUNTIME: python,
    JARVIS_PRIVATE_ARGS: JSON.stringify(["-u", path.resolve("tests/runtime_fixture.py")]),
    JARVIS_WORKERS: JSON.stringify(nodes),
    ...tokens,
  });
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM ||
      (windows
        ? path.join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe")
        : "/usr/bin/chromium"),
    args: ["--disable-webgl"],
  });
  const page = await browser.newPage({
    viewport: { width: 1500, height: 900 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 200));
  });
  const panel = page.getByRole("dialog");
  const b = (name, root = panel) => root.getByRole("button", { name, exact: true }).first();
  const click = (name) => b(name).click();
  const open = async (name) => {
    await b(name, page).click();
    await panel.waitFor();
  };
  const close = () => click("Close panel");
  const fill = (label, s) => panel.getByLabel(label, { exact: true }).fill(s);
  const shot = async (name) => {
    if (process.env.SHOTS) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(process.env.SHOTS, "Jarvis-" + name + ".png") });
    }
  };
  await page.goto(url);
  const memory = async () => {
    await open("Memory");
    await click("Encrypted memory");
  };
  await memory();
  const pass = "A sample password only";
  await fill("Vault passphrase", pass);
  await click("Create vault");
  await click("Add memory");
  await fill("Title", "Release checklist");
  await fill("Tags", "deployment");
  await fill("Memory text", "Verify package checksums before publishing.");
  await click("Save memory");
  await panel.locator(".rows").getByText("Release checklist").waitFor();
  await fill("Search memory", "ship");
  await panel.locator(".rows").getByText("Release checklist").waitFor();
  await fill("Search memory", "");
  await click("Graph");
  await shot("vault");
  const download = page.waitForEvent("download");
  await click("Encrypted backup");
  const file = await download;
  const backup = await readFile(await file.path(), "utf8");
  assert(!backup.includes("checklist"));
  assert(!(await readFile(path.join(dir, "jarvis.db"))).includes(Buffer.from("Release checklist")));
  await click("Lock vault");
  await fill("Vault passphrase", "incorrect password");
  await click("Unlock vault");
  await panel.getByRole("alert").waitFor();
  await fill("Vault passphrase", pass);
  await click("Unlock vault");
  await panel.locator(".rows").getByText("Release checklist").waitFor();
  await panel.getByLabel(/Recall matching/).click();
  await page.waitForFunction(() => document.querySelectorAll(".bench input:checked").length === 1);
  await close();
  await page.keyboard.press("Control+k");
  await shot("launcher");
  await fill("Find tool", "deadline");
  await page.keyboard.press("Enter");
  await fill("Task name", "Verify signatures");
  await click("Add task");
  await panel.getByLabel("Status of Verify signatures").selectOption("Active");
  await fill("Task name", "Publish developer guide");
  await click("Add task");
  await panel.getByLabel("Status of Publish developer guide").waitFor();
  await shot("board");
  await close();
  await open("Web Search");
  await panel.getByText(/disabled in private-only mode/).waitFor();
  await close();
  await open("Research");
  await fill("Source title or URL", "Desktop distribution guide");
  await fill(
    "Review source text",
    "Check the signature before installation. Keep signed manifests for every release.",
  );
  await click("Save to encrypted memory");
  await panel.getByText(/Saved source/).waitFor();
  await fill("Find evidence", "signature");
  await shot("research");
  await close();
  await open("AI providers");
  await click("Inference lab");
  await fill("Compare with", "variant-2");
  await panel.getByLabel("Request sampling options").check();
  await shot("lab");
  await click("Benchmark 2 requests");
  await panel.getByText("2 of 2 complete").waitFor();
  assert.equal(await panel.getByText(/options confirmed/).count(), 2);
  await click("Back to private runtime");
  await fill("AI prompt", "ship");
  await click("Send to Private runtime");
  await panel
    .locator(".exchange")
    .getByText(/Verify package checksums/)
    .waitFor();
  await close();
  await page.reload();
  await memory();
  await b("Unlock vault").waitFor();
  await close();
  console.log(
    "PASS encrypted memory, concept search, archive isolation, private recall and lock on reload",
  );
  await open("Builder");
  await fill("Project name", "Orbit");
  await click("Create project");
  await panel.locator(".monaco-editor").first().waitFor();
  await shot("editor");
  await panel.locator(".monaco-editor .view-lines").first().click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("<!-- Draft -->");
  await click("Save");
  await click("Confirm save");
  await panel.getByText("Saved index.html").waitFor();
  await panel.getByLabel("Restore checkpoint").selectOption({ index: 1 });
  await panel.getByText("Review checkpoint before saving.").waitFor();
  await click("Confirm save");
  await panel.getByText("Saved index.html").waitFor();
  await click("Preview");
  await panel.frameLocator("iframe").getByText("Mission control").waitFor();
  await panel.getByText("Developer tools", { exact: true }).click();
  await click("Run SQL");
  await panel
    .locator("pre")
    .filter({ hasText: /Jarvis SQL/ })
    .waitFor();
  await close();
  console.log("PASS Monaco project, diff, checkpoint, restoration and sandbox preview");
  await open("Mission control");
  await fill("Mission objective", "Check a sample function");
  await shot("missions");
  await click("Start 5 requests · private");
  await panel.getByText("Engineering · done").first().waitFor();
  assert.equal(await panel.locator("details").count(), 5);
  await close();
  console.log("PASS multi-stage private mission");
  await open("Custom Workflows");
  await click("Morning template");
  await click("Save workflow");
  await click("Visual automation");
  await click("Add node");
  await click("Add node");
  await panel.getByLabel("Parallel with previous").check();
  await click("Simulate");
  await panel.getByText(/Simulation complete/).waitFor();
  await click("Run automation");
  await panel.getByText(/· Completed/).waitFor();
  await click("Save automation");
  await panel.getByText("Saved automation", { exact: true }).waitFor();
  await shot("pipeline");
  await close();
  console.log("PASS visual workflow, simulation and parallel execution");
  await open("System Control");
  await click("Infrastructure");
  await panel.getByLabel("Filter processes").waitFor();
  await shot("infrastructure");
  await close();
  execFileSync(process.execPath, [
    "scripts/sign-plugin.mjs",
    "sign",
    keyfile,
    "examples/checklists.json",
    pack,
  ]);
  await open("System Control");
  await click("Plugins");
  await panel.getByLabel("Inspect a signed pack").setInputFiles(pack);
  await click("Trust key and install");
  await b("Disable").waitFor();
  await shot("plugins");
  await click("Disable");
  await b("Enable").waitFor();
  const executable = path.join(dir, "executable.json");
  execFileSync(process.execPath, [
    "scripts/sign-plugin.mjs",
    "sign",
    keyfile,
    "examples/uppercase.json",
    executable,
  ]);
  await panel.getByLabel("Inspect a signed pack").setInputFiles(executable);
  await click("Trust key and install");
  await fill("Plugin input", "Project Orbit");
  await click("Run locally");
  await panel.locator("pre").filter({ hasText: "PROJECT ORBIT" }).waitFor();
  await shot("executable");
  await close();
  console.log("PASS plugin review, installation and deactivation");
  const scene = page.getByLabel("Hologram view");
  await scene.selectOption("Queries");
  await page.getByLabel(/Queries constellation/).press("ArrowUp");
  await shot("constellation");
  await scene.selectOption("Missions");
  await page.getByLabel(/Missions constellation/).waitFor();
  await scene.selectOption("Earth");
  await page.locator(".earth[data-longitude]").waitFor();
  await open("Logs");
  await click("Privacy and activity");
  await panel.getByLabel("Filter activity").fill("plugins");
  await panel.getByText("plugins/install", { exact: true }).first().waitFor();
  await shot("activity");
  await click("Clear session activity");
  await panel.getByText(/0 events/).waitFor();
  await close();
  await open("System Control");
  await click("Alerts");
  await panel.getByLabel("Enable monitoring").check();
  await click("Save alerts");
  await panel.getByText(/Saved alert settings/).waitFor();
  await shot("alerts");
  await click("Snooze one hour");
  await click("Resume now");
  await close();
  await open("System Control");
  await click("Workers and deployment");
  for (const name of Object.keys(nodes)) await panel.getByLabel("Use worker " + name).check();
  await click("Check workers");
  await panel
    .getByText(/Online ·/)
    .first()
    .waitFor();
  await click("Review deployment");
  await panel.getByLabel("Automatically publish future changes").check();
  await click("Publish and enable automation");
  await panel.getByText(/Published and verified/).waitFor();
  await shot("deployment");
  const inspect = async (name) => {
    const response = await fetch(nodes[name] + "/sites/Orbit/index.html");
    assert.equal(response.status, 200);
    return response.text();
  };
  for (const name of Object.keys(nodes)) assert.match(await inspect(name), /Mission control/);
  const savePath = path.join(dir, "projects/Orbit/index.html");
  await writeFile(savePath, "<h1>Autonomous update</h1>");
  const deadline = Date.now() + 25000;
  while (!/Autonomous update/.test(await inspect("WEST")) && Date.now() < deadline)
    await page.waitForTimeout(500);
  for (const name of Object.keys(nodes)) assert.match(await inspect(name), /Autonomous update/);
  await click("Pause automation");
  await panel.getByText(/Automatic publishing paused/).waitFor();
  page.once("dialog", (d) => d.accept());
  await click("Roll back release");
  await panel.getByText(/Rolled back/).waitFor();
  for (const name of Object.keys(nodes)) assert.match(await inspect(name), /Mission control/);
  await click("Plugin batch");
  await fill("Batch input", "hello east\nhello west\nhello again");
  await click("Send 3 jobs to 2 workers");
  await panel.getByText("Batch finished").waitFor();
  await panel.getByText("HELLO EAST", { exact: true }).waitFor();
  await panel.getByText("HELLO WEST", { exact: true }).waitFor();
  await panel.getByText("HELLO AGAIN", { exact: true }).waitFor();
  assert.deepEqual(await panel.locator("pre").allTextContents(), [
    "HELLO EAST",
    "HELLO WEST",
    "HELLO AGAIN",
  ]);
  await shot("batch");
  await close();
  console.log(
    "PASS autonomous publishing, rollback and signed transform batch on two independent workers",
  );

  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  for (const child of children.reverse())
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
  await rm(dir, { recursive: true, force: true });
}

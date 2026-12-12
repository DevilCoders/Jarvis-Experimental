# Developer guide

[Install a release](../README.md#downloads) · [Service and provider API](API.md) · [Private runtime](PRIVATE_RUNTIME.md) · [Gallery](GALLERY.md) · [Change log](PROGRESS.md)

Linux x64 is the primary target. Windows x64 builds natively on Windows. The desktop app has three parts. Electron owns the window and permissions. React owns presentation, command dispatch and Web Audio. A Python service handles configuration, inference, speech and host metrics.

## Set up a checkout

Use Git, Node.js 24 with npm, Python 3.12 x64 with venv and pip, and a graphical desktop. The first install needs npm, PyPI, Maven Central and Electron's GitHub downloads. The browser tests use an installed Chromium or Google Chrome. The application bundles Electron separately.

```bash
git clone https://github.com/DevilCoders/Jarvis-Experimental.git
cd Jarvis-Experimental
bash scripts/install.sh
npm start
```

On Windows clone the same repository, open PowerShell in its root and ensure `python` selects 64-bit Python 3.12. Use a shell configured to permit your reviewed local scripts.

```powershell
.\scripts\install.ps1
npm.cmd start
```

Both installers create `.venv`, install [requirements.txt](../requirements.txt), verify the US English speech archive, run `npm ci`, populate the Electron cache and build the frontend. The speech downloader checks the pinned SHA-256 before extraction and has a Maven Central mirror for temporary repository errors. Node packages use [package-lock.json](../package-lock.json). Use `npm ci` to restore that dependency tree.

### Edit and run

- **UI** — `npm run build` runs TypeScript checks and Vite, replacing `dist/`. Reload the development page or relaunch Electron after changes. There is no separate Vite dev server in the normal desktop flow.
- **Service** — `npm run serve` starts the built app on `http://127.0.0.1:3210/`. Restart it after editing Python. To isolate experiments on Linux use `JARVIS_DATA="$(mktemp -d)" npm run serve`. In PowerShell set `$env:JARVIS_DATA` to a fresh directory first.
- **Desktop** — `npm start` runs Electron against the current checkout and its own per-user profile. Escape exits fullscreen. Verify microphone permission, window controls and browser confirmation here. Keep the Chromium sandbox enabled.
- **Private workspace** — `npm run private:init` creates an ignored `private-ai/` directory, a local configuration file, a weights directory and a [bridge with two TODOs](../examples/private_bridge.py). `npm run start:private` uses [the launcher](../scripts/private_ai.py) to validate the local paths and lock provider routing before Electron starts. See [Connect your engine](PRIVATE_RUNTIME.md#connect-your-engine).
- **AI** — no provider account is needed for development or tests. Use the [local runtime protocol](PRIVATE_RUNTIME.md) for private inference. Set provider environment variables only for the process that needs them. Never put secrets into `VITE_*`, package metadata, CI fixtures or screenshots.

## Source map

| Location | Responsibility |
| --- | --- |
| [desktop/main.cjs](../desktop/main.cjs), [preload.cjs](../desktop/preload.cjs) | Start service, create the isolated window, validate IPC sender, mediate microphone and external browser access. |
| [frontend/src/main.tsx](../frontend/src/main.tsx) | App state, dashboard, quick commands, speech lifecycle, actions, schedules and dialogs. |
| [panels](../frontend/src/panels) | Tools contains settings, calculator, memory, query editor and backups. Workflows handles schedules and step order. AIStudio owns provider forms, direct conversations and cancellation. |
| [services/api.ts](../frontend/src/services/api.ts), [audio.ts](../frontend/src/services/audio.ts) | Typed service contracts, reconnect behavior, audio capture, speech detection, playback and meters. |
| [visuals](../frontend/src/visuals), [style.css](../frontend/src/style.css) | Globe, great-circle routes, waveform, SVG overlays, glass panels and responsive layout. |
| [backend/main.py](../backend/main.py) | Loopback binding, lifespan, HTTP guards, route validation, provider dispatch and live metrics socket. |
| [store.py](../backend/store.py), [workflows.py](../backend/workflows.py), [defaults.json](../backend/defaults.json) | Persisted rules, validation, schedule slot claims, read-only composition and initial commands. |
| [providers](../backend/providers) | Rule matching, AI preferences and credential resolution, HTTP adapters and the private process manager. |
| [speech](../backend/speech), [system.py](../backend/system.py) | Vosk, pronunciation aliases, eSpeak NG, allowlisted action identifiers, host metrics and template variables. |
| [scripts](../scripts), [release workflow](../.github/workflows/release.yml) | Platform setup, speech asset verification, frozen Python service, desktop installers, signatures and GitHub releases. |

## Startup and trust boundaries

1. Electron chooses `.venv` Python for development or `resources/service/service[.exe]` in a distribution. It passes a random per-launch 32-byte session token and the profile directory to the child, then requests port 0.
2. Python binds an IPv4 loopback socket before advertising the port. It creates or opens SQLite, initializes the provider hub and speech components, and writes `READY http://127.0.0.1:<port>` to stdout. Log extra startup diagnostics to stderr and keep this line stable.
3. Electron loads the exact origin. The preload bridge exposes minimize, fullscreen, close and a confirmation for the fixed browser destination. The renderer is sandboxed with context isolation and no Node integration. Window creation and navigation are restricted. Desktop API calls receive a session header from Electron.
4. The renderer reads `/api/init`, installs settings on the audio bus and opens the telemetry socket. It requests a fresh sample every two seconds. A disconnect cancels pending console output, enters OFFLINE and retries initialization after 2.5 seconds. The desktop process reports an unexpected service exit.
5. The backend checks Host, Origin and request headers. CSP restricts normal page connections to the local service. Provider networking happens in Python. The standalone development server lacks the desktop token by default. Keep it private to the development machine.

See [Workbench implementation and operation](WORKBENCH.md) for the editor, encrypted vault, terminal, task board, role orchestration, evaluation, monitoring and extension APIs. The renderer uses [signals.ts](../frontend/src/services/signals.ts) for sample counting and [Constellation.tsx](../frontend/src/visuals/Constellation.tsx) for graph projection.

### Worker and plugin architecture

[Operations](OPERATIONS.md) documents the separate worker process, authenticated control API, release checks, rollback rules, publisher trust and bounded WebAssembly ABI. The coordinator stores the latest deployment per site in `deployments.db`. The external worker keeps staged content and active pointers in its own `releases.db`. Neither database is a query backup. Keep worker data outside the repository.

## Command pipeline

```mermaid
flowchart TD
  A[Typed command or local transcript] --> B{Workflow trigger?}
  B -->|Yes| C[Compose read-only reply]
  B -->|No| D{Enabled query matches?}
  D -->|Yes| E[Expand template and validate action]
  D -->|No| P{Enabled signed phrase matches?}
  P -->|Yes| R[Fixed plugin text]
  P -->|No| F{Source opted in and provider current?}
  F -->|No| G[Local fallback]
  F -->|Yes| H[Selected AI provider]
  I[Direct AI panel] --> H
  H -->|Success| J[Text only]
  H -->|Console error| G
  H -->|Panel error| K[Show error and retain draft]
```

### Matching and actions

Normalization case-folds, removes apostrophes, extracts word tokens and collapses whitespace. Workflows use `run <normalized name>` with an optional leading Jarvis. For each enabled rule, compare each pattern. Exact text scores 1, an optional Jarvis address scores 0.99, keyword containment scores 0.9 and fuzzy mode uses SequenceMatcher with a minimum ratio of 0.8. The highest tuple of priority, score and original phrase length wins. Equal tuples preserve list order. A random response is expanded against fresh time and sensor variables.

Only registered query actions in [system.py](../backend/system.py) reach the renderer switch. They cover system information, calculator, browser confirmation, query management, settings, history, clearing with confirmation, sleep, wake and stop. No query or provider can control the native terminal. Query testing displays the proposed action without dispatching it. Code and Debug provide text. Users can explicitly select a mission code block in Builder or start a terminal after desktop approval.

### AI dispatch and privacy

`AIHub` owns validated profiles, the active provider and a dictionary of temporary credentials. The backend resolves a session key first, then a provider-specific environment variable. It drops a session key when the endpoint changes. The UI clears the password field on selection changes and successful saves. Custom API environment keys are scoped to one exact URL. No private executable path or argument list comes from the renderer.

The default console route is local. Main-console requests carry the provider ID and input source. An explicitly enabled fallback sends only the unmatched prompt to that provider. A changed selection during matching prevents automatic dispatch. The query tester, shortcut buttons, manual workflow runs and scheduled briefings remain local. AIStudio sends explicit requests with up to six past messages. It retains up to 20 messages in the current panel and resets the conversation on task or provider changes. Both AI paths return plain text, with no action. Never relay provider-supplied tool or action fields to the local action dispatcher.

The service races inference against client disconnect. A cancelled HTTP request drops the local connection. A failed or cancelled private request discards the child to prevent stale output. The private process uses a lock, a restricted environment, no shell and line-delimited JSON. The service never loads the model. See [the full protocol](PRIVATE_RUNTIME.md) and [HTTP contracts](API.md). Treat the runtime as trusted code with normal user permissions.

## Persistence and compatibility

Desktop profiles use Electron `userData/config/jarvis.db`. Standalone service profiles use `JARVIS_DATA/jarvis.db` or `.data/jarvis.db`. The microphone approval marker sits under desktop userData. Shut down the app before copying the database or removing the marker. Configuration tables and project checkpoints are plaintext. Vault records are encrypted before storage. Avoid storing secrets in responses, profiles or URLs.

| Table | Contents | Backup behavior |
| --- | --- | --- |
| `config` | One validated JSON document containing rules, settings, pipelines and workflows | Backup includes this document. Export JSON includes the rules array alone. |
| `vault` | AES-GCM envelope with revision | Separate encrypted backup. Keep the passphrase. |
| `plugins` | Signed envelopes, publisher pins and enabled flags | Reinstall from verified packs on a new profile. |
| `schedule` | Workflow ID and last claimed local minute | Kept outside imports, preventing a second claim on restart. |
| `ai` | Active provider, routing and model profiles | Separate from query exports and restores. Session keys exist in process memory only. |

On first launch the service seeds default rules with INSERT OR IGNORE. An upgrade leaves existing queries in place. A rules-only import replaces the rules array and retains current settings and workflows. A full backup restores the complete config after confirmation. The server validates all cross-references before writing. UI imports accept JSON up to 4 MB. The main console keeps up to 100 turns and 100 state events in memory. An unlocked vault can optionally archive conversations. Builder saves files under the profile’s projects folder and previous versions in a separate checkpoints.db.

When adding a stored field, supply a backward-compatible default and exercise an old backup in a temporary profile. For a breaking schema change add an explicit migration, preserve the original until validation succeeds and test a second startup. Do not silently reseed an existing profile.

### Workflow scheduling

Each workflow contains one to eight existing rule IDs and a unique spoken trigger. Only text replies and the system-information rule are eligible. No actions are run. The maximum combined template length is 1,200 characters including separator allowance. Disabling a step makes the workflow unavailable until that step is enabled. Removing a referenced rule or assigning an incompatible action fails validation.

The renderer checks schedules at startup and every five seconds when there are active schedules. It checks day and minute, connectivity, idle state, calibration and sleep. Python rechecks due time in the host's local timezone and claims one slot with SQLite BEGIN IMMEDIATE and a conditional upsert. Manual runs ignore the schedule pause. A claim happens before playback, so an interrupted delivery can consume the slot. There is no background daemon or catch-up after a missed minute.

## Audio and visual pipeline

- [capture.js](../frontend/public/capture.js) buffers 512 mono samples per worklet message at 16 kHz, about 32 ms. AudioBus applies gain, checks RMS and retains up to seven pre-roll frames. Two loud frames open the gate. Configured silence or 625 frames ends an utterance, which is clipped and encoded as PCM16. Calibration measures 64 frames, uses the sorted level at index 57 with a 2.2 multiplier, rounds up and enforces a minimum of 0.006.
- Vosk lazily loads the selected local language. Small lookahead graphs can use an enabled-command vocabulary with up to 1,500 phrases. English aliases handle digits and selected initials. Explicit commands win. Unknown words and ambiguous generated aliases are excluded. The decoder considers near-tied full-command candidates and otherwise uses free transcription. Add compatible models to `.cache/assets/model-<language>` for development. The packaged build includes only the pinned English speech archive.
- eSpeak NG uses a process-wide lock, a synchronous callback and UTF-8 plain text to build WAV in memory. The renderer decodes, meters and plays it. A console answer longer than 1,500 characters is spoken in abbreviated form. Memory holds the full reply. During playback only stop phrases can interrupt. A short holdoff reduces echo. Speech accuracy still depends on hardware and room conditions.
- The main lifecycle is INITIALIZING → LISTENING or STANDBY → USER_SPEAKING for voice → PROCESSING → optional EXECUTING → RESPONDING → optional SPEAKING → idle. Generation counters and abort signals invalidate stale results. ERROR and OFFLINE provide recovery paths. The waveform reads analyser data during real input or playback.
- The globe builds a local texture from Natural Earth via world-atlas and topojson-client. Three.js uses a sphere, orthographic camera and shader. A Canvas fallback shares orientation and map data. The city table and great-circle connections are illustrative. Drag and arrow keys change yaw or pitch, Space pauses, Home resets, and reduced motion pauses initial rotation. Keep projection and pointer hit-testing synchronized in both renderers.

## Tests

Run the build first. Use an isolated profile and synthetic text. No paid keys, personal checkpoints or external inference services are required.

| Command | Coverage |
| --- | --- |
| `npm test` | Python matching, validation, storage, workflow scheduling, microphone transcription from synthesized WAV, provider protocols, private process errors, adapter framing and signing. |
| `npm run test:ui` | Temporary service, simulated microphone, speech interruption, calibration, sleep/wake, query editing and restore, restart, workflow scheduling, calculator and layout. |
| `npm run test:ai` | Browser plus loopback HTTP listener and a real private fixture process. Exercises session credentials, history, cancellation, recovery, local precedence and private lock after restart. |
| `npm run test:station` | Node 24, Chromium and private fixture. Checks the vault, graphs, tasks, research, plugins, profile experiments, project edits, rollback, automation, missions, privacy, alerts, two independent worker processes, live site checks, rollback and distributed WebAssembly transforms. |
| `npm run test:desktop` | Isolated Electron profile, sandbox, microphone permission paths, service startup, a typed query and an approved PTY echo. Uses a simulated device and headless Linux window. |
| `npm run test:globe` | Start `npm run serve` separately. Uses WebGL2-capable Chromium to test both projections, focus, motion, red pulses and city labeling. |
| `.\tests\windows.ps1` | On a disposable Windows machine after packaging, checks portable signatures, UI, providers, silent setup, installed desktop and uninstall. Avoid using an existing installation. |

Set `CHROMIUM` to a browser executable if the default is unavailable. `JARVIS_SERVICE` selects a packaged backend in the UI and provider suites. `JARVIS_BINARY` selects a packaged Electron executable for the desktop test. `JARVIS_URL` overrides the globe test origin. Mock HTTP tests validate payloads and parsing. Actual provider availability, billing, model access, private engine behavior and real microphone acoustics require separate verification.

### Reproduce the gallery

Run in Bash from the checkout. Screenshots use temporary profiles. Review all captures before committing.

```bash
mkdir -p .cache/shots/sections .cache/shots/workbench
SHOTS="$PWD/.cache/shots" npm run test:ui
SHOTS="$PWD/.cache/shots/sections" npm run test:ai
SHOTS="$PWD/.cache/shots/workbench" npm run test:station
SHOTS="$PWD/.cache/shots/workbench" npm run test:desktop
```

Use the section filenames unchanged. The six top-level `test:ui` captures map from ready, speech, queries, calibration, workflow and schedule to Jarvis-listening, Jarvis-speaking, Jarvis-queries, Jarvis-calibration, Jarvis-automation and Jarvis-schedule respectively. Keep the PNG extension. [Gallery](GALLERY.md) lists the available screens.

## Packaging and releases

1. Close the app. Run `npm run package` on Linux x64 with OpenSSL 3 or `npm.cmd run package` on Windows x64 with Inno Setup 6 and Windows SDK SignTool. Each build checks types, compiles the UI and uses a fresh staging directory containing three desktop scripts, the native x64 PTY dependency for the current host and minimal metadata.
2. [package.mjs](../scripts/package.mjs) verifies and extracts only the pinned speech files into a separate directory. PyInstaller includes the platform library located by Wasmtime, then collects Vosk, eSpeak NG, WebSockets, compiled UI, default queries and the English speech assets. Electron Packager copies this frozen service alongside the shell. Keep personal files in the ignored `private-ai/` folder at the project root. Keep copies out of caches, frontend assets and build outputs. The archive validator rejects entries under `private-ai/`.
3. [distribute.py](../scripts/distribute.py) verifies the package version, entrypoints, speech files and archives, then writes SHA256SUMS. Linux creates `release/Jarvis-linux-x64.tar.gz` with a detached signature. Windows creates `release/Jarvis-windows-x64.zip` and `release/Jarvis-Setup-x64.exe` with detached signatures. SignTool embeds Authenticode signatures in the app, service, installer and uninstaller.
4. Each platform generates a fresh self-signed RSA-3072 key, uses SHA-256 and publishes a PEM certificate. The Linux key passes through a pipe. Windows creates a non-exportable key in the current user store and removes it in a finally block. There is no timestamp service or trust-store installation. [Verify fingerprints and signatures](../README.md#verify-a-self-signed-download) independently.
5. Code pushes to master and manual workflow dispatches run both native packaging jobs. README and docs-only changes skip branch builds. For a release, update package.json and its lockfile together, review tracked paths with `git ls-files` and verify the build. A pushed tag matching the version, such as `v2.1.0`, triggers both jobs and a draft upload. The workflow rechecks checksums, certificates and detached signatures before uploading. Git archive omits `private-ai/` via `.gitattributes`. Confirm `git ls-files -- private-ai` prints nothing before any push. Git ignore and archive rules cannot stop an explicit force-add from placing private files in Git history.
6. Review the draft, compare certificate fingerprints, publish release notes with exact download links and check each public asset. CI artifacts expire after seven days. Use GitHub Releases for permanent distribution. Review dependency licenses, including eSpeak NG, Chromium, Vosk, fonts and map data, before redistribution.

## Extension checklist and troubleshooting

- **New local command** — add a rule through Query Management for a single profile. For a shipped default update [defaults.json](../backend/defaults.json) and test its aliases. For a new action also update the backend allowlist and renderer switch, define its confirmation flow and test prohibited workflow use. Preserve existing profiles.
- **New network provider** — extend the provider type, fixed endpoint and credential mapping, request builder, text extractor, TypeScript profiles and panel. Test a valid response, missing key, invalid endpoint, cancellation, a redirect and a malformed payload. Respect private-only mode. Avoid automatic cross-provider retry.
- **New private engine** — implement the [versioned local process protocol](PRIVATE_RUNTIME.md) in the external runtime. No application fork or credentials are required.
- **Blank UI or reconnect loop** — rebuild, check for the READY line and use the exact advertised host. Check the browser console for missing assets. A desktop session rejects requests lacking the injected header.
- **No voice** — check microphone permission, selected language, model directory, volume and speaking settings. Recalibrate while idle. Check eSpeak shared libraries and the Windows Visual C++ x64 runtime if synthesis is unavailable.
- **Provider unavailable** — confirm the saved selection, model access, credential source and routing. A custom URL change clears the session key. Test a private child directly with the sample JSON and inspect startup time, permissions, encoding and output flushing. Never post raw prompts, keys, private paths or weights in bug reports.

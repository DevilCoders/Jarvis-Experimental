# J.A.R.V.I.S. Experimental

A desktop assistant for **Linux x64** and **Windows x64**. Use voice commands, editable queries, system metrics and daily briefings offline. For AI conversations, code generation or debugging, choose **Codex**, **Claude**, **Ollama**, a **Custom API** or **your own local runtime**.

**Saved queries stay in place.** A new installation uses local rules and workflows. AI routing starts off. Your own model can run through [private local pipes](docs/PRIVATE_RUNTIME.md), with every network AI provider locked. J.A.R.V.I.S. never needs a copy of your weights.

![Listening with the interactive Earth, live metrics and command console](docs/screenshots/Jarvis-listening.png)

[Downloads](#downloads) · [Connect AI](#connect-ai) · [Private runtime](docs/PRIVATE_RUNTIME.md) · [Queries](#program-the-assistant) · [Workflows](#custom-workflows-and-automation) · [Workbench](docs/WORKBENCH.md) · [45 screenshots](docs/GALLERY.md) · [Developer guide](docs/DEVELOPMENT.md) · [API](docs/API.md) · [Progress](docs/PROGRESS.md)

## Using v2.1.0

**Private AI uses only your own inference executable.** You can add it later. Set `JARVIS_PRIVATE_ONLY=1` to reserve this mode before you have a runtime. Setting `JARVIS_PRIVATE_RUNTIME` at startup automatically locks AI requests to that executable, even when the path is invalid. No Ollama request, discovery, import or fallback is part of private inference. Standard profiles remain available separately when launched without private settings.

[Deployment and worker setup](docs/OPERATIONS.md) · [Executable plugin development](docs/OPERATIONS.md#author-a-plugin)

Press **Ctrl+K** or use the magnifying glass by the clock to find a tool. Try a complete local session with the [workbench guide](docs/WORKBENCH.md).

1. Open **Builder**, create a web or Python project, edit it and review the diff before saving. Restore a checkpoint, preview static HTML or export project text as a ZIP.
2. Open **Terminal** to approve a shell in that project. Git and build presets show their initial command. Project scripts run with your account permissions.
3. Create an encrypted vault under **Memory → Encrypted memory**. Track project deadlines on **Task board**. Search saved sources with **Research**, including text extracted by optional local OCR.
4. Save an AI profile to use **Mission control**. Each role sends a separate request to that same profile. Review code proposals in Builder. Use **Private runtime → Inference lab** to compare aliases locally.
5. Turn briefings into multi-step plans under **Custom Workflows → Visual automation**. Enable **Alerts** for sustained resource pressure. Switch the dashboard from Earth to a live query, memory or mission graph with the view menu.
6. Install a signed WebAssembly text tool under **Plugins**. Choose **Run locally** or distribute explicitly supplied text under **Deployments → Plugin batch**.
7. Register trusted workers. Use **Builder → Deploy site** to review selected web files and destinations, publish once or enable continuous deployment. Workers stage and verify each revision. Pause the watch or restore the previous release from **Deployments**.

![Verified deployment to two registered workers](docs/screenshots/workbench/Jarvis-deployment.png)

[![Find tools by name or purpose](docs/screenshots/workbench/Jarvis-launcher.png)](docs/WORKBENCH.md)

## Downloads

[Linux x64 archive](https://github.com/DevilCoders/Jarvis-Experimental/releases/latest/download/Jarvis-linux-x64.tar.gz) · [Windows x64 installer](https://github.com/DevilCoders/Jarvis-Experimental/releases/latest/download/Jarvis-Setup-x64.exe) · [Windows x64 portable ZIP](https://github.com/DevilCoders/Jarvis-Experimental/releases/latest/download/Jarvis-windows-x64.zip) · [SHA-256 checksums](https://github.com/DevilCoders/Jarvis-Experimental/releases/latest/download/SHA256SUMS)

[Latest release and signatures](https://github.com/DevilCoders/Jarvis-Experimental/releases/latest) · [Complete source ZIP from master](https://github.com/DevilCoders/Jarvis-Experimental/archive/refs/heads/master.zip)

Linux x64 is the primary target. Windows x64 is also supported. Both builds include the Python service, English speech model, and voice engine. No separate Python or Node installation is needed to run a packaged build.

### Linux x64

Download `Jarvis-linux-x64.tar.gz` and `SHA256SUMS` from the same [release](https://github.com/DevilCoders/Jarvis-Experimental/releases). [Verify the signature](#verify-a-self-signed-download) before extracting.

```bash
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf Jarvis-linux-x64.tar.gz
./Jarvis-linux-x64/Jarvis
```

Check that the archive reports `OK` before extracting. Keep the whole extracted folder together. The app runs on your desktop and requires a Linux graphical session.

### Windows x64

Choose one option from [Releases](https://github.com/DevilCoders/Jarvis-Experimental/releases).

- **Jarvis-Setup-x64.exe** installs for the current user, adds a Start menu entry and supports removal in Windows Settings → Apps. Close any running copy before upgrading. Uninstalling preserves the profile.
- **Jarvis-windows-x64.zip** is a portable application folder. Extract the complete ZIP first, then open `Jarvis-win32-x64\Jarvis.exe`. The app uses the same per-user profile as the installer.

The installer, uninstaller, Jarvis.exe and the local service carry self-signed Authenticode signatures. Windows may still show an unknown publisher or SmartScreen warning. [Verify the download](#verify-a-self-signed-download) before launching. If required for speech, install Microsoft's [Visual C++ x64 runtime](https://aka.ms/vs/17/release/vc_redist.x64.exe). Allow microphone access for desktop applications in Windows privacy settings.

## Verify a self-signed download

Starting with v0.3.1, download the **package**, the matching **.sig** file and **Jarvis-linux.pem** or **Jarvis-windows.pem** from the same release. Each platform gets a new certificate per build. A self-signature verifies integrity against a particular key. It cannot establish the publisher's identity on its own. Compare the certificate's SHA-256 fingerprint with a copy you trust, ideally from a separate channel. Never add these certificates to the system trust store.

**Linux** — In Bash, print the certificate fingerprint and compare it with the Linux fingerprint for this release. Stop if it differs.

```bash
openssl x509 -in Jarvis-linux.pem -noout -fingerprint -sha256
```

Verify the archive and look for `Verified OK` before extracting.

```bash
openssl dgst -sha256 -verify <(openssl x509 -in Jarvis-linux.pem -noout -pubkey) \
  -signature Jarvis-linux-x64.tar.gz.sig Jarvis-linux-x64.tar.gz
```

**Windows** — Save [verify-windows.ps1](scripts/verify-windows.ps1) alongside the three files. In PowerShell, replace the placeholder with the Windows certificate fingerprint as 64 hex digits without colons. Substitute the ZIP filename for a portable download.

```powershell
.\verify-windows.ps1 -File .\Jarvis-Setup-x64.exe -Fingerprint '<trusted SHA-256 fingerprint>'
```

The script checks the fingerprint and the detached signature without installing the certificate. Stop if either check fails. For an additional file checksum, compare `Get-FileHash .\Jarvis-Setup-x64.exe` with `SHA256SUMS`.

## Connect AI

1. For a standard session, open **AI providers** on the left. Choose a provider and confirm the model ID. Available models depend on your account or local runtime. You can edit the default IDs.
2. Enter a key in the masked field if required, or set the corresponding environment variable before launching the app. A key entered in the UI lasts for this backend session only. Choose **Save provider** to activate the profile. The green dot marks the saved selection.
3. **Test connection** sends one real short request. Hosted requests can incur charges. Use **Ask**, **Code** or **Debug** and click **Send** or press Ctrl+Enter. **Stop** cancels the local wait. A remote provider may already have processed the prompt.
4. Keep **Unmatched requests → Local fallback** for manual use. Opt into unmatched typed prompts if desired. The third option also permits unmatched voice transcripts. Raw audio stays local. The subtitle on the main dashboard shows automatic routing when enabled.

| Selection | Setup | Destination |
| --- | --- | --- |
| [Codex](docs/screenshots/sections/Jarvis-codex.png) | `OPENAI_API_KEY` or session key, default `gpt-5.3-codex` | OpenAI Responses API with `store: false` |
| [Claude](docs/screenshots/sections/Jarvis-claude.png) | `ANTHROPIC_API_KEY` or session key, default `claude-sonnet-4-6` | Anthropic Messages API |
| [Ollama](docs/screenshots/sections/Jarvis-ollama.png) | Local server with an installed model or **Ollama Cloud** with `OLLAMA_API_KEY` or session key | Loopback port 11434 or ollama.com. **Find installed models** checks the local server. Local Ollama can still use remote models. |
| [Custom API](docs/screenshots/sections/Jarvis-custom.png) | Full endpoint URL and optional session key. Environment credentials require both `JARVIS_CUSTOM_URL` and `JARVIS_CUSTOM_API_KEY`. | Your HTTPS or loopback HTTP endpoint via [Chat Completions or simple JSON](docs/API.md#custom-api-formats) |
| [Private runtime](docs/PRIVATE_RUNTIME.md) | `JARVIS_PRIVATE_RUNTIME` set to an absolute executable path, plus optional arguments | Local stdin and stdout only. Your own engine loads the weights. |

![AI providers panel with model, session key, routing and chat controls](docs/screenshots/sections/Jarvis-providers.png)

### Add your own inference and weights later

On your own computer, use a checkout with cloud sync disabled. After [source setup](docs/DEVELOPMENT.md#set-up-a-checkout) run `npm run private:init` once. Windows PowerShell users can use `npm.cmd` in place of `npm`.

1. Start with `npm run start:private`. You can leave inference unconfigured and use local queries now.
2. When ready, [verify the Git exclusions](docs/PRIVATE_RUNTIME.md#check-privacy-before-adding-real-files). Put your engine in `private-ai/runtime/` and weights in `private-ai/weights/` inside the project. Edit the two TODOs in the generated `private-ai/runtime/bridge.py` or use your own executable.
3. Set `entry` and `weights` in the local `private-ai/runtime.json`. Restart with `npm run start:private` and choose **AI providers → Private runtime → Test connection**.

Only the blank [template](examples/private_bridge.py) and [launcher](scripts/private_ai.py) are shared. Your local directory is ignored by Git and excluded from release archives. Avoid force-adding it, syncing the folder or sharing a ZIP of your working copy. See the [runtime and weights guide](docs/PRIVATE_RUNTIME.md) for examples, [packaged app setup](docs/PRIVATE_RUNTIME.md#launch-a-packaged-app) and network isolation.

![Private-only mode with network AI providers disabled](docs/screenshots/sections/Jarvis-private-only.png)

**Control what leaves your device.** In the main console, local workflows and queries win first. Only the unmatched prompt goes to the selected provider when enabled. The query tester, quick commands and scheduled briefings stay local. The AI panel sends directly, including up to three earlier exchanges from that conversation. Closing the panel or switching provider or task clears the panel conversation. AI replies cannot run commands, read your project or apply code changes. Review generated code before running it.

**Manage credentials.** Use **Forget session key on save** to clear an entered key. An environment key takes effect again if present. Restart without the variable to remove that source. Keys are excluded from SQLite and query backups. Never put secrets in model IDs or URLs. A provider can retain submitted text according to its own terms. See the [API guide](docs/API.md) for request formats and error handling.

## Build from source on Linux x86-64

Use a graphical session with a microphone and speakers for voice interaction. The tested toolchain is Python 3.12 with venv and pip, Node 24 with npm, and Debian 13. Install a system Chromium for the optional browser tests.

```bash
bash scripts/install.sh
npm start
```

Setup installs the locked Node dependencies, Electron, Python packages, and the US English Vosk speech model. It verifies the model archive against a pinned SHA-256 from Alpha Cephei's Maven release. The first install needs internet access to npm, PyPI, Maven Central and Electron's GitHub releases. Local queries, voice and workflows work offline. Hosted AI requires network access. Run the installer again to refresh dependencies. After frontend edits, use `npm run build` and relaunch.

Electron starts and stops its own loopback service on a dynamic port. Escape exits fullscreen. The window controls minimize, toggle fullscreen and quit. On Linux, Electron needs working Chromium sandbox support. Use a host that permits user namespaces or a distribution-supported Chromium sandbox configuration.

For local browser development, `npm run serve` starts the compiled UI and service on 127.0.0.1 port 3210. Use that exact host. It checks Host, Origin and a custom request header. Do not expose this service to a public network or an untrusted multi-user host. Other local processes can reach the same service. Desktop window controls are exclusive to Electron.

## Build from source on Windows x64

Use Python 3.12 x64 on PATH as `python`, Node.js 24 and PowerShell. Install Inno Setup 6 and the Windows SDK Signing Tools for Desktop Apps (SignTool) to build the installer. Run the following in a PowerShell session that permits local scripts.

```powershell
.\scripts\install.ps1
npm.cmd start
```

With the application closed, run `npm.cmd run package` to build the ZIP and installer in `release`. The optional Windows integration check `.\tests\windows.ps1` uses installed Chrome, runs the installed app against a temporary profile, and uninstalls the test copy. Run this check on an isolated test machine with no existing installation.

## First conversation

![A spoken response and the waveform](docs/screenshots/Jarvis-speaking.png)

1. Allow microphone access once. The desktop app remembers approval. Click the microphone to disconnect or reconnect for the session. A denied or missing device leaves keyboard input available.
2. Say “Jarvis, what time is it?” and then “Show system information.” Wait for each reply to finish. Say “Stop talking” to interrupt a longer answer. Playback suppresses other commands.
3. Say “Jarvis, go to sleep” and “Jarvis, wake up” to pause and resume. Sleep keeps the mic open for wake detection. Muting disconnects it. In Settings, choose continuous listening or require “Jarvis” at the start of each voice request. Typed input works in both modes.
4. With the mic connected and the assistant idle, open **Settings → Calibrate microphone**. Stay quiet for two seconds. The app samples sound levels locally with command recognition suspended, then suggests a noise threshold. Choose **Save settings** to apply it or close the panel to discard it. Recalibrate after changing mic sensitivity. A headset helps with acoustic echo.
5. Adjust end-of-speech silence, voice, speaking rate and volume as needed. The app captures up to 20 seconds per utterance. Accuracy varies with speech, noise and the installed vocabulary.

With the included English model you can say “Jarvis, run shift two” for a workflow named **Shift 2**. The command grammar handles standalone numbers from 0 to 99 and reads longer or zero-padded numbers digit by digit. It also recognizes initials such as CPU, GPU and USB spoken letter by letter. Explicitly registered phrases take precedence over generated variants. The assistant refreshes its vocabulary after edits. Free transcription remains available for unrecognized speech.

The waveform uses microphone and playback samples, with RMS amplitude and spectrum data from Web Audio. It settles to a flat line in silence. The audio layer uses the display animation clock.

## Explore the globe

![Screen recording of the Three.js Earth with pulsing red city markers and routes](docs/screenshots/Jarvis-globe.webp)

Three.js renders a rotating, tilting Earth using a local Natural Earth map. Without WebGL2 the app uses a software Canvas projection. Pulsing red markers show 41 approximate city centres. The animated connections are illustrative and do not represent live locations or actual traffic. Hover a marker for its name and coordinates.

Drag to rotate and tilt. Click the globe or focus it with Tab, then use the arrow keys to navigate, Space to pause or resume, and Home to reset the view. Automatic rotation starts paused when the OS requests reduced motion. The voice waveform stays independent of the city animations.

## Program the assistant

![Query management and local phrase test](docs/screenshots/Jarvis-queries.png)

Open **Queries** or **Query Management**. Add one trigger and one answer per line. Matching ignores case, punctuation, and an optional “Jarvis” address. Keyword rules require every whole word in a trigger. Fuzzy rules accept a sequence similarity of at least 0.8. Higher priority wins first, followed by match score, phrase length, then list order. A matching rule chooses randomly among its replies. Settings controls the fallback. Development mode displays the winning rule, method and score.

```json
[
  {
    "id": "morning",
    "patterns": ["morning briefing", "start my day"],
    "responses": ["Today is {date}. It is {time}."],
    "category": "personal",
    "mode": "exact",
    "priority": 2,
    "enabled": true,
    "action": null
  }
]
```

Variables include `{time}`, `{date}`, `{cpu}`, `{ram}`, `{available}` (GB), `{gpu}`, `{vram}` and `{temp}`. The Test control evaluates the saved rules without executing actions. Export JSON saves the rules. Backup includes settings, workflows and daily schedules. Import / restore replaces the selected configuration after confirmation and validation. Export a backup before replacing your defaults. To reset, import [the default query array](backend/defaults.json). Disabling or deleting a built-in also disables its phrase shortcuts. The sidebar still opens the editor and settings.

## Custom workflows and automation

![Configuring the repeat days and steps in a morning briefing](docs/screenshots/Jarvis-schedule.png)

1. Select **Custom Workflows → Morning template** for the date, time and system status at 08:00 local time. This opens a draft for review. The shortcut appears when those three default steps are enabled and there's no existing Morning briefing. You can also choose **New workflow** to start from any saved read-only query.
2. Use **Add step** and the arrows to arrange up to eight steps. Set the time, choose **Daily**, **Weekdays**, **Weekends** or individual days, then save. Use **Clear schedule** for manual runs only.
3. Choose **Run** or say “Jarvis, run morning briefing”. The assistant reads the combined answers in order with fresh values. Only plain replies and system information are eligible. Workflows cannot dispatch actions, launch applications or call other workflows.
4. Under **Automation**, use **Schedule** to change the time or days. **Pause** and **Resume** control scheduled delivery only. The app must be open, awake, connected to the local service and idle during the scheduled minute. Missed briefings are skipped. Each scheduled slot can run once across restarts. Speech settings apply.

Disabling a step's query pauses its workflows. Remove it from the workflow before deleting it or assigning a different action. Full backups include days and pause settings. Older daily schedules continue to run every day. Review imports before confirming replacement. Query-only exports omit workflows.

## Storage and trust

- SQLite stores settings, rules, workflows, automation plans, schedule claims, signed plugins, an encrypted vault and separate non-secret provider profiles. In desktop mode it lives under Electron's user data folder in `config/jarvis.db`. In standalone service mode it defaults to `.data/jarvis.db` or the directory given by `JARVIS_DATA`. Desktop and standalone profiles are separate. Delete the `microphone-consent` marker in the desktop profile while the app is closed to reset its permission prompt.
- Speech audio is processed in memory. Up to 100 query turns and state events are kept in the renderer for the session. Clear conversation asks for confirmation and leaves optional encrypted archives intact. The service logs match method and score without query content.
- Local voice and query actions use an allowlist. No speech or response is evaluated as a shell command. The calculator is built in. Browser launch asks before opening the fixed example.org address in the default browser. Electron has an isolated preload, renderer sandbox and no Node integration in the page.
- CPU and RAM come from psutil. GPU and VRAM use the first NVIDIA device when nvidia-smi is available. Temperature uses supported CPU sensors. Unsupported readings show N/A. Measurements describe the host running the service, which may be a VM.
- Project files, checkpoints and exports contain plaintext. Keep private weights in the local checkout’s ignored `private-ai/weights/` folder, separate from Builder projects and build outputs. The vault covers only the records you save there. Back up the vault separately and keep the passphrase safe.
- External search, configured service checks and Home Assistant lights are explicit operations. Private-only mode blocks all three and limits workers to explicit loopback addresses. The native terminal and executables you configure run with your OS permissions. See [trust boundaries](docs/WORKBENCH.md#trust-boundaries).

## Speech and provider extensions

The English Vosk model is installed under `.cache/assets/model-en-us`. Unpack another compatible local Vosk model into `.cache/assets/model-<language>` with `am/final.mdl` directly inside the model folder. Reload and select it in Settings. Register phrases in the new language. The wake prefix and built-in controls are English. Small lookahead graphs can use an enabled-phrase grammar with free transcription fallback. Speech output uses eSpeak NG with actual synthesized WAV samples.

See [Developer guide](docs/DEVELOPMENT.md) for the architecture and extension checklist, [API reference](docs/API.md) for endpoint contracts, and [Private runtime](docs/PRIVATE_RUNTIME.md) for the local bridge. The packaged build includes the verified English Vosk files. Keep additional local models separate from distribution assets.

## Verify and package

```bash
npm test
npm run test:ui
npm run test:ai
npm run test:station
npm run test:desktop
npm run package
```

The provider suite tests real loopback HTTP and process I/O with isolated fixtures. Hosted APIs are tested with simulated HTTP responses. The Python suite checks matching, storage, validation, origin restrictions, WebSocket metrics and offline speech. The UI suite starts temporary services and Chromium, feeds synthesized audio through a virtual MediaStream, checks the waveform, edits and restores queries, restarts the service and verifies persistence. Set `CHROMIUM` if Chromium is outside /usr/bin/chromium. Set `SHOTS` to an existing directory to capture screenshots. The Electron check (headless on Linux) requires native Chromium sandbox support and uses a fake microphone and a temporary profile.

With `npm run serve` running in another terminal, `npm run test:globe` checks both rendering paths in a WebGL2-capable Chromium, including camera controls, a city coordinate and changes in red pixel intensity.

On Linux, packaging uses OpenSSL 3 and creates an unpacked build at `release/Jarvis-linux-x64/Jarvis` and a distributable `release/Jarvis-linux-x64.tar.gz`. The detached signature covers the full archive. Keep the entire extracted folder together. PyInstaller includes the Python service, assets and the verified English speech model. Linux system libraries and a desktop session are still required. Test the bundle with these commands.

```bash
JARVIS_SERVICE="$PWD/release/Jarvis-linux-x64/resources/service/service" npm run test:ui
JARVIS_BINARY="$PWD/release/Jarvis-linux-x64/Jarvis" npm run test:desktop
```

Both platforms validate their archives and write `release/SHA256SUMS`. Packaging reuses the Electron archive cached during setup after checking it against the checksum manifest in the locked Electron package. Signing uses RSA-3072 with SHA-256. Linux streams the private key directly to OpenSSL. Windows creates a non-exportable signing key in the current user's personal store and removes it when packaging finishes. Only the public certificates and signatures ship with the packages. These builds do not use a timestamping service.

The [Desktop release workflow](https://github.com/DevilCoders/Jarvis-Experimental/actions/workflows/release.yml) builds Linux and Windows x64 on code pushes to `master`, or manually via **Run workflow**. The two artifacts are available for seven days. It tests the service extracted from the Linux archive and Windows ZIP, then installs, launches and removes the Windows app. A pushed version tag such as `v0.4.0` must match `package.json`. After both jobs pass, the release job rechecks the transferred files against each platform's checksums and attaches them to a draft for publication.

Automated tests use synthetic microphone input. Verify real-world acoustics and device permissions on your computer. See [development progress](docs/PROGRESS.md). Before redistribution, review third-party licenses and source obligations, particularly eSpeak NG (GPL), Vosk and its English speech model, Electron/Chromium, and the bundled fonts. Geographic data comes from Natural Earth via world-atlas.

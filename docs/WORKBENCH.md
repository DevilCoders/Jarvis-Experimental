# J.A.R.V.I.S. workbench

[Setup](../README.md) · [Deployments and executable plugins](OPERATIONS.md) · [Screenshots](GALLERY.md) · [Service API](API.md) · [Developer guide](DEVELOPMENT.md) · [Private runtime](PRIVATE_RUNTIME.md)

## A first session

Start the desktop application on Linux x64 or Windows x64. Open the magnifying glass in the title bar or press **Ctrl+K** from the dashboard. Type a tool name or purpose, then press Enter. The launcher opens a panel. It cannot dispatch arbitrary commands.

1. Choose **Builder**, create a Python project called Orbit and select the main source file. Make a change, click **Save**, review the old and new content and confirm. Use the checkpoint picker to inspect a previous version. Restoring it requires another save.
2. Open **Terminal**, choose Orbit and the Python test preset. Check the directory and initial command in the native permission dialog before allowing the session. Use **End session** when finished. Install Python on the host if the command is missing.
3. Choose **Knowledge** and create a vault. Keep its passphrase offline. Select a memory project, save a note and add a deadline under **Task board**. Memory projects are labels independent of Builder directories.
4. Open **Custom Workflows** and save a morning briefing. Use **Visual automation** to create a sequence. Run a simulation before enabling an automatic trigger. Review the log and save the automation.
5. For AI work, configure a provider deliberately. Use **Mission control** for a review of text you supply. Each role uses one inference request on the same saved profile. Read the cost and privacy notes below before running a mission.

## Trust boundaries

| Area | Data and authority |
| --- | --- |
| Query engine | Local read-only briefing steps, enabled queries, signed text plugins, then opted-in provider fallback. A provider answer cannot invoke actions. |
| Native shell | The granted session runs as your OS user. Shell commands and build scripts can read files, write files and use the network. End the session explicitly. Child jobs may outlive their parent. |
| Vault | Only data saved in the vault is encrypted by the app. SQLite settings, query backups, plugin text, project files and checkpoints are separate. Unlocked data, screen content and plaintext exports remain visible to the user and trusted software. |
| Private engine | Keep your own executable and weights in the [ignored local workspace](PRIVATE_RUNTIME.md#prepare-a-local-workspace) inside your checkout, separate from managed Builder projects. The application exchanges text over pipes. No engine binary, weight file or path is needed in a Git commit, support bundle or API request. |
| Optional integrations | Private-only mode blocks network model routes, browser launches from the app, configured service checks and Home Assistant. Shells, external executables and independently operated services require their own OS/network controls. The desktop REST tester can still call loopback with approval. |
| Native API | Electron uses an isolated preload and checks the calling frame. Keep standalone development servers on trusted hosts. Any local client with API access could spend configured provider credits, edit data or call configured lights. |

Set `JARVIS_PRIVATE_ONLY=1` before launch for private work. Keep all optional tool paths, tokens and model paths in a trusted launcher or OS environment. Use the [private runtime isolation guidance](PRIVATE_RUNTIME.md). Review plaintext exports and screenshots before sharing them.

## Memory and sources

[Vault client](../frontend/src/services/vault.ts) · [Storage API](../backend/vault.py) · [Tasks](../frontend/src/panels/Board.tsx) · [Research](../frontend/src/panels/Research.tsx)

- Use a unique passphrase of at least 12 characters. The renderer derives a non-exportable AES-256-GCM key with PBKDF2-HMAC-SHA256, 600,000 iterations and a random 16-byte salt. Each write generates a fresh 12-byte nonce and authenticates the UTF-8 label `jarvis-memory-v1`. The plaintext limit is 2,900,000 bytes for the entire vault. There is no password recovery.
- The backend compares revisions before saving. A conflict means another client changed the vault. Lock and reopen before retrying. The renderer drops its active key on lock, reload or 15 minutes after unlocking or the last successful write. Locking does not erase existing conversations, downloaded files or displayed model answers.
- Choose **Encrypted backup** for a portable envelope. Check a restore in a separate profile with your passphrase. A restore replaces the current envelope and resets both automatic archiving and recall to off. Keep separate backups of queries and projects.
- Archive and recall are separate opt-ins. Archiving can retain assistant turns, direct prompts and mission results. Private AI panel recall adds up to two preferences and four related entries from the active project, capped at 5,000 characters. Context can contain untrusted text. Always review generated code.
- **Research** ranks the unlocked project's text with term frequencies, related words and a small synonym dictionary. It quotes at most two passages per source from up to eight sources. The results are extractive. No embedding service, web crawler or background file index is involved.
- For optional screenshot OCR, set `JARVIS_TESSERACT` to an absolute executable path with English data installed. The [OCR bridge](../backend/research.py) passes a selected PNG to Tesseract over stdin. Review the output before saving it. Web Search is separate and opens user-entered terms in DuckDuckGo after confirmation.
- **Task board** stores a task as a vault entry with optional local deadline, notes and lane. Drag it or use the status menu. The dashboard counts due, unfinished tasks in the unlocked project. Quitting the app stops reminders.

## Editor, shell and missions

[Projects](../backend/projects.py) · [Builder](../frontend/src/panels/Builder.tsx) · [Terminal broker](../desktop/terminal.cjs) · [Missions](../frontend/src/services/missions.ts)

Builder manages UTF-8 source under `<profile>/projects/<name>`. Use a project name beginning with a letter, followed by up to 55 letters, digits, underscores or hyphens. The service limits supported paths and suffixes, omits hidden folders, dependency trees, `private-ai`, models and weights, rejects links on read, and caps each file at 300,000 bytes. Keep this directory under your exclusive control. A project ZIP contains the selected project's supported text files only, with limits of 1,500 files and 16 MB total. It can contain private code.

A save compares the SHA-256 of the current file, records up to 20 prior revisions in `checkpoints.db` and replaces the file via a temporary sibling. Reload and merge external edits after a conflict. Monaco and xterm load on demand. HTML preview has an isolated frame with scripting and external connections disabled. Developer tools include an in-memory SQL scratchpad, a project inventory and a confirmed GET/POST tester restricted to `http://127.0.0.1` services other than the assistant.

Terminal uses a platform-specific native PTY and a filtered environment. Python, Git, npm, Docker, Podman, kubectl, virsh and OS log presets depend on installed tools. Inspect their active context first. They can contact resources configured in your user profile. The native confirmation applies to the whole interactive session. No AI role has access to the terminal input channel.

**Engineering** executes Architect → Programmer → Tester and Reviewer in parallel → Integrator. **Diagnosis**, **Review** and **Council** use shorter plans. Automatic chooses a plan from keywords. The timeline supports three concurrent missions. Closing a panel leaves active jobs running in this session. Cancellation stops waiting and requests cancellation of outstanding calls. Already submitted remote requests may be billed. The private runtime serializes inference. These roles produce proposals. The user chooses a fenced code block and reviews the diff in Builder, then runs tests explicitly.

## Speech and automation

[Offline tools](../backend/speech/engines.py) · [Automation runner](../frontend/src/panels/Pipelines.tsx) · [Configuration](../backend/store.py)

The packaged defaults are Vosk and eSpeak NG. In Settings, select the microphone, calibrate, choose continuous or wake mode and customize the wake prefix. Pronunciation aliases transform text before speech. Install optional tools independently and set their paths before startup.

| Environment | Required behavior |
| --- | --- |
| `JARVIS_WHISPER` and `JARVIS_WHISPER_MODEL` | Absolute whisper.cpp CLI and model paths. Support `-m MODEL -f - -nt -np -l auto` with 16 kHz PCM16 mono WAV on stdin and UTF-8 text on stdout. |
| `JARVIS_PIPER` and `JARVIS_PIPER_MODEL` | Absolute Piper executable and voice paths. Supply a matching `.onnx.json` config containing `audio.sample_rate`. The CLI must accept `-m MODEL --output-raw --length-scale FACTOR` and return raw mono PCM16. |

Optional commands use a filtered environment and an 80-second timeout. Check your CLI version with non-sensitive sample data first. Neither optional voice engine is bundled.

A pipeline links existing read-only workflows. Drag to reorder, group adjacent nodes for parallel execution, set approval gates and configure retries or repetitions. A simulation prints intended work. A live run checks each result against the expected workflow ID. Automatic triggers run at the first active sample or a CPU/RAM threshold crossing. Retriggering requires a reset below the threshold and a one-minute cooldown. Daily schedules remain independent and require the application to be running. Pipeline history is session-only. Remove references before deleting workflows.

## Monitoring and display

[Host and service checks](../backend/fleet.py) · [Lights](../backend/home.py) · [Alert logic](../frontend/src/services/signals.ts)

**Infrastructure** displays the top 35 processes by resident memory, profile disk usage, uptime, network rates and tool availability. Charts use the last 180 dashboard samples. **Alerts** is opt-in. Five consecutive samples are required by default. Recovery uses a three-point margin and the configured sample count. Missing sensors do not trigger alerts. Disconnection, sleep or snoozing resets counters. The timeline is limited to 100 events. Use **Snooze one hour** to suppress monitoring temporarily. Suggestions never change the host.

To add service locations, set `JARVIS_MONITORS` to a JSON array with up to 12 entries. Example configuration for a service you operate on loopback follows.

```json
[{"name":"Local dashboard","endpoint":"http://127.0.0.1:8080/health","lat":51.51,"lon":-0.13}]
```

An explicit check issues HEAD requests without credentials, redirects or environment proxy settings. Use HTTPS or loopback HTTP. The service sends back names, coordinates, HTTP codes and times. Status zero indicates connection failure. The red city network is illustrative. Square service markers use configured coordinates, independent of the animated routes.

**Lighting** supports a Home Assistant installation with `JARVIS_HA_URL` (HTTPS or loopback HTTP), `JARVIS_HA_TOKEN` and `JARVIS_HA_LIGHTS` (up to 16 comma-separated IDs such as `light.desk,light.office`). Use a dedicated account with minimal privileges. Read states explicitly. Confirm each change and check the returned state. Private-only mode blocks these calls. No discovery, general service calls or voice controls are enabled.

Use the dashboard view menu for Earth, query categories, unlocked memory projects or mission roles. Drag to rotate and use Space to pause. Graphs show up to 120 entries. System Control provides the interface palette, always-on-top and next-display controls. Native window control depends on the window manager.

## Signed phrase packs

[Verifier](../backend/extensions.py) · [Example manifest](../examples/checklists.json) · [Signing tool](../scripts/sign-plugin.mjs)

Create an Ed25519 key outside the checkout. The following commands use Node 24 in Bash. Choose an existing private output directory and protect the private key.

```bash
node scripts/sign-plugin.mjs keygen "$HOME/jarvis-publisher.key"
node scripts/sign-plugin.mjs sign "$HOME/jarvis-publisher.key" examples/checklists.json "$HOME/checklists.signed.json"
```

The manifest contains an ID, display name, numeric three-part version, description and 1–30 unique normalized phrase/reply pairs. The signer covers the exact UTF-8 manifest bytes. The envelope contains Base64 fields `payload`, `public_key` and `signature`. Confirm the SHA-256 fingerprint of the raw public key through a trusted channel before installation. The app verifies the signature on inspection, install and reads. An installed ID is pinned to one key until removal. Same-key replacement is explicit and permits downgrades. There are up to 32 packs. Conflicting phrases across plugins resolve to the last enabled ID in sorted order. Fixed phrases cannot run code, use tools, interpolate templates or override saved queries and workflows. A pack can also contain a [WebAssembly transform](OPERATIONS.md#webassembly-contract), which can run only through explicit plugin or batch requests. An executable-only pack can omit commands.

## Local API

Apply the [transport rules](API.md#local-transport) to every route. Paths below are relative to `/api/`. Responses are JSON except the ZIP. Inspect the linked Python types for exact validation.

| Method and path | Request and response |
| --- | --- |
| `GET vault`, `POST vault` | Read the encrypted envelope or null. Write numeric version 1 and revision, hex salt and nonce, and Base64 ciphertext. Returns the new revision. A stale write returns 409. |
| `GET projects`, `POST projects/create` | List names or create with `name` and `template` (empty, web or python). Returns the new name. |
| `POST projects/files`, `POST projects/export` | Supply `name` to obtain relative file paths or the ZIP. |
| `POST projects/read`, `POST projects/history/{version}` | Supply `name` and `path`. Read returns text, base and version descriptors. History returns the checkpoint text. |
| `POST projects/save` | Supply `name`, `path`, `text` and `base`. Use an empty base only for creation. Returns the fresh read object. |
| `POST scratch` | Send `sql`. A fresh SQLite database returns changes and up to 100 rows from a result set. Attachments, extension loading and pragmas are restricted. |
| `POST research/ocr` | Raw PNG via application/octet-stream, up to 16 megapixels and 8,000 pixels per side. Returns up to 32,000 characters. |
| `GET fleet`, `POST fleet/check` | Read the host snapshot or explicitly check configured service locations. |
| `POST home/status`, `POST home/light` | Read configured light states or submit `entity` and `action` (turn_on or turn_off). |
| `GET plugins`, `POST plugins/inspect` | List installed manifests or submit an envelope for verification. |
| `POST plugins/install?fingerprint=HEX`, `POST plugins/manage` | Supply an envelope to install, or `id` and `action` (enable, disable, uninstall) to manage. |
| `GET audit`, `POST audit/clear` | Up to 250 recent operation names, methods, completion timestamps, status codes and durations in memory. Omits polling, bodies and authentication data. Native IPC and external process activity are outside this log. |

`PUT config` accepts a `pipelines` array of up to 30 plans. Each has an ID, name, enabled flag, trigger, threshold and 1–12 nodes. Each node references a workflow ID and has repeat (1–5), retries (0–2), parallel, approval, condition and threshold fields. Settings include `theme`, `alerts`, `recognition`, `synthesis`, `wake_phrase` and `pronunciation`. Fetch the entire configuration before changing fields. Preserve existing rules, settings, workflows and plans. Legacy profiles use defaults for missing fields.

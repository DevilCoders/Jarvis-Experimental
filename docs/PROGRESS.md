# J.A.R.V.I.S. development log

Baseline — verified the initial master commit (6afec95) contains only a title. Target the supplied globe dashboard with the first reference's navigation, reactive core, and projector. Render each layer independently.

1. Assemble desktop shell, offline dependencies, and a responsive, animated instrument panel.
2. Implement the provider contract, validated local rules, editable backups, and hardware actions.
3. Connect microphone capture, offline transcription, speech playback, and a shared audio visualizer.
4. Verify persistence, safety boundaries, startup, interaction, and rendering. Document distribution and limitations.

Backend milestone — installed the verified Vosk English archive, loaded eSpeak NG, and implemented provider matching, SQLite config, telemetry and local FastAPI endpoints. Desktop shell uses an isolated preload and a loopback service on a dynamic port.

Interface milestone — rendered the globe from Natural Earth coordinates, inspected the console at 1500×900, 1024×680 and 390×844, and refined the gap above the projector. The UI can create, test, export, delete and restore rules.

Voice milestone — compared free transcription with a command grammar. Added a vocabulary built from enabled queries with fallback to unconstrained local speech. Verified generated speech through a browser media stream, the worklet, Vosk, query matching, playback, and return to silence. The initial renderer test also tried to initialize a device on a blank document during restart. Restricted the fixture to the local app.

Release verification — repeated installation with npm ci, separated map data from the application bundle, and checked a strict TypeScript build. All seven Python tests passed. The browser suite passed against the source service and the PyInstaller bundle, including spoken interruption, wake-word sleep and resume, restoring a deleted query, and persistence across a service restart. Both the development Electron window and the packaged Linux executable passed the headless smoke test with native Chromium sandboxing, a simulated microphone, and temporary profiles.

Initial validation gaps included physical microphones, acoustic echo, additional speech languages, hardware-specific sensors, platform packaging, signing and provider integration. The later milestones record which checks have since passed.

Windows packaging — target Windows x64 alongside primary Linux x64. Added native Python launchers, a portable ZIP and a per-user Inno Setup installer. The release workflow checks both targets and verifies installation and removal on a Windows runner. No macOS build is planned.

Workflow milestone — added named, ordered read-only briefings with manual, voice and daily triggers. Daily time slots are claimed atomically in SQLite. Configuration backups include schedules and accept previous backups. Added tests for duplicate triggers, prohibited actions, unavailable steps, competing clients, restart persistence, and GUI workflow editing.

Speech correction — the Windows speech round-trip produced an incomplete transcription. The local recognizer now considers near-tied full-command hypotheses while keeping unknown and unrestricted speech on the normal fallback path.

Globe milestone — implemented a WebGL2 sphere in Three.js with an orthographic Canvas fallback, continuous pitch and yaw, keyboard navigation and drag control. Red pulses follow 41 city coordinates and great-circle routes. The visual test exercises both renderers, including the Cairo label, motion and pulse changes. Marker pulses are illustrative.

Platform validation — on the Windows Server 2022 runner, exercised portable service extraction, voice and workflow checks, silent per-user installation, Electron launch with a simulated microphone, and uninstall. Linux remains the main development platform. Added a shared checksum-verified model cache and a Maven Central mirror for temporary repository limits.

[v0.2.0](https://github.com/DevilCoders/Jarvis-Experimental/releases/tag/v0.2.0) — [Both platform builds passed](https://github.com/DevilCoders/Jarvis-Experimental/actions/runs/49001800892), including the 12 Python tests and the packaged service checks. Downloaded all nine public files, verified all eight payloads against SHA256SUMS, tested the portable ZIP's integrity and launched the extracted Linux desktop package with a simulated microphone. The [globe recording](screenshots/Jarvis-globe.webp) shows the Three.js renderer. Physical microphones, speaker echo and desktop signing remain unverified.

### v0.3.0 development

- Added an editable morning briefing template, repeat days and schedule pause/resume. Older backups default to all seven days. The browser check now triggers a paused workflow by voice, resumes the schedule and waits for delivery against the real local clock.
- Tested the bundled English recognizer with spoken numbers and initials. The old grammar dropped numeric tokens. Verified that “Jarvis, run shift two” now reaches Shift 2, “run briefing one” reaches Briefing 1 and “show G P U load” reaches the registered GPU phrase. Added a local two-second room noise calibration and verified its saved threshold with a virtual microphone. Waveform smoothing now scales with elapsed time.
- Added Linux archive creation and checksums for both desktop targets. The release workflow now runs for code changes on master, manual builds and version tags. It validates the tag version and the platform archives, and rechecks file hashes after artifact transfer.
- Confirmed the Linux package rebuild and checksum check with a cached Electron archive and network access to downloads blocked. The packager now uses the same checksum list as the Electron installer.

### v0.3.1 development

- Added per-build RSA-3072 self-signing for the Linux archive, Windows ZIP and Windows installer. Windows SignTool and Inno Setup embed Authenticode signatures in the app, service, installer and uninstaller.
- The release includes detached signatures and both public certificates. Linux passes the temporary signing key through a pipe. Windows creates a non-exportable key and removes it after the build. No system trust settings are changed.
- Verified that a changed Linux archive fails its signature check. Added certificate fingerprint checks for Windows downloads and verification instructions for both platforms.

### v0.4.0 development

- Added Codex, Claude, local and cloud Ollama, custom HTTP endpoints and a separate local process adapter for user-owned runtimes. Network AI can be locked out with `JARVIS_PRIVATE_ONLY=1`. The app has no model upload step.
- Kept saved queries, workflows and the query tester local. AI routing starts in manual mode. Unmatched typed input and voice transcripts require explicit choices. Code Generation and Debug & Analyze now open text-only AI conversations.
- Kept profiles outside query backups and credentials out of SQLite. Added a per-launch Electron session token, provider validation, cancellation and a fresh speech-only extraction for release packages.
- Passed 26 backend tests and [both native packaging jobs](https://github.com/DevilCoders/Jarvis-Experimental/actions/runs/49008682290). The packaged UI tests exercised a local HTTP server and a child process fixture, including cancellation and restart. Hosted provider responses were simulated without account credentials. Physical microphones and user-owned inference engines require separate validation.
- Added the [gallery](GALLERY.md), [developer guide](DEVELOPMENT.md), [API reference](API.md) and [private runtime integration guide](PRIVATE_RUNTIME.md).

## v0.5.0 through v2.0.0

The following are source milestones on master. The combined release target is v2.0.0. See the [workbench guide](WORKBENCH.md) for the controls and security model.

| Version | Implemented |
| --- | --- |
| 0.5.0 | Encrypted project memory, text retrieval, recall controls and portable vault backup |
| 0.6.0 | Managed projects, Monaco, preview, ZIP export and reviewed checkpoints |
| 0.7.0 | Approved native shell, Git, test and build presets |
| 0.8.0 | Role plans, parallel reviews, mission cancellation and transcript export |
| 0.9.0 | Optional Whisper and Piper bridges, microphone choice, wake phrase and pronunciation settings |
| 1.0.0 | Mission code proposals, SQL scratchpad, loopback REST tester and project inventory |
| 1.1.0 | Visual automation, simulation, limits, parallel stages, retries and approvals |
| 1.2.0 | Process and disk metrics, service markers and infrastructure CLI presets |
| 1.3.0 | Private model comparisons, explicit sampling, evaluation and timing |
| 1.4.0 | Ed25519-signed offline phrase packs and publisher-key checks |
| 1.5.0 | Interactive dashboard graphs, palettes and native display controls |
| 1.6.0 | Ranked project excerpts, manual web searches and local screenshot OCR |
| 1.7.0 | Allowlisted Home Assistant lights with user confirmation |
| 1.8.0 | Privacy view and redacted in-memory service activity |
| 1.9.0 | Encrypted project tasks, deadlines and keyboard launcher |
| 2.0.0 | Sustained resource alerts, recovery notices, session timeline and snoozing |

The workbench uses one saved profile per mission. User review is required for file changes and terminal access. Research is limited to supplied documents and an explicit external browser search. In v2.0.0, plugins were limited to declarative text packs. The private runtime stays external. Hosted services, optional CLI engines, real hardware, multiple displays and physical devices require testing on the target installation.

## v2.1.0

- `npm run private:init` prepares the ignored `private-ai/` folder with editable placeholders for your own inference code and weights. `npm run start:private` starts the app in private-only mode. See [setup](PRIVATE_RUNTIME.md).
- Configuring your own external inference runtime locks AI selection, discovery and fallback to the private path. It can be added later. No weights are required for installation.
- Signed WebAssembly plugins run locally on explicit text input. Each instance has bounded memory and execution fuel and no imported functions.
- Registered workers distribute signed text transformations and host static sites. Continuous deployment watches approved files, stages content-addressed builds, checks live responses and attempts rollback after failure. The [operations guide](OPERATIONS.md) covers setup, testing and recovery.
- Distribution remains Linux x64 and Windows x64. No private model, generic remote shell, arbitrary native plugin loader, training service or public marketplace is included.

# Interface gallery

[Home](../README.md) · [AI setup](../README.md#connect-ai) · [Private runtime](PRIVATE_RUNTIME.md) · [Developer guide](DEVELOPMENT.md)

These 45 screenshots show the running v2.1.0 UI with temporary test profiles. The voice examples use a simulated microphone with real local speech processing. The private configuration uses a protocol fixture. The code and debug prompts are unsent examples. The [globe recording](screenshots/Jarvis-globe.webp) shows the earlier Three.js animation in motion.

[Dashboard and voice](#dashboard-and-voice) · [AI and development](#ai-and-development) · [Queries and scheduling](#queries-and-scheduling) · [Tools and session](#tools-and-session)

## Dashboard and voice

### Assistant and Chat

The dashboard shows command input, live metrics, quick commands, the Earth and the current microphone state.

![Assistant and Chat](screenshots/Jarvis-listening.png)

### Spoken response

The waveform tracks the synthesized audio. Use Stop talking to interrupt it.

![Spoken response](screenshots/Jarvis-speaking.png)

### Standby

Sleep pauses ordinary voice commands. With a connected microphone, “Jarvis, wake up” resumes listening. The microphone button disconnects the device.

![Standby](screenshots/sections/Jarvis-sleep.png)

### Settings

Choose a voice, volume, speed, listening mode and fallback. Development mode adds matching details to replies.

![Settings](screenshots/sections/Jarvis-settings.png)

### Microphone calibration

Measure two seconds of background noise. Review the suggested threshold before saving.

![Microphone calibration](screenshots/Jarvis-calibration.png)

## AI and development

### AI providers

Configure a model and routing policy. The green dot identifies the saved provider. A masked key field accepts session credentials.

![AI providers](screenshots/sections/Jarvis-providers.png)

### Codex shortcut

The console shortcut opens Codex in Code mode. The OpenAI API requires a key and model access.

![Codex shortcut](screenshots/sections/Jarvis-codex.png)

### Claude

Select a model available to your Anthropic API account.

![Claude](screenshots/sections/Jarvis-claude.png)

### Ollama

Choose a local Ollama server or Ollama Cloud. Discovery runs only when requested.

![Ollama](screenshots/sections/Jarvis-ollama.png)

### Custom API

Choose a full endpoint and either OpenAI Chat Completions or a simple JSON request format.

![Custom API](screenshots/sections/Jarvis-custom.png)

### Private runtime

The panel shows **Awaiting your own runtime** until you provide an executable. Saved queries still work. In this example, only unmatched typed prompts are opted into automatic routing when inference becomes available.

![Private runtime](screenshots/sections/Jarvis-private.png)

### Private-only mode

`JARVIS_PRIVATE_ONLY=1` locks all HTTP providers, including local Ollama and Custom API. This screenshot uses a local test process to show how the panel looks once a path is configured.

![Private-only mode](screenshots/sections/Jarvis-private-only.png)

### Code Generation

Describe the language, constraints and tests. The example shows a draft ready to send.

![Code Generation](screenshots/sections/Jarvis-code.png)

### Debug & Analyze

Paste the relevant code or error. Review the explanation and test any change independently.

![Debug & Analyze](screenshots/sections/Jarvis-debug.png)

## Queries and scheduling

### Query Management

Show commands opens the saved list. Search by trigger, reply, category or ID.

![Query Management](screenshots/sections/Jarvis-commands.png)

### Add or edit a query

Put aliases on separate lines, add an answer and select the match mode and priority.

![Add or edit a query](screenshots/sections/Jarvis-editor.png)

### Local query testing and backups

Test a phrase locally, inspect the match, export rules or back up queries, preferences and workflows together.

![Local query testing and backups](screenshots/Jarvis-queries.png)

### Custom Workflows

Choose a template or create an ordered list of read-only queries. Run it immediately or by voice.

![Custom Workflows](screenshots/sections/Jarvis-workflows.png)

### Schedule editor

Arrange steps, choose the time and toggle individual days. Monday is the first day of the week.

![Schedule editor](screenshots/Jarvis-schedule.png)

### Automation

Pause or resume the schedule without disabling manual runs. The assistant must be open and idle during the scheduled minute.

![Automation](screenshots/Jarvis-automation.png)

## Tools and session

### System Control

CPU, memory and supported sensors reflect the machine running the service. Missing sensors display N/A.

![System Control](screenshots/sections/Jarvis-system.png)

### Calculator

The quick command opens the built-in calculator. This example evaluates 7 × 8.

![Calculator](screenshots/sections/Jarvis-calculator.png)

### Browser confirmation

The web development view requests permission before opening example.org. Electron uses a native confirmation dialog.

![Browser confirmation](screenshots/sections/Jarvis-browser.png)

### Session memory

Review up to 100 main-console turns. Direct AI conversations have their own temporary history.

![Session memory](screenshots/sections/Jarvis-memory.png)

### Clear conversation

Confirm to clear the main console and session history. Saved rules, provider profiles and schedules stay intact.

![Clear conversation](screenshots/sections/Jarvis-clear.png)

### Logs

Review up to 100 timestamped assistant state transitions in the renderer.

![Logs](screenshots/sections/Jarvis-logs.png)

## Workbench

### Executable plugins

Run a signed WebAssembly transform against explicit local text.

![Executable text plugin](screenshots/workbench/Jarvis-executable.png)

### Continuous deployment

Two loopback workers have activated the same reviewed site revision. The coordinator is watching for saved changes.

![Verified deployment](screenshots/workbench/Jarvis-deployment.png)

### Distributed plugin jobs

Three lines are processed across two worker processes and returned in the original order.

![Distributed batch](screenshots/workbench/Jarvis-batch.png)

See [operations](OPERATIONS.md) for executable signing, publisher trust, worker startup, automatic deployments and rollback.

### Tool launcher

Press Ctrl+K from the dashboard, search by purpose and press Enter.

![Tool launcher](screenshots/workbench/Jarvis-launcher.png)

### Query graph

Rotate the graph to explore enabled commands grouped by category.

![Query graph](screenshots/workbench/Jarvis-constellation.png)

### Encrypted memory

Search project records and review the local relationship graph.

![Encrypted memory](screenshots/workbench/Jarvis-vault.png)

### Task board

Move tasks between Backlog, Active and Done.

![Task board](screenshots/workbench/Jarvis-board.png)

### Local research

Review passages and source titles from an unlocked project.

![Local research](screenshots/workbench/Jarvis-research.png)

### External search

Review the explicit browser handoff. No search was submitted.

![External search](screenshots/sections/Jarvis-search.png)

### Private inference lab

Review aliases, sampling and expected answers before running local benchmarks.

![Private inference lab](screenshots/workbench/Jarvis-lab.png)

### Mission control

Inspect role order and request count before submitting the objective.

![Mission control](screenshots/workbench/Jarvis-missions.png)

### Builder

Edit an HTML project in Monaco and review changes before saving.

![Builder](screenshots/workbench/Jarvis-editor.png)

### Native terminal

Choose a directory and an initial command before granting shell access.

![Native terminal](screenshots/workbench/Jarvis-terminal.png)

### Visual automation

Connect briefing steps, simulate execution and review parallel results.

![Visual automation](screenshots/workbench/Jarvis-pipeline.png)

### Signed plugins

Inspect a verified checklist pack and manage its activation.

![Signed plugins](screenshots/workbench/Jarvis-plugins.png)

### Infrastructure

Inspect host information, recent measurements and command availability.

![Infrastructure](screenshots/workbench/Jarvis-infrastructure.png)

### System alerts

Set thresholds, consecutive samples and snooze behavior.

![System alerts](screenshots/workbench/Jarvis-alerts.png)

### Home Assistant lighting

Configure an allowlist before requesting any states.

![Home Assistant lighting](screenshots/sections/Jarvis-lighting.png)

### Privacy and activity

Inspect credential sources and filter API metadata without exposing request content.

![Privacy and activity](screenshots/workbench/Jarvis-activity.png)

See [reproducing the screenshots](DEVELOPMENT.md#reproduce-the-gallery) for the capture commands.

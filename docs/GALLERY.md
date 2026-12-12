# Interface gallery

[Home](../README.md) · [AI setup](../README.md#connect-ai) · [Private runtime](PRIVATE_RUNTIME.md) · [Developer guide](DEVELOPMENT.md)

These 26 screenshots show the running v0.4.0 UI with temporary test profiles. The voice examples use a simulated microphone with real local speech processing. The private configuration uses a protocol fixture. The code and debug prompts are unsent examples. The [globe recording](screenshots/Jarvis-globe.webp) shows the earlier Three.js animation in motion.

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

The process receives text locally. This example opts into unmatched typed prompts while voice remains local.

![Private runtime](screenshots/sections/Jarvis-private.png)

### Private-only mode

JARVIS_PRIVATE_ONLY=1 locks all HTTP providers, including local Ollama and Custom API.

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

Build & Compile, File Management, Web Search, Research, Builder and Terminal appear as locked controls on the dashboard. They have no working panels in this release. See [reproducing the screenshots](DEVELOPMENT.md#reproduce-the-gallery) for the capture commands.

# Connect your own inference runtime

[Home](../README.md) · [API](API.md) · [Developer guide](DEVELOPMENT.md) · [Screenshots](GALLERY.md)

**Keep the runtime, weights and their configuration outside the repository and outside synchronized folders.** Your executable loads the model on your machine in whatever format it already supports. J.A.R.V.I.S. has no weight importer, model registry or upload step. It exchanges UTF-8 text with a child process over two local pipes. Only your executable handles private inference. Ollama never receives a model, prompt or fallback request from this path.

**Adding your runtime later** is supported. Launch with `JARVIS_PRIVATE_ONLY=1` today to leave inference unavailable while keeping local queries and offline tools. When ready, supply your executable path and any local configuration in the launcher. Setting any nonempty `JARVIS_PRIVATE_RUNTIME`, `JARVIS_PRIVATE_ARGS` or `JARVIS_PRIVATE_WEIGHTS` forces the AI service into runtime-only mode for that launch. This also applies if a previously saved HTTP provider was active or the configured executable fails. The optional private-only flag additionally blocks external integrations and limits workers to loopback. Keep that flag set if you want this restriction after removing the runtime settings. No model or adapter installation is performed by J.A.R.V.I.S.

![Network providers locked while the private runtime is active](screenshots/sections/Jarvis-private-only.png)

## Start in private-only mode

Set these variables in the process that launches the app. Quit all running copies first. The desktop service inherits the environment at startup. Select **AI providers → Private runtime**, use a non-sensitive model alias, keep **Local fallback** until ready, and choose **Save provider**. **Test connection** sends the literal prompt `Reply with OK.` and accepts any valid nonempty text. An indicator that the path is configured only means the path and argument list passed initial validation.

| Environment variable | Purpose |
| --- | --- |
| `JARVIS_PRIVATE_ONLY=1` | Forces Private runtime at launch, locks the HTTP providers and blocks Ollama discovery in the service. When overriding an active HTTP provider it resets routing to manual for that launch. Keep this variable set for every private-only launch. |
| `JARVIS_PRIVATE_RUNTIME` | Absolute path to a trusted executable. Use the actual native executable or interpreter. On Windows use an EXE. Batch files are rejected. |
| `JARVIS_PRIVATE_ARGS` | Optional JSON array of strings for the executable. Defaults to `[]`. Use absolute paths for scripts and configs. There is no shell expansion. Avoid secrets in arguments visible to other processes. |
| `JARVIS_PRIVATE_WEIGHTS` | Optional local path passed to the child in its environment. Only your engine interprets this value. Omit it if your engine reads its own private configuration. |

### Linux

In the directory where you extracted the package, substitute your own paths and flags. The flag in this example is specific to the example executable.

```bash
export JARVIS_PRIVATE_ONLY=1
export JARVIS_PRIVATE_RUNTIME="$HOME/private-ai/bin/inference"
export JARVIS_PRIVATE_ARGS='["--stdio"]'
export JARVIS_PRIVATE_WEIGHTS="$HOME/private-ai/weights"
./Jarvis-linux-x64/Jarvis
```

### Windows PowerShell

Use your installed executable path or run the extracted portable copy as below. The variables apply to this PowerShell process and its children.

```powershell
$env:JARVIS_PRIVATE_ONLY = '1'
$env:JARVIS_PRIVATE_RUNTIME = 'D:\PrivateAI\inference.exe'
$env:JARVIS_PRIVATE_ARGS = '["--stdio"]'
$env:JARVIS_PRIVATE_WEIGHTS = 'D:\PrivateAI\weights'
.\Jarvis-win32-x64\Jarvis.exe
```

For a source checkout, use `npm start` or `npm.cmd start` as the last command after setup. Environment files are not auto-loaded. Avoid putting private paths in shell scripts tracked in Git.

## Protocol version 1

The service launches the configured command lazily on the first direct request or opted-in unmatched command. The working directory is the executable's parent. Read one JSON object per line from stdin, then write one JSON object and a newline to stdout. Flush immediately. Keep reading until EOF. Load weights once if useful. There is one outstanding request per process. No port, handshake, file attachment, streaming or progress frame is involved.

A complete request has this shape. The instructions below are an example. Use the supplied string rather than matching it literally.

```json
{"version":1,"model":"my-model","task":"chat","instructions":"Answer concisely.","messages":[{"role":"user","content":"What is a prime number?"}]}
```

A complete response is a single line.

```json
{"response":"A prime is an integer greater than 1 with exactly two positive divisors."}
```

- `model` is the alias entered in the UI. Map approved aliases to your own local configuration. Never turn arbitrary prompt text or aliases into paths, shell commands or download requests.
- `task` is `chat`, `code` or `debug`. `instructions` describes the task. The final message always carries the user prompt. Prior turns use `user` and `assistant`. Direct panel requests include at most the last three exchanges. Routed console requests have one user message. The service sends no audio, query database, file contents, system metrics or API credentials automatically.
- Treat each request as self-contained. A process can outlive a conversation. Implement stateless inference per message list and release any per-request conversation cache. **Clear AI conversation** drops frontend history. It cannot erase state retained by an external runtime.
- `response` must contain 1–32,000 characters with non-whitespace content. Encode line breaks in strings as `\n`. Additional response fields such as `action` are ignored. Text is rendered as text. Avoid logging to stdout. The service discards stderr. Reproduce errors outside the app with synthetic data.
- The 180-second budget includes launch, model initialization and response time once a request acquires the local inference lock. The line reader limits an output line to about 1 MB. Malformed JSON, EOF, invalid text, cancellation or timeout discards the child so a stale reply cannot be paired with another prompt. A new request starts a new process. Provider saves also stop the child. On normal closure the service closes stdin, allows about one second, then can kill the child. Handle EOF and clean up any workers you create.
- A failure returns a local error in the AI panel. In the main console it returns the configured local fallback with a notice. There is no retry against another provider.

## Adapt an existing Python engine

The [small standard-library adapter](../examples/private_runtime.py) handles JSON framing and output validation. Copy it beside your local engine **outside this checkout**. An executable already implementing the protocol needs no adapter. For a Python engine, create a local `bridge.py` alongside `private_runtime.py`. Replace the illustrative import and calls with your engine's real interface.

```python
import os

from private_runtime import serve
from my_engine import load_local_engine

engine = load_local_engine(os.environ["JARVIS_PRIVATE_WEIGHTS"])

def generate(*, model, task, instructions, messages):
    if model != "my-model":
        raise ValueError("Unknown model alias")
    return engine.generate(system=instructions, messages=messages, mode=task)

serve(generate)
```

Point `JARVIS_PRIVATE_RUNTIME` at your engine's Python interpreter. Set `JARVIS_PRIVATE_ARGS` to `["-u","/absolute/path/to/bridge.py"]` on Linux or `["-u","D:/PrivateAI/bridge.py"]` on Windows. The interpreter, packages and weights remain under your control. Test the bridge directly by feeding it the sample request first. Confirm that stdout contains only a single JSON reply per input line.

## Test the integration without any model

From a source checkout run `npm run build` and `npm run test:ai`. This starts an isolated temporary service, sends a synthetic request to a test listener on loopback, then connects a separate [test process](../tests/runtime_fixture.py) through the private pipes. It tests context, command priority, cancellation and private-only mode after restart. The fixture echoes metadata for assertions. It performs no inference. `npm test` also checks protocol errors, process reuse, environment filtering, backup isolation and failure without HTTP calls.

## Privacy boundary

The private adapter never opens an HTTP connection. It passes a limited child environment containing ordinary system paths, locale and temporary directories, optional CUDA device selection and the optional weights path. It sets `PYTHONIOENCODING=utf-8`, `HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1` and `HF_HUB_DISABLE_TELEMETRY=1`. It omits J.A.R.V.I.S. session credentials, API keys and proxy variables. These flags are hints for libraries that recognize them.

**The executable runs with your OS permissions.** Private-only mode controls J.A.R.V.I.S. inference routing. It cannot police a separate executable's network calls, telemetry, caches, subprocesses or logs. For an enforced offline environment, use a trusted runtime with its own remote loading disabled and deny outbound traffic at the OS or container boundary. Keep loopback available for the desktop UI. The built-in browser shortcut separately asks before opening a fixed external web page.

Keep the Model ID field free of paths and secrets. The alias is saved locally. Never paste weights, private credentials or sensitive material into a hosted provider, a GitHub issue or a screenshot. The separate **Custom API** tab can send prompts to a URL you specify. Use **Private runtime** for local pipes.

## Inference lab

Save the **Private runtime** profile and select **Inference lab**. Enter a short alias recognized by your executable. An optional second alias runs the same cases for comparison. Supply one prompt per line, up to 10 prompts. Use a single vertical bar followed by a phrase to check the response by case-insensitive substring. Each experiment starts with an empty message history and omits vault context. Exported JSON contains plaintext prompts and answers.

The local HTTP route `POST /api/ai/ask` accepts this optional extension only for the active private provider. The renderer sends `target` with the exact saved profile to guard against changes while running. Change the example profile to your own alias.

```json
{
  "provider": "private",
  "target": {"model":"my-model","endpoint":"","protocol":"chat"},
  "text": "What is six times seven?",
  "experiment": {
    "alias": "revision-2",
    "options": {"temperature":0.3,"top_p":0.95,"max_tokens":512,"context":4096}
  }
}
```

The service substitutes the alias for the normal `model` value on the pipe. It adds a top-level `options` object only when sampling was explicitly requested. Alias length is 1–100 ASCII characters, starting with a letter or digit and continuing with letters, digits, dot, underscore or hyphen. Map aliases to an internal allowlist. Keep paths and weight handling entirely inside your runtime.

The original v1 reply remains valid. An engine that actually applied the options and counted its generated tokens may return the additional fields below.

```json
{"response":"42","output_tokens":1,"options_applied":true}
```

Temperature is 0–2, top_p is greater than 0 and at most 1, max_tokens is 1–65,536, and context is 256–1,048,576. Enforce the engine's own capacity limits. The minimal Python adapter reads only the original fields. Extend your local copy if your engine supports sampling. Omit options for strict v1 implementations.

Throughput includes request, queue, process startup and inference time. The lab uses a reported positive token count for tokens per second and otherwise shows characters per second. It labels unconfirmed sampling explicitly. It cannot verify whether two aliases actually resolve to different engines. Model data stays under your runtime's control.

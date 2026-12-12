# Connect your own inference runtime

[Home](../README.md) · [API](API.md) · [Developer guide](DEVELOPMENT.md) · [Screenshots](GALLERY.md)

**Use `private-ai/` inside your local J.A.R.V.I.S. project.** You can add your inference engine and weights later. Only your own process loads weights or runs inference. J.A.R.V.I.S. exchanges text with it over local pipes. It has no model upload, conversion, discovery or fallback to Ollama or a hosted provider on this path.

## Prepare a local workspace

Use a trusted checkout on your own machine with folder sync turned off. Complete [source setup](DEVELOPMENT.md#set-up-a-checkout) first. If you already use the signed desktop package, see [Launch a packaged app](#launch-a-packaged-app) for a shorter setup. Never put real weights in a cloud workspace or an online editor.

From the project root on Linux run the following.

```bash
npm run private:init
npm run start:private
```

On Windows use PowerShell.

```powershell
npm.cmd run private:init
npm.cmd run start:private
```

`private:init` creates the following structure locally. Running it again creates missing files and preserves existing ones. The version on GitHub contains the [launcher](../scripts/private_ai.py) and [blank adapter template](../examples/private_bridge.py). **Edit only the generated copies** inside `private-ai/`.

```text
Jarvis-Experimental/
  private-ai/                 local, ignored by Git
    runtime.json              choose the entry point here
    runtime/
      bridge.py               two TODOs for your Python engine
      private_runtime.py      JSON lines reader and writer
    weights/                  put your files or model directories here
```

With an empty `entry`, **AI providers → Private runtime** displays **Awaiting your own runtime**. Local queries and workflows keep working. You can leave the files like this until your engine is ready. This launcher sets `JARVIS_PRIVATE_ONLY=1` even if the configuration is absent. It replaces inherited private runtime variables for that launch. It never searches for a program to run. Use `start:private` each time you want these settings. Ordinary `npm start` and desktop shortcuts do not read `private-ai/runtime.json`.

### Check privacy before adding real files

In a Git checkout run both commands from the project root. The first should print **nothing**. The second should show `!! private-ai/`. If either check fails, resolve the tracking or ignore rules before adding any private files or pushing.

```bash
git ls-files -- private-ai
git status --ignored --short -- private-ai
```

The entire directory is ignored regardless of file extension, including runtime source and configuration. Git archive also excludes it. The desktop packager uses a separate staging directory. Builder projects and static deployments use a separate user profile. Keep the directory at the root shown above, away from `frontend/public`, Builder projects, shared folders and build outputs. Never force-add it, upload your working folder as a ZIP or sync it to a cloud drive. Use the official source archive when sharing the project. Git ignore rules cannot prevent deliberate staging, folder sync, direct copies, or a program with access to your files. Keep an encrypted local backup before replacing your checkout or cleaning ignored files.

## Connect your engine

1. Close J.A.R.V.I.S. Put your code or executable in `private-ai/runtime/`. Put your weight file, shards, tokenizer and configuration under `private-ai/weights/`. Use your own existing format. No particular file extension or library is required.
2. Choose one option below. Edit `private-ai/runtime.json` locally. Paths are relative to `private-ai/`. Use forward slashes even on Windows. The launcher checks the paths, rejects links and directory traversal, then sets `JARVIS_PRIVATE_WEIGHTS` to the absolute path. Only your engine opens the file or reads the directory contents.
3. Restart with `npm run start:private` or `npm.cmd run start:private`. Open **AI providers → Private runtime**. Set a short model alias, keep **Local fallback** and choose **Save provider**. **Runtime path configured** means initial validation passed. **Test connection** starts your process, sends `Reply with OK.` and accepts any nonempty text response. Check a known question before enabling any automatic routing. Never enter private paths or weight data into the model ID or prompt.

### Python adapter

Edit the two marked sections of `private-ai/runtime/bridge.py`. In `load_engine(weights)` import your own library and return the engine after loading the provided `Path` once. In `generate(...)` run the engine with the supplied instructions, task and ordered conversation. Return a text string. Replace both `NotImplementedError` lines. The generated `private_runtime.py` handles the pipes. Leave the tracked files in `examples/` unchanged.

For example, if your engine reads several shards from a directory, put them in `private-ai/weights/revision-1/` and use the following configuration.

```json
{
  "entry": "runtime/bridge.py",
  "args": [],
  "weights": "weights/revision-1"
}
```

To point at a single file, change `weights` to a path such as `weights/revision-1/checkpoint.custom`. Use `"weights": "weights"` to pass the entire local weights directory. Resolve sibling files relative to `__file__` or the supplied path. The Python entry uses the interpreter running the launcher, which is the checkout's `.venv` for the npm commands. To use an engine-specific Python environment, invoke `scripts/private_ai.py start` directly with that interpreter.

### Native executable

If your program implements the [version 1 protocol](#protocol-version-1), no Python adapter is required. Put the executable in `private-ai/runtime/` and grant execute permission on Linux with `chmod u+x private-ai/runtime/inference`. Change `entry` to `runtime/inference.exe` on Windows. The optional argument below is illustrative. Use `[]` if your engine starts in pipe mode by default.

```json
{
  "entry": "runtime/inference",
  "args": ["--stdio"],
  "weights": "weights"
}
```

Read `JARVIS_PRIVATE_WEIGHTS` from your process environment. Arguments are passed literally, without a shell or environment variable expansion. Your program controls device selection, memory mapping and the model format. Read a line from stdin, write one JSON reply to stdout and flush. Keep diagnostic messages off stdout.

### Launch a packaged app

The installer and portable binaries contain no private files. Keep the matching source checkout or extracted source archive on your machine for the launcher and templates. This optional helper uses Python 3.12 and the standard library. No npm installation is required for this method. Run the following in the project root with the desktop folder as a sibling. Adjust `--desktop` for your installation. Follow the same editing and verification steps above.

```bash
python3 scripts/private_ai.py init
python3 scripts/private_ai.py start --desktop ../Jarvis-linux-x64/Jarvis
```

```powershell
python .\scripts\private_ai.py init
python .\scripts\private_ai.py start --desktop ..\Jarvis-win32-x64\Jarvis.exe
```

![Network providers locked while the private runtime is active](screenshots/sections/Jarvis-private-only.png)

## Start in private-only mode

If you already maintain a launcher, set the following variables in that process and start the desktop directly. Quit all running copies first. The desktop service inherits the environment at startup. Any nonempty private runtime, arguments or weights variable locks AI to your own process even if a saved HTTP provider was active or the executable fails. `JARVIS_PRIVATE_ONLY=1` additionally blocks external integrations and limits workers to loopback. Keep that flag set to reserve private mode without an executable.

| Environment variable | Purpose |
| --- | --- |
| `JARVIS_PRIVATE_ONLY=1` | Forces Private runtime at launch, locks the HTTP providers and blocks Ollama discovery in the service. When overriding an active HTTP provider it resets routing to manual for that launch. Keep this variable set for every private-only launch. |
| `JARVIS_PRIVATE_RUNTIME` | Absolute path to a trusted executable. Use the actual native executable or interpreter. On Windows use an EXE. Batch files are rejected. |
| `JARVIS_PRIVATE_ARGS` | Optional JSON array of strings for the executable. Defaults to `[]`. Use absolute paths for scripts and configs. There is no shell expansion. Avoid secrets in arguments visible to other processes. |
| `JARVIS_PRIVATE_WEIGHTS` | Optional local path passed to the child in its environment. Only your engine interprets this value. Omit it if your engine reads its own private configuration. |

For a native executable, these examples set paths from the project root. Supply the actual name of your engine. Set `JARVIS_PRIVATE_ARGS` only if it requires arguments. Omit the runtime and weights variables to leave inference unavailable until later.

```bash
export JARVIS_PRIVATE_ONLY=1
export JARVIS_PRIVATE_RUNTIME="$PWD/private-ai/runtime/inference"
export JARVIS_PRIVATE_WEIGHTS="$PWD/private-ai/weights"
npm start
```

```powershell
$env:JARVIS_PRIVATE_ONLY = '1'
$env:JARVIS_PRIVATE_RUNTIME = Join-Path $PWD 'private-ai/runtime/inference.exe'
$env:JARVIS_PRIVATE_WEIGHTS = Join-Path $PWD 'private-ai/weights'
npm.cmd start
```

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

## Test the integration without any model

Run `npm test` to exercise the generated bridge with a disposable synthetic weight file, validate the ignore and archive rules, and check that initialization preserves edits. The tests create their own temporary directories. They do not use your local `private-ai/` folder.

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

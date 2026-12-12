# Local service and provider API

[Home](../README.md) · [Architecture and tests](DEVELOPMENT.md) · [Private process protocol](PRIVATE_RUNTIME.md)

## Local transport

[backend/main.py](../backend/main.py) creates a single FastAPI service on IPv4 loopback. In a source checkout run `npm run build` then `npm run serve`. Open `http://127.0.0.1:3210/` using that exact hostname. The UI and service share one origin. There are no interactive OpenAPI endpoints.

- Every HTTP request must match the service Host. Origin, when supplied, must equal the exact scheme, address and port. All HTTP `/api/` requests require `X-Jarvis: 1`. POST and PUT need Content-Length. Limit request bodies to 300,000 bytes for `/api/ai/` and 4,000,000 bytes otherwise, subject to smaller per-field limits.
- Desktop mode uses a dynamically allocated port and an additional random `X-Jarvis-Session` header injected by Electron for its own window. Never expose the session token in JavaScript, query strings, logs or docs. Use a separate development profile for API experiments.
- In standalone mode the default header is a browser cross-origin safeguard. Other local processes can supply it. Use a trusted machine and avoid exposing the service through a tunnel, shared proxy or public network. Anyone with local API access may consume a configured provider's quota.
- Send UTF-8 JSON with `Content-Type: application/json` except where specified. Responses are JSON unless noted. Data-changing endpoints write the current local profile. No call is required to a cloud service for local rules, workflows, speech or metrics.

Try a read-only local rule with a standalone development server.

```bash
curl -fsS -H 'X-Jarvis: 1' -H 'Content-Type: application/json' \
  --data '{"text":"what time is it"}' http://127.0.0.1:3210/api/query
```

[Worker and plugin endpoints](OPERATIONS.md#developer-api) cover rollout review, publishing, rollback and executable batches. [Workbench routes and objects](WORKBENCH.md#local-api) cover projects, plugins, encrypted storage, research, infrastructure, audit and automation. [Inference lab](PRIVATE_RUNTIME.md#inference-lab) extends the private request format.

## Routes

| Method and path | Request | Result |
| --- | --- | --- |
| `GET /api/init` | None | `{config, ai, actions, languages, voices, metrics}`. The renderer reloads this on reconnect. |
| `PUT /api/config` | Full validated `Database` object | Saved config. Replaces rules, settings, pipelines and workflows atomically. Preserves provider profiles and schedule claims. |
| `POST /api/query` | `{text, source?, provider?}` | `Reply`. Local workflow and query matching precede opt-in AI. |
| `POST /api/schedule` | `{}` | `null` or `{name, reply}`. Claims one due workflow for the current host-local minute. This consumes the slot. |
| `POST /api/recognize` | Raw 16 kHz mono signed little-endian PCM16, `application/octet-stream` | `{text}`. Positive even byte length up to 672,000 bytes. Send no WAV header. |
| `POST /api/speech` | `{text}`, 1–1,600 characters | `audio/wav`. Mono PCM16 using the configured eSpeak NG voice, library sample rate and speed. Playback volume is applied by the UI. |
| `POST /api/ai/settings` | `Selection` | Updated public AI settings. Saving selects that provider and stops an existing private child. |
| `GET /api/ai/models` | None | Array of up to 500 names from local Ollama's tags endpoint. Disabled while Private runtime is active. |
| `POST /api/ai/ask` | `Ask` | Text-only `Reply` from the active provider. Bypasses local matching. |
| `WS /api/live` | Exact Host and Origin are required. Send text `metrics` after connecting. | One metrics object per message. The UI polls every two seconds. This socket only exposes metrics. |

### Query and reply

`text` must be 1–1,600 characters. `source` defaults to `local`. `provider` defaults to null. The command editor and shortcuts use local requests. The console sends `typed` or `voice` only with the selected provider when enabled. Automatic routing requires an unmatched rule, no action, matching provider, unchanged selection during matching and consent for that source. Direct callers can always force local evaluation by omitting the optional fields.

```json
{"text":"show system information","source":"local"}
```

The result shape is shared by the console and direct AI. For example, a local response may look like this.

```json
{"response":"The time is 9:15 AM.","method":"exact","score":1,"match":"time","action":null}
```

`method` can be `plugin`, `exact`, `addressed`, `keyword`, `fuzzy`, `workflow`, `unavailable`, `fallback` or a provider ID. `match` is a plugin name, rule or workflow ID, model alias or null. AI uses score 0 and action null. AI failures in automatic mode return a local fallback with a sanitized `notice`. No model-supplied action is dispatched. A local action is a suggestion for the trusted UI to handle. An API request alone never opens a window.

### Configuration schema

The source of truth is [Store](../backend/store.py), [Rule](../backend/providers/rule_based.py) and [Workflow](../backend/workflows.py). Read `config` from init before editing. A PUT replaces the full document. Sending a partial object can remove existing workflows or restore settings defaults. The service validates before saving. Concurrent editors should reread the document before writing.

| Field | Constraints |
| --- | --- |
| `rules` | Required array of up to 1,000. Each rule has a unique ID of 1–80 letters, digits, underscores or hyphens, 1–40 patterns of up to 160 characters and 1–40 responses of up to 1,200 characters. |
| Rule options | `enabled` defaults true, `category` defaults to general and accepts up to 60 characters, `priority` ranges from −100 to 100. `mode` is exact, keyword or fuzzy. `action` defaults to null. Use the `actions` array from init. |
| `workflows` | Up to 100. Each has a unique ID, a name of 1–50 characters, 1–8 ordered rule IDs in `steps`, `daily` as local HH:MM or null, `days` as unique integers 0–6 starting Monday, and `schedule_paused`. Defaults are no schedule, every day and unpaused. |
| `settings` | `voice` and `language` come from init. `speed` 90–300, `volume` 0–1, `gain` 0.5–4, `threshold` 0.002–0.15, `silence` 300–2,000 ms, `mode` continuous or wake, booleans `speech` and `debug`, and a nonempty `fallback` up to 1,200 characters. |

Metrics include `cpu` and `ram` percentages, `available` in GiB rounded to one decimal, optional `gpu` and `vram` percentages for the first NVIDIA device, and optional CPU `temp` in °C. Missing sensors yield null. Template variables also include local `time` and `date`. Unavailable sensor variables expand to “unavailable”.

## Provider configuration

Provider IDs are `codex`, `claude`, `ollama`, `custom` and `private`. Init and successful settings writes expose `active`, `routing`, `profiles` keyed by ID, `credentials` keyed by ID with values `none`, `session` or `environment`, and booleans `private_only`, `runtime_only` and `runtime_configured`. In runtime-only sessions the AI service exposes only the private credential status, rejects HTTP provider selection and refuses model discovery. The API omits credential values, private paths and runtime arguments.

Example settings for **a local HTTP test service**. Save the exact model and endpoint your service supports. This selects the profile without contacting its endpoint.

```json
{
  "provider": "custom",
  "profile": {
    "model": "my-model",
    "endpoint": "http://127.0.0.1:8080/ask",
    "protocol": "simple"
  },
  "routing": "off",
  "key": null,
  "forget": false
}
```

- `routing` is `off` for manual AI, `typed` for unmatched main-console text or `voice` for both typed input and voice transcripts. It is persisted globally with the active provider. Switching tabs defaults a new selection to manual.
- `profile.model` is a 1–160 character alias without whitespace. `profile.endpoint` is a full URL up to 1,024 characters, or the empty string for private. `profile.protocol` defaults to `chat`. Only `custom` accepts `simple`. Built-in endpoints are fixed. Use their exact values from init.
- `key` is optional. When provided, use printable non-space ASCII up to 4,096 characters. A session key takes precedence. Saving the same endpoint without a key preserves it unless `forget` is true. An endpoint change forgets the previous session key. Environment credentials can reappear when a session key is cleared. Local Ollama and private reject keys. Never place secrets in URLs, aliases or query backups.
- `JARVIS_PRIVATE_ONLY=1` blocks selection of network providers on the server and in the UI. While Private runtime is active, model discovery is unavailable and direct requests naming another provider fail. Launching with that lock is the recommended setup for a private model.

### Direct request

```json
{
  "provider": "private",
  "task": "debug",
  "text": "Why is values[len(values)] outside the list?",
  "history": []
}
```

Use `chat` (default), `code` or `debug`. `text` accepts 1–32,000 characters. `history` is optional, at most six prior `{role, content}` messages, each 1–32,000 characters. Roles are `user` or `assistant`. Respect the total UTF-8 body limit. The service supplies the task instructions. The UI sends only the last three exchanges from the same panel conversation. There is no model tool loop, filesystem access or automatic code execution. Test connection uses a separate chat request with empty history.

### Hosted and Ollama adapters

| Provider | POST endpoint and credential | Body and output |
| --- | --- | --- |
| Codex | `https://api.openai.com/v1/responses`, bearer `OPENAI_API_KEY` | `model`, `instructions`, `input` messages, `store: false` and `max_output_tokens: 4096`. Joins output_text blocks from message items in `output`. |
| Claude | `https://api.anthropic.com/v1/messages`, `x-api-key` from `ANTHROPIC_API_KEY`, `anthropic-version: 2023-06-01` | `model`, `system`, `messages` and `max_tokens: 4096`. Joins text blocks in `content`. |
| Ollama local | `http://127.0.0.1:11434/api/chat`, no app credential | `model`, a system message followed by user/assistant messages, `stream: false`. Reads `message.content`. Discovery uses GET `/api/tags` with a five-second timeout. |
| Ollama Cloud | `https://ollama.com/api/chat`, bearer `OLLAMA_API_KEY` | Same request and response shape. Select a model available to the account. |

Use an API key valid for the provider and model. A chat application subscription may use separate billing. OpenAI's store flag is a request setting. Check each provider's data policies before sending anything sensitive. Selecting local Ollama does not control how its server resolves cloud-backed models. The private adapter has a [separate protocol](PRIVATE_RUNTIME.md).

### Custom API formats

Only HTTPS or HTTP on `127.0.0.1`, `localhost` or `[::1]` is accepted. Use the full endpoint path. URL credentials, query strings and fragments are rejected. An optional key is sent as a bearer token. `JARVIS_CUSTOM_API_KEY` applies only when `JARVIS_CUSTOM_URL` exactly matches the saved endpoint. The URL is stored in the profile.

**Chat Completions** sends a system message, supplied history and current user message. Return `choices[0].message.content` as a string.

```json
{"model":"my-model","messages":[{"role":"system","content":"Answer clearly."},{"role":"user","content":"Hello"}],"stream":false}
```

```json
{"choices":[{"message":{"role":"assistant","content":"Hello!"}}]}
```

**Simple JSON** supplies the current prompt in `query` and prior messages separately. Return a string under `response`, `answer` or `text`.

```json
{"model":"my-model","query":"Hello","instructions":"Answer clearly.","history":[]}
```

```json
{"response":"Hello!"}
```

## Limits and failures

HTTP inference verifies TLS, ignores proxy environment variables, follows no redirects and has a 10-second connect timeout, 110-second HTTP operation timeout and 120-second overall budget. JSON responses are limited to 2 MB. Long HTTP output is shortened to fit 32,000 characters. Private inference has its own 180-second budget. Aborting a request stops the local wait. Remote processing or charges may continue.

| Local status | Meaning and recovery |
| --- | --- |
| 403 | Host, Origin, required header or desktop session mismatch. Use a standalone dev service for direct testing. |
| 411 or 413 | Supply Content-Length or reduce the encoded request size and history. |
| 422 | Check schema, speech model, audio format or action whitelist. AI validation errors omit submitted field values. |
| 499 | Request disconnected. The UI can send a new prompt. |
| 502 | Provider setup, authentication, rate limit, invalid response, timeout or runtime failure. Inspect the sanitized detail. Provider payloads and remote error bodies are withheld. |
| 503 | The local speech synthesizer failed to initialize. Verify eSpeak NG installation and shared libraries. |

The editor, automated commands and speech continue working without a provider. Compare [tests/test_providers.py](../tests/test_providers.py) with [tests/providers.mjs](../tests/providers.mjs) when changing a contract.

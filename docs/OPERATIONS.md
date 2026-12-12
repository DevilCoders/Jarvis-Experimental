# Deployments, distributed workers and executable plugins

[Installation](../README.md) · [Screenshots](GALLERY.md) · [Desktop API](API.md) · [Private inference](PRIVATE_RUNTIME.md)

## Choose a workflow

| Goal | Open | What leaves the desktop |
| --- | --- | --- |
| Run a plugin locally | Ctrl+K → Plugins → Run locally | Nothing. The sandbox receives the text field only. |
| Deploy a static website | Builder → Deploy site | The project name and the exact checked files go to the selected workers. |
| Transform many text samples | Ctrl+K → Deployments → Plugin batch | Each selected worker receives the signed executable pack and its assigned lines. |
| Connect your own AI later | AI providers → Private runtime | Model requests use local pipes. There is no worker endpoint for inference. |

A worker is a separate process that hosts static releases and can run approved WebAssembly text jobs. The desktop coordinates releases and batches. Running workers on different hosts requires your own machines, a trusted TLS connection and registration. The app starts with an empty worker pool and never scans for machines.

## Run a worker

Choose a unique, random URL-safe token of 32–128 characters per worker. Store it in a secret manager. Avoid committing tokens or putting them in shell history. Keep worker data in a persistent, access-controlled directory outside the repository. Use a dedicated low-privilege account with no model, cloud or user credentials. The worker does not need your AI runtime.

### Linux x64

The following example uses a source checkout after [installation](../README.md). Run it in Bash. Generate a token once using `openssl rand -hex 32` in a private terminal, store it securely and paste it at the hidden prompts here and in the desktop setup.

```bash
read -rsp 'Worker token ' JARVIS_WORKER_TOKEN
export JARVIS_WORKER_TOKEN
export JARVIS_WORKER_DATA="$HOME/.local/share/jarvis/east"
.venv/bin/python -m backend.main --worker --port 7411
```

For the packaged application, replace the last command with the following from the extraction directory.

```bash
./Jarvis-linux-x64/resources/service/service --worker --port 7411
```

### Windows x64

Use PowerShell with a securely generated token. The example runs the packaged worker from the portable ZIP's extraction directory. Adjust the installation path as needed.

```powershell
$secret = Read-Host 'Worker token' -AsSecureString
$env:JARVIS_WORKER_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
$env:JARVIS_WORKER_DATA = Join-Path $env:LOCALAPPDATA 'JarvisWorkers\East'
.\Jarvis-win32-x64\resources\service\service.exe --worker --port 7411
```

For a source checkout use `.\.venv\Scripts\python.exe -m backend.main --worker --port 7411`. In both examples the worker listens on `127.0.0.1`. Use a different directory and token for each worker. A second worker on the same host also needs a different port, such as 7412. Stop the foreground process with Ctrl+C. Restarting it with the same data directory restores the active sites.

### Connect the desktop

Set the following environment in a separate terminal before launching J.A.R.V.I.S. The desktop uses `JARVIS_WORKERS` for the alias-to-origin mapping and reads `JARVIS_WORKER_<ALIAS>_TOKEN` locally. The token for EAST must match the one configured for its worker.

```bash
export JARVIS_WORKERS='{"EAST":"http://127.0.0.1:7411"}'
read -rsp 'EAST token ' JARVIS_WORKER_EAST_TOKEN
export JARVIS_WORKER_EAST_TOKEN
npm start
```

```powershell
$env:JARVIS_WORKERS = '{"EAST":"http://127.0.0.1:7411"}'
$secret = Read-Host 'EAST token' -AsSecureString
$env:JARVIS_WORKER_EAST_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
npm.cmd start
```

Packaged users can run the desktop executable from this shell instead of the npm command. Open **Deployments → Check workers**. Verify that EAST shows Online. If it fails, check the selected port and both copies of the token, then restart the affected processes. Keep port 3210 available for the source service.

### Distribute across machines

Deploy a worker on each trusted machine. Place its loopback listener behind an HTTPS reverse proxy with a trusted certificate on a dedicated origin. Preserve authorization headers and content length on control requests. Restrict `/v1/` to your control network. Keep `/sites/` behind appropriate access controls if the website is private. Site GET requests have no bearer token. The desktop verifies the actual site URL during deployment and requires a direct 200 response.

Example value for `JARVIS_WORKERS` with two different hosts follows.

```json
{"EAST":"https://east.example.org","WEST":"https://west.example.org"}
```

Use your real domains and set both token variables. Register at most eight unique origins. Aliases start with an uppercase ASCII letter and use up to 24 uppercase letters, digits or underscores. Origins accept HTTPS or loopback HTTP. They cannot include credentials, URL parameters or subpaths. Requests use a 12-second overall timeout, skip environment proxies and reject redirects. `JARVIS_PRIVATE_ONLY=1` permits only literal loopback worker addresses. Setting a private runtime alone restricts AI routing while leaving explicitly configured non-AI operations available.

## Publish and roll back

1. In **Builder**, create a web project named Orbit. Save `index.html` and any top-level stylesheets or scripts. Choose **Deploy site**. Select the worker destinations and the files to publish.
2. **Review deployment** validates the saved files locally and reads each worker's active revision. Check every name, size, destination and revision. The review hash binds the selection, origins, content and prior revisions. A change requires another review.
3. Choose **Publish once**, or explicitly select **Automatically publish future changes** and **Publish and enable automation**. Each worker stages the same content-addressed bundle. After all digests match, the coordinator activates one worker at a time and fetches the deployed index. Its bytes and revision header must match.
4. Open the displayed site URL, for example `http://127.0.0.1:7411/sites/Orbit/index.html`. The site remains served by the worker after the desktop closes. The watch runs only while the desktop service is running.
5. For automatic publishing, edit and save an approved file. The coordinator samples every four seconds and waits for two identical changed snapshots. This includes changes made by other software. Never grant untrusted users access to watched project files. Adding files requires a new review. The persisted watch resumes on restart with the same configuration. Changed endpoints, missing assets and failed updates pause the watch.
6. **Pause automation** stops future automatic transfers. **Roll back release** disables the watch and restores the preceding revision on each target. Rolling back a first deployment takes that site offline. Republishing unchanged content preserves the rollback point.

Single-worker activation is transactional. Cross-worker activation is sequential. A failed activation or health check attempts to restore affected workers in reverse order. A lost connection or process crash may leave different versions on different workers. Use **Check workers** to compare revisions after an interruption. Verify reachability and review a new deployment before resuming. Pausing or rolling back does not delete staged copies. Back up or retire the worker data directory using the host's normal retention policy.

### Website limits

Each release has 1–32 top-level UTF-8 files, including a nonempty `index.html`. Names use ASCII letters, digits, hyphens or underscores with one lowercase `.html`, `.css` or `.js` suffix. Limits are 300,000 bytes per file and 1,000,000 bytes total. Linked scripts and stylesheets must be included. The worker applies a restrictive browser policy for static sites. Review scripts and test the rendered output yourself. Health checks verify the index response, not every behavior in JavaScript. No build scripts, Python applications, containers, secrets, AI models, project archives or deployment shell commands enter the publishing pipeline.

## Author a plugin

Use [uppercase.wat](../examples/uppercase.wat) as a readable example. [uppercase.json](../examples/uppercase.json) contains the compiled module. The tests verify that it exactly matches the source. A signed executable pack may also provide fixed reply phrases. Queries invoke only those fixed replies. Executable use is explicit.

Compile an edited WAT module with the installed Python environment. The following example creates an unsigned manifest in your home directory.

```python
from pathlib import Path
import base64
import json
import wasmtime

manifest = json.loads(Path("examples/uppercase.json").read_text())
module = wasmtime.wat2wasm(Path("examples/uppercase.wat").read_text())
manifest["module"] = base64.b64encode(module).decode("ascii")
Path.home().joinpath("my-transform.json").write_text(json.dumps(manifest))
```

Update the manifest ID, description and version for your own plugin. Keep the private Ed25519 key outside the repository. Generate it only once. The signing tool refuses to overwrite an existing output.

```bash
node scripts/sign-plugin.mjs keygen "$HOME/author.key"
node scripts/sign-plugin.mjs sign "$HOME/author.key" examples/uppercase.json "$HOME/uppercase.signed.json"
```

In **Plugins**, inspect the signed file. Verify the SHA-256 publisher fingerprint independently. Review the executable label before choosing **Trust key and install**. Enter sample text and choose **Run locally**. A replacement must have the same publisher key, and a prepared invocation becomes invalid if its signed content changes. Disable or uninstall the plugin to prevent further use.

### WebAssembly contract

- Supply a Base64-encoded WebAssembly v1 binary of up to 49,152 bytes in `module`. The existing envelope and Ed25519 signature cover the manifest including the module. Arbitrary native libraries, shell scripts and JavaScript plugins are unsupported.
- Export `memory` with minimum and maximum both one 64 KiB page. Export `transform(i32) -> i32`. There are no imports or WASI capabilities. Each invocation gets a fresh instance, a stack limit, capped table resources and two million units of Wasmtime fuel.
- Input begins at memory offset 0. The argument is its UTF-8 byte length. Write output at offset 0 and return the UTF-8 byte length. Each direction is limited to 8,192 bytes. Invalid UTF-8, traps, excessive output and exhausted fuel fail the invocation.
- Results are plain text. The VM exposes no tools, network, filesystem, prompt history, weights or API keys. Trust only reviewed publishers and keep the VM updated.

### Run a distributed batch

Before starting each worker, set `JARVIS_WORKER_PUBLISHERS` to a comma-separated list of trusted lowercase SHA-256 public-key fingerprints. An empty list denies all executable jobs. Publisher approval authorizes signed plugins from that key, so protect the signing key and limit the list.

Install and enable the verified plugin locally. In **Deployments → Plugin batch**, select the plugin and workers. Supply 1–40 nonempty lines with up to 2,048 characters each. Use at least one line per selected worker. Review the destinations before sending. The coordinator checks every worker's publisher allowlist and assigns lines round-robin in parallel lanes. Each worker verifies the signature again. Results retain input order and show the worker name and any job failure. Batches are request-scoped. Failed jobs require an explicit retry. The coordinator never substitutes an unselected worker.

## Developer API

Use the [local service transport rules](API.md#local-transport). All routes below are relative to `/api/`.

| Method and route | Contract |
| --- | --- |
| `GET operations` | Worker names and origins, configuration issues, release records and watch state. Tokens stay in the service. |
| `POST operations/check` | Send `site`. Returns active and previous revisions plus allowed publisher fingerprints or an error per worker. |
| `POST operations/review` | Send `site`, `paths` and `workers`. Returns a saved-file digest, sizes, reviewed destinations and proof. |
| `POST operations/publish` | Send the review's plan fields flattened alongside `proof` and boolean `continuous`. A stale proof returns 409. |
| `POST operations/pause` | Send `site` to disable its automatic watch. |
| `POST operations/rollback` | Send `site` and the current `revision` to restore the prior deployment. |
| `POST plugins/run` | Send installed `id`, signed-content `digest` and `text`. Returns the transform's text. |
| `POST operations/batch` | Send `plugin` ID, `digest`, `workers` and `lines`. Returns ordered objects with worker and text or error. |

The separate worker exposes authenticated POST routes `/v1/status`, `/v1/stage`, `/v1/switch` and `/v1/transform`. Public GET `/sites/{site}/{asset}` serves the active immutable build. Worker metadata and bundles live in `releases.db` with up to 64 sites and five recent staged builds per site plus the active and previous revisions. The desktop stores its latest release per project and watch settings in `deployments.db`. Keep these databases out of source control.

Implementation links include the [coordinator](../backend/deploy.py), [worker registry](../backend/pool.py), [worker service](../backend/worker.py), [plugin sandbox](../backend/plugin_vm.py) and [desktop controls](../frontend/src/panels/Operations.tsx). Run `npm test` and `npm run test:station` after a build. The latter creates two loopback workers, an ephemeral signer and an isolated profile, then tests publishing, a watched edit, rollback and a distributed plugin batch.

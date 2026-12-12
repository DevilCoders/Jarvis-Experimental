import { useState, useEffect } from "react";
import { Boxes, UploadCloud } from "lucide-react";
import { api } from "../services/api";
import { currentProject } from "./Builder";

type Plan = { site: string; workers: string[]; paths: string[] };
type Review = {
  plan: Plan;
  revision: string;
  destinations: Record<string, string>;
  proof: string;
  sizes: Record<string, number>;
  previous: Record<string, string | null>;
};
type Release = Review & {
  continuous: boolean;
  at: number;
  event: string;
  live: Record<string, string | null>;
  reverted?: boolean;
};
type Info = { workers: Record<string, string>; issue: string; releases: Release[] };
type Plugin = {
  id: string;
  digest: string;
  name: string;
  enabled: boolean;
  executable: boolean;
  fingerprint: string;
};
type Sample = { name: string; active?: string; error?: string; publishers?: string[] };
type Result = { worker: string; text?: string; error?: string };

function toggle(items: string[], name: string) {
  return items.includes(name) ? items.filter((s) => s !== name) : [...items, name];
}
export function Operations() {
  const [info, update] = useState<Info>({ workers: {}, issue: "", releases: [] }),
    [projects, list] = useState<string[]>([]),
    [site, pick] = useState(""),
    [assets, setFiles] = useState<string[]>([]),
    [paths, select] = useState<string[]>([]),
    [workers, choose] = useState<string[]>([]),
    [samples, check] = useState<Sample[]>([]),
    [error, warn] = useState(""),
    [notice, say] = useState(""),
    [busy, set] = useState(false),
    [review, show] = useState<Review>(),
    [continuous, watch] = useState(false);
  const [mode, tab] = useState("Deploy site"),
    [plugins, install] = useState<Plugin[]>([]),
    [plugin, use] = useState(""),
    [text, type] = useState(""),
    [results, render] = useState<Result[]>([]);
  const lines = text.split("\n").filter((s) => s.trim());
  const selected = plugins.find((p) => p.id === plugin);
  const targets = Object.keys(info.workers);
  const release = info.releases.find((r) => r.plan.site === site);
  async function run(action: () => Promise<void>) {
    warn("");
    say("");
    set(true);
    try {
      await action();
    } catch (e) {
      warn(String(e));
    } finally {
      set(false);
    }
  }
  async function refresh() {
    update(await api("operations"));
  }
  function reset() {
    show(undefined);
    say("");
    warn("");
    watch(false);
    render([]);
  }
  useEffect(() => {
    let closed = false;
    void run(async () => {
      const [data, all, packs] = await Promise.all([
        api<Info>("operations"),
        api<string[]>("projects"),
        api<Plugin[]>("plugins"),
      ]);
      if (closed) return;
      list(all);
      update(data);
      pick(all.includes(currentProject) ? currentProject : (all[0] ?? ""));
      const executables = packs.filter((p) => p.enabled && p.executable);
      install(executables);
      use(executables[0]?.id ?? "");
    });
    const id = window.setInterval(() => {
      void refresh().catch((e) => warn(String(e)));
    }, 5000);
    return () => {
      closed = true;
      clearInterval(id);
    };
  }, []);
  useEffect(() => {
    let closed = false;
    reset();
    check([]);
    setFiles([]);
    select([]);
    if (site)
      api<string[]>("projects/files", { name: site }).then(
        (files) => {
          if (closed) return;
          const valid = files.filter((p) =>
            /^[A-Za-z0-9_][A-Za-z0-9_-]{0,80}\.(html|css|js)$/.test(p),
          );
          setFiles(valid);
          select(valid.includes("index.html") ? ["index.html"] : []);
        },
        (e) => warn(String(e)),
      );
    return () => {
      closed = true;
    };
  }, [site]);
  const manage = (action: "pause" | "rollback") =>
    run(async () => {
      if (!release) return;
      if (
        action === "rollback" &&
        !confirm("Restore each worker's previous revision? A first release will be taken offline.")
      )
        return;
      await api("operations/" + action, {
        site,
        ...(action === "rollback" ? { revision: release.revision } : {}),
      });
      reset();
      await refresh();
    });
  return (
    <section className="bench station">
      <div className="bar">
        <h3>
          <Boxes /> Worker pool
        </h3>
        {["Deploy site", "Plugin batch"].map((item) => (
          <button
            key={item}
            disabled={busy}
            aria-pressed={mode === item}
            onClick={() => {
              reset();
              tab(item);
            }}
          >
            {item}
          </button>
        ))}
        <button
          disabled={busy || !targets.length}
          onClick={() =>
            void run(async () => check(await api("operations/check", { site: site || "Batch" })))
          }
        >
          Check workers
        </button>
      </div>
      {info.issue && <p role="alert">{info.issue}</p>}
      {!targets.length && (
        <div className="tile bench">
          <strong>No workers registered</strong>
          <p>
            Launch the service with --worker on a trusted host. Configure JARVIS_WORKERS and a
            separate token for each worker before starting the desktop app. The setup guide is in
            docs/OPERATIONS.md.
          </p>
        </div>
      )}
      <div className="duo">
        {targets.map((name) => {
          const sample = samples.find((s) => s.name === name);
          return (
            <div key={name} className="tile bench">
              <label className="inline">
                <input
                  aria-label={"Use worker " + name}
                  type="checkbox"
                  disabled={busy}
                  checked={workers.includes(name)}
                  onChange={() => {
                    reset();
                    choose(toggle(workers, name));
                  }}
                />
                <strong>{name}</strong> {info.workers[name]}
              </label>
              {sample && (
                <small>
                  {sample.error ??
                    "Online · " +
                      (sample.active?.slice(0, 12) ?? "No active site") +
                      " · " +
                      sample.publishers?.length +
                      " approved plugin keys"}
                </small>
              )}
            </div>
          );
        })}
      </div>
      {mode === "Deploy site" ? (
        <>
          <h3>
            <UploadCloud />
            Static website
          </h3>
          {projects.length ? (
            <label>
              Saved project
              <select
                aria-label="Deployment project"
                value={site}
                disabled={busy}
                onChange={(e) => pick(e.target.value)}
              >
                {projects.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          ) : (
            <p>Create a web project in Builder first.</p>
          )}
          <small>
            Only checked top-level HTML, CSS and JavaScript files are published. Anyone with access
            to the site URL can read them. Never put secrets in these files.
          </small>
          <div className="bar">
            {assets.map((path) => (
              <label key={path} className="inline">
                <input
                  type="checkbox"
                  disabled={path === "index.html" || busy}
                  checked={paths.includes(path)}
                  onChange={() => {
                    reset();
                    select(toggle(paths, path));
                  }}
                />
                {path}
              </label>
            ))}
          </div>
          {site && !assets.includes("index.html") && <small>This project needs index.html.</small>}
          {!review ? (
            <button
              className="primary"
              disabled={!workers.length || !paths.includes("index.html") || busy}
              onClick={() =>
                void run(async () => show(await api("operations/review", { site, workers, paths })))
              }
            >
              Review deployment
            </button>
          ) : (
            <div className="tile bench">
              <strong>Release {review.revision.slice(0, 12)}</strong>
              <small>
                {Object.entries(review.sizes)
                  .map(([p, n]) => p + " · " + n + " bytes")
                  .join(" / ")}
              </small>
              {workers.map((name) => (
                <small key={name}>
                  {name} · {review.destinations[name]} · replaces{" "}
                  {review.previous[name]?.slice(0, 12) ?? "no release"}
                </small>
              ))}
              <label className="inline">
                <input
                  disabled={busy}
                  type="checkbox"
                  checked={continuous}
                  onChange={(e) => watch(e.target.checked)}
                />
                Automatically publish future changes to these files
              </label>
              {continuous && (
                <small>
                  Persists across restarts. Two matching samples trigger publication while the
                  service runs. A failed check pauses automation.
                </small>
              )}
              <div className="bar">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api("operations/publish", {
                        ...review.plan,
                        proof: review.proof,
                        continuous,
                      });
                      reset();
                      check([]);
                      await refresh();
                    })
                  }
                >
                  {continuous ? "Publish and enable automation" : "Publish once"}
                </button>
                <button disabled={busy} onClick={reset}>
                  Cancel review
                </button>
              </div>
            </div>
          )}
          {release && (
            <div className="tile bench">
              <strong>
                {release.event} · {new Date(release.at).toLocaleString()}
              </strong>
              <small>
                {release.continuous ? "Watching" : "Manual"} · {release.plan.paths.join(", ")}
              </small>
              {Object.entries(release.live).map(([w, id]) => (
                <div key={w} style={{ overflowWrap: "anywhere" }}>
                  {w} · {id?.slice(0, 12) ?? "Offline"} ·{" "}
                  {release.destinations[w] + "/sites/" + site + "/index.html"}
                </div>
              ))}
              <div className="bar">
                {release.continuous && (
                  <button disabled={busy} onClick={() => void manage("pause")}>
                    Pause automation
                  </button>
                )}
                {!release.reverted && (
                  <button disabled={busy} onClick={() => void manage("rollback")}>
                    Roll back release
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {!selected ? (
            <p>Install and enable a signed WebAssembly plugin in Plugins first.</p>
          ) : (
            <>
              <label>
                Executable plugin
                <select
                  value={plugin}
                  disabled={busy}
                  onChange={(e) => {
                    use(e.target.value);
                    reset();
                  }}
                >
                  {plugins.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <small style={{ overflowWrap: "anywhere" }}>
                Each worker must trust publisher {selected.fingerprint}
              </small>
              <label>
                Batch input
                <textarea
                  rows={4}
                  maxLength={81920}
                  value={text}
                  placeholder="One text job per line"
                  onChange={(e) => {
                    type(e.target.value);
                    render([]);
                  }}
                />
              </label>
              <small>
                Sends this signed plugin and the assigned lines to the selected workers. Up to 40
                jobs, 2,048 characters each. Use non-sensitive text.
              </small>
              <button
                className="primary"
                disabled={
                  busy || !workers.length || lines.length < workers.length || lines.length > 40
                }
                onClick={() =>
                  void run(async () => {
                    render([]);
                    render(
                      await api("operations/batch", {
                        plugin,
                        digest: selected.digest,
                        workers,
                        lines,
                      }),
                    );
                    say("Batch finished");
                  })
                }
              >
                Send {lines.length} jobs to {workers.length} workers
              </button>
              {results.map((r, i) => (
                <div className="tile" key={i}>
                  <strong>
                    {i + 1} · {r.worker}
                  </strong>
                  <pre>{r.error ?? r.text}</pre>
                </div>
              ))}
            </>
          )}
        </>
      )}
      {busy && <small>Checking local and worker state…</small>}
      {notice && <p>{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

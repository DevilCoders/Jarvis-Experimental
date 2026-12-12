import { lazy, Suspense, useEffect, useState } from "react";
import { FolderOpen, FilePlus2, Download, Save, GitCompare } from "lucide-react";
import { api, request } from "../services/api";
import { useMissions } from "../services/missions";
import { DevTools } from "./DevTools";
const Editor = lazy(() => import("./Editor"));
export let currentProject = "";
type Source = { text: string; base: string; versions: { id: number; stamp: number }[] };
const fresh: Source = { text: "", base: "", versions: [] };
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function Builder({ deploy }: { deploy: () => void }) {
  const jobs = useMissions();
  const drafts = jobs.flatMap((j) =>
    j.steps
      .filter((s) => s.state === "done")
      .flatMap((s) =>
        Array.from(s.answer.matchAll(/\x60{3}([^\n]*)\n([\s\S]*?)\x60{3}/g), (m) => ({
          label:
            j.provider +
            " · " +
            s.role +
            " · " +
            m[1] +
            " · " +
            new Date(j.start).toLocaleTimeString(),
          body: m[2],
        })),
      ),
  );
  const [projects, list] = useState<string[]>([]),
    [name, choose] = useState(currentProject),
    [creating, create] = useState(false),
    [title, type] = useState(""),
    [template, pick] = useState("web");
  const [paths, tree] = useState<string[]>([]),
    [path, select] = useState(""),
    [filter, search] = useState("");
  const [source, base] = useState(fresh),
    [text, edit] = useState(""),
    [nextfile, next] = useState(""),
    [mode, view] = useState<"edit" | "diff" | "preview">("edit"),
    [revision, bump] = useState(0);
  const [busy, work] = useState(false),
    [error, warn] = useState(""),
    [status, info] = useState("");
  const modified = source.text !== text || (!!path && !source.base);
  const discard = () => !modified || window.confirm("Discard unsaved edits?");
  async function run(fn: () => Promise<void>) {
    warn("");
    info("");
    work(true);
    try {
      await fn();
    } catch (e) {
      warn(String(e));
    } finally {
      work(false);
    }
  }
  function set(p: string, data: Source) {
    select(p);
    base(data);
    edit(data.text);
    view("edit");
    bump((n) => n + 1);
  }
  async function load(name: string, path: string) {
    set(path, path ? await api<Source>("projects/read", { name, path }) : fresh);
  }
  async function refresh(p?: string) {
    const all = await api<string[]>("projects");
    list(all);
    const name = p && all.includes(p) ? p : (all[0] ?? "");
    choose(name);
    currentProject = name;
    create(!name);
    const files = name ? await api<string[]>("projects/files", { name }) : [];
    tree(files);
    await load(name, files.find((f) => f === "index.html" || f === "app.py") ?? files[0] ?? "");
  }
  useEffect(() => {
    void run(() => refresh(currentProject));
  }, []);
  useEffect(() => {
    const prevent = (e: BeforeUnloadEvent) => {
      if (modified) e.preventDefault();
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [modified]);
  return (
    <section className="bench builder" data-dirty={modified}>
      <div className="bar">
        <FolderOpen />
        <select
          aria-label="Project"
          disabled={busy || !projects.length}
          value={name}
          onChange={(e) => {
            if (discard()) void run(() => refresh(e.target.value));
          }}
        >
          {projects.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <button onClick={() => create(!creating)} disabled={busy}>
          {creating && name ? "Close form" : "New project"}
        </button>
        {name && (
          <>
            <button
              disabled={busy}
              onClick={() =>
                void run(async () =>
                  download(
                    await (await request("projects/export", { name })).blob(),
                    name + ".zip",
                  ),
                )
              }
            >
              <Download />
              Export saved files
            </button>
            <button disabled={modified || busy} title="Deploy saved web assets" onClick={deploy}>
              Deploy site
            </button>
            {window.desktop?.project && (
              <button onClick={() => void run(() => window.desktop!.project!(name))}>
                Open folder
              </button>
            )}
          </>
        )}
      </div>
      {creating && (
        <form
          className="bar"
          onSubmit={(e) => {
            e.preventDefault();
            if (discard())
              void run(async () => {
                await api("projects/create", { name: title, template });
                await refresh(title);
                type("");
              });
          }}
        >
          <input
            aria-label="Project name"
            placeholder="project-name"
            required
            pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]{0,55}"
            value={title}
            onChange={(e) => type(e.target.value)}
          />
          <select aria-label="Template" value={template} onChange={(e) => pick(e.target.value)}>
            <option value="web">HTML dashboard</option>
            <option value="python">Python + unit tests</option>
            <option value="empty">Blank project</option>
          </select>
          <button className="primary" disabled={busy}>
            Create project
          </button>
        </form>
      )}
      {error && <div role="alert">{error}</div>}
      {!name ? (
        <p>
          Choose a template. Projects and the last 20 file checkpoints are stored locally, outside
          the encrypted vault. Keep private models and secrets outside project folders.
        </p>
      ) : (
        <div className="ide">
          <div className="tile explorer">
            <input
              aria-label="Find file"
              placeholder="Filter files"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
            <div className="rows">
              {paths
                .filter((p) => p.toLowerCase().includes(filter.toLowerCase()))
                .map((p) => (
                  <button
                    key={p}
                    disabled={busy}
                    aria-pressed={p === path}
                    onClick={() => {
                      if (discard()) void run(() => load(name, p));
                    }}
                  >
                    {p}
                  </button>
                ))}
            </div>
            <input
              aria-label="New file path"
              placeholder="src/main.py"
              value={nextfile}
              onChange={(e) => next(e.target.value)}
            />
            <button
              disabled={busy || !nextfile.trim()}
              onClick={() => {
                if (!discard()) return;
                if (paths.includes(nextfile)) return warn("Open the existing file instead.");
                set(nextfile.trim(), fresh);
                next("");
              }}
            >
              <FilePlus2 />
              New file
            </button>
            <label className="file">
              Import text file
              <input
                hidden
                type="file"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && discard())
                    void run(async () => {
                      if (
                        f.size > 300000 ||
                        !/\.(txt|md|js|ts|py|html|css|sql|json|go|rs|java|cpp|tsx|jsx|yaml|csv)$/i.test(
                          f.name,
                        ) ||
                        paths.includes(f.name)
                      )
                        throw Error("Choose a new text or source file up to 300 KB.");
                      set(f.name, fresh);
                      edit(await f.text());
                    });
                  e.target.value = "";
                }}
              />
            </label>
            <small>Saved files are plain text. Review edits before saving.</small>
            {drafts.length > 0 && (
              <label>
                Mission drafts
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value && discard()) {
                      edit(drafts[Number(e.target.value)].body);
                      bump((n) => n + 1);
                      view("diff");
                      info("Review proposed replacement.");
                    }
                  }}
                >
                  <option value="">Review a proposal…</option>
                  {drafts.map((d, i) => (
                    <option key={i} value={i}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="bench codezone">
            <div className="bar">
              <strong>
                {path}
                {modified ? " •" : ""}
              </strong>
              <button onClick={() => view("edit")} aria-pressed={mode === "edit"}>
                Edit
              </button>
              <button onClick={() => view("diff")} aria-pressed={mode === "diff"}>
                <GitCompare />
                Review
              </button>
              {path.endsWith(".html") && (
                <button onClick={() => view("preview")} aria-pressed={mode === "preview"}>
                  Preview
                </button>
              )}
              <button
                disabled={!modified || !path || busy}
                className="primary"
                onClick={() =>
                  mode !== "diff"
                    ? view("diff")
                    : void run(async () => {
                        const result = await api<Source>("projects/save", {
                          name,
                          path,
                          base: source.base,
                          text,
                        });
                        set(path, result);
                        tree(await api<string[]>("projects/files", { name }));
                        info("Saved " + path);
                      })
                }
              >
                <Save />
                {mode === "diff" ? "Confirm save" : "Save"}
              </button>
            </div>
            {mode === "preview" ? (
              <iframe
                title="Offline HTML preview"
                sandbox=""
                srcDoc={
                  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'\">" +
                  text.replace(/<meta[^>]*>/gi, "")
                }
              />
            ) : (
              path && (
                <Suspense fallback={<p>Loading editor…</p>}>
                  <Editor
                    key={revision}
                    path={path}
                    text={text}
                    edit={edit}
                    original={mode === "diff" ? source.text : undefined}
                  />
                </Suspense>
              )
            )}
            <div className="bar">
              <small role="status">{status || text.length + " characters"}</small>
              {source.versions.length > 0 && (
                <select
                  value=""
                  aria-label="Restore checkpoint"
                  onChange={(e) => {
                    const id = e.target.value;
                    if (id && discard())
                      void run(async () => {
                        edit(await api<string>("projects/history/" + id, { name, path }));
                        bump((n) => n + 1);
                        view("diff");
                        info("Review checkpoint before saving.");
                      });
                  }}
                >
                  <option value="">Restore checkpoint…</option>
                  {source.versions.map((v) => (
                    <option value={v.id} key={v.id}>
                      {new Date(v.stamp * 1000).toLocaleString()}
                    </option>
                  ))}
                </select>
              )}
              <button onClick={() => download(new Blob([text]), path.split("/").pop()!)}>
                Download file
              </button>
            </div>
          </div>
        </div>
      )}
      <DevTools file={path} text={text} files={paths} />
    </section>
  );
}

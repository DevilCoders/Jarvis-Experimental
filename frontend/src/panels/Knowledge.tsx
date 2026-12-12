import { useEffect, useState } from "react";
import { Lock, Plus, Download, Search, ShieldCheck } from "lucide-react";
import { api } from "../services/api";
import {
  useVault,
  lock,
  unlock,
  related,
  put,
  backup,
  change,
  type Memory,
  type RecordKind,
} from "../services/vault";
import "./workbench.css";

export function Knowledge() {
  const data = useVault();
  const [exists, known] = useState<boolean>(),
    [pass, type] = useState(""),
    [restore, file] = useState<File>(),
    [err, warn] = useState(""),
    [busy, setBusy] = useState(false);
  const [search, find] = useState(""),
    [editing, edit] = useState<Memory>(),
    [graph, show] = useState(false),
    [project, setProject] = useState(""),
    [remove, confirm] = useState("");
  useEffect(() => {
    if (!data) {
      edit(undefined);
      find("");
      setProject("");
      confirm("");
      type("");
      api("vault").then(
        (box) => known(!!box),
        (e) => warn(String(e)),
      );
    } else setProject(data.project);
  }, [!!data]);
  async function run(fn: () => Promise<void>) {
    warn("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      warn(String(e));
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <form
        className="bench"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await unlock(pass, !exists, restore);
            type("");
            file(undefined);
            known(true);
          });
        }}
      >
        <h3>
          <ShieldCheck /> Encrypted memory
        </h3>
        <p>
          Project notes, preferences, corrections and conversations stay in your profile. Save your
          passphrase separately. There is no password recovery.
        </p>
        <label>
          Vault passphrase
          <input
            type="password"
            autoComplete="off"
            minLength={12}
            required
            placeholder="At least 12 characters"
            value={pass}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <details>
          <summary>Restore an encrypted backup</summary>
          <input
            type="file"
            aria-label="Encrypted backup"
            accept=".json"
            onChange={(e) => file(e.target.files?.[0])}
          />
        </details>
        {restore && (
          <p>
            Restoring replaces the current vault. Enter the backup passphrase. Automatic archive and
            recall will be off.
          </p>
        )}
        {err && <p role="alert">{err}</p>}
        <button disabled={busy || exists === undefined} className="primary">
          {restore ? "Replace vault from backup" : exists ? "Unlock vault" : "Create vault"}
        </button>
      </form>
    );
  const scoped = data.entries.filter((e) => e.project === data.project);
  const hits = related(scoped, search);
  const draft = (kind: RecordKind = "note"): Memory => ({
    id: "",
    updated: 0,
    kind,
    project: data.project,
    title: "",
    tags: "",
    text: "",
  });
  const items = hits.slice(0, 20);
  const center = (i: number) => [
    260 + 190 * Math.cos((2 * Math.PI * i) / items.length),
    160 + 125 * Math.sin((2 * Math.PI * i) / items.length),
  ];
  return (
    <div className="bench">
      <div className="bar">
        <span className="good">AES-256-GCM · {scoped.length} records</span>
        <button onClick={backup}>
          <Download />
          Encrypted backup
        </button>
        <button onClick={lock}>
          <Lock />
          Lock vault
        </button>
      </div>
      {err && <p role="alert">{err}</p>}
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await put(editing);
              edit(undefined);
              find("");
            });
          }}
        >
          <div className="duo">
            <label>
              Title
              <input
                required
                value={editing.title}
                maxLength={140}
                onChange={(e) => edit({ ...editing, title: e.target.value })}
              />
            </label>
            <label>
              Kind
              <select
                value={editing.kind}
                onChange={(e) => edit({ ...editing, kind: e.target.value as RecordKind })}
              >
                {[
                  "note",
                  "decision",
                  "preference",
                  "correction",
                  "document",
                  "conversation",
                  "mission",
                  "task",
                ].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Tags
            <input
              value={editing.tags}
              maxLength={250}
              onChange={(e) => edit({ ...editing, tags: e.target.value })}
            />
          </label>
          <label>
            Memory text
            <textarea
              rows={10}
              required
              maxLength={200000}
              value={editing.text}
              onChange={(e) => edit({ ...editing, text: e.target.value })}
            />
          </label>
          <div className="bar">
            <button type="button" onClick={() => edit(undefined)}>
              Cancel
            </button>
            {editing.id && (
              <button
                type="button"
                onClick={() =>
                  remove !== editing.id
                    ? confirm(editing.id)
                    : void run(async () => {
                        await change((d) => ({
                          ...d,
                          entries: d.entries.filter((x) => x.id !== editing.id),
                        }));
                        edit(undefined);
                      })
                }
              >
                {remove === editing.id ? "Confirm removal" : "Remove"}
              </button>
            )}
            <button disabled={busy} className="primary">
              Save memory
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="bar">
            <input
              aria-label="Memory project"
              list="projects"
              value={project}
              maxLength={80}
              onChange={(e) => setProject(e.target.value)}
            />
            <datalist id="projects">
              {[...new Set(["Personal", ...data.entries.map((m) => m.project)])].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </datalist>
            <button
              disabled={!project.trim() || busy || project.trim() === data.project}
              onClick={() => void run(() => change((d) => ({ ...d, project: project.trim() })))}
            >
              Switch project
            </button>
            <button onClick={() => edit(draft())}>
              <Plus />
              Add memory
            </button>
            <button onClick={() => show(!graph)}>{graph ? "List" : "Graph"}</button>
          </div>
          <small>
            Active project · {data.project}. This vault locks after 15 minutes without a write.
          </small>
          <label className="inline">
            <input
              type="checkbox"
              checked={data.archive}
              onChange={(e) => {
                const archive = e.target.checked;
                void run(() => change((d) => ({ ...d, archive })));
              }}
            />
            Archive new conversations in this vault
          </label>
          <label className="inline">
            <input
              type="checkbox"
              checked={data.recall}
              onChange={(e) => {
                const recall = e.target.checked;
                void run(() => change((d) => ({ ...d, recall })));
              }}
            />
            Recall matching records in private AI chat only
          </label>
          <div className="bar">
            <Search />
            <input
              aria-label="Search memory"
              placeholder="Search concepts, words and tags…"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
            <label className="file">
              Index document
              <input
                hidden
                type="file"
                accept=".txt,.md,.csv,.json,.py,.ts,.js"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f)
                    void run(async () => {
                      if (f.size > 200000 || !/\.(txt|md|csv|json|py|ts|js)$/i.test(f.name))
                        throw Error("Choose a text document up to 200 KB.");
                      const text = await f.text();
                      if (text.includes("\0")) throw Error("Only UTF-8 text is supported.");
                      edit({ ...draft("document"), title: f.name, text });
                    });
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          {graph && items.length > 0 && (
            <svg className="knowledge" viewBox="0 0 520 320">
              {items.map((m, i) => {
                const [x, y] = center(i);
                return (
                  <g key={m.id}>
                    {items.slice(i + 1).map((other, j) => {
                      const tags = other.tags.toLowerCase().split(/[ ,]+/);
                      if (
                        !m.tags
                          .toLowerCase()
                          .split(/[ ,]+/)
                          .some((t) => t && tags.includes(t))
                      )
                        return null;
                      const [dx, dy] = center(i + 1 + j);
                      return (
                        <line key={j} x1={x} y1={y} x2={dx} y2={dy} stroke="#21f7ce" opacity=".6" />
                      );
                    })}
                    <line x1={260} y1={160} x2={x} y2={y} stroke="#0f6485" />
                  </g>
                );
              })}
              {items.map((m, i) => {
                const [x, y] = center(i);
                return (
                  <g key={m.id} onClick={() => edit(m)} style={{ cursor: "pointer" }}>
                    <circle cx={x} cy={y} r={6} fill="#63ffdd" />
                    <text x={x} y={y + 17} fill="white" textAnchor="middle" fontSize="12">
                      {m.title.slice(0, 17)}
                    </text>
                    <title>{m.title}</title>
                  </g>
                );
              })}
              <text x={260} y={160} textAnchor="middle" fill="#42e8ff">
                {data.project.slice(0, 20)}
              </text>
            </svg>
          )}
          {graph && <small>Up to 20 results. Green links show shared tags.</small>}
          <div className="rows">
            {hits.slice(0, 100).map((e) => (
              <button
                key={e.id}
                onClick={() => {
                  confirm("");
                  edit(e);
                }}
              >
                <strong>{e.title}</strong>
                <small>
                  {e.kind} · {new Date(e.updated).toLocaleString()} · {e.tags}
                </small>
                <span>{e.text.slice(0, 155)}</span>
              </button>
            ))}
          </div>
          {!hits.length && (
            <p>
              {search ? "No matching records." : "Add a note or index a text document to begin."}
            </p>
          )}
        </>
      )}
    </div>
  );
}

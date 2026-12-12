import { useState } from "react";
import { ListChecks } from "lucide-react";
import { change, put, useVault, type Memory } from "../services/vault";
import type { Panel } from "./Tools";
const states = ["Backlog", "Active", "Done"] as const;
const lane = (m: Memory) => m.lane ?? "Backlog";
export const due = (m: Memory, now: number) =>
  m.kind === "task" && lane(m) !== "Done" && !!m.due && m.due <= now;
export function Board({ open }: { open: (p: Panel) => void }) {
  const vault = useVault();
  return vault ? (
    <BoardEditor
      project={vault.project}
      tasks={vault.entries.filter((m) => m.kind === "task" && m.project === vault.project)}
    />
  ) : (
    <div className="bench">
      <p>
        Task details and deadlines live inside your encrypted project. Unlock it to start tracking
        work.
      </p>
      <button onClick={() => open("Knowledge")}>Unlock encrypted memory</button>
    </div>
  );
}
function BoardEditor({ tasks, project }: { tasks: Memory[]; project: string }) {
  const [title, name] = useState(""),
    [date, time] = useState(""),
    [desc, write] = useState(""),
    [id, select] = useState(""),
    [error, warn] = useState(""),
    [busy, set] = useState(false);
  const task = tasks.find((m) => m.id === id);
  const reset = () => {
    name("");
    time("");
    write("");
    select("");
  };
  async function run(fn: () => Promise<void>) {
    warn("");
    set(true);
    try {
      await fn();
    } catch (e) {
      warn(String(e));
    } finally {
      set(false);
    }
  }
  const move = (uid: string, state: (typeof states)[number]) =>
    run(() =>
      change((d) => ({
        ...d,
        entries: d.entries.map((e) =>
          e.id === uid && e.kind === "task" && e.project === project
            ? { ...e, lane: state, updated: Date.now() }
            : e,
        ),
      })),
    );
  return (
    <section className="bench station">
      <h3>
        <ListChecks />
        Task board · {project}
      </h3>
      <small>
        Drag between columns or use the status menu. Reminders are visible while your vault is
        unlocked and the app is open.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await put({
              ...task,
              kind: "task",
              tags: task?.tags || "",
              title,
              project,
              lane: task?.lane ?? "Backlog",
              text: desc.trim() || title,
              due: date ? new Date(date).getTime() : undefined,
            });
            reset();
          });
        }}
      >
        <div className="duo">
          <label>
            Task name
            <input value={title} onChange={(e) => name(e.target.value)} required maxLength={140} />
          </label>
          <label>
            Local deadline
            <input type="datetime-local" value={date} onChange={(e) => time(e.target.value)} />
          </label>
        </div>
        <label>
          Notes
          <input value={desc} onChange={(e) => write(e.target.value)} maxLength={2000} />
        </label>
        <div className="bar">
          <button className="primary" disabled={busy || !title.trim()}>
            {task ? "Update task" : "Add task"}
          </button>
          {task && (
            <>
              <button type="button" onClick={reset}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirm("Delete this task?"))
                    void run(async () => {
                      await change((d) => ({
                        ...d,
                        entries: d.entries.filter((m) => m.id !== id),
                      }));
                      reset();
                    });
                }}
              >
                Delete task
              </button>
            </>
          )}
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="taskGrid">
        {states.map((state) => (
          <section
            className="bench tile"
            key={state}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void move(e.dataTransfer.getData("application/x-task"), state);
            }}
          >
            <strong>{state}</strong>
            {tasks
              .filter((m) => lane(m) === state)
              .sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity))
              .map((m) => (
                <div
                  key={m.id}
                  className="bench tile"
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("application/x-task", m.id)}
                >
                  <button
                    style={{ overflowWrap: "anywhere" }}
                    onClick={() => {
                      name(m.title);
                      write(m.text);
                      select(m.id);
                      time(
                        m.due
                          ? new Date(m.due - new Date(m.due).getTimezoneOffset() * 60000)
                              .toISOString()
                              .slice(0, 16)
                          : "",
                      );
                    }}
                  >
                    {m.title}
                  </button>
                  {m.due && (
                    <small style={{ color: due(m, Date.now()) ? "#ff989d" : "" }}>
                      {new Date(m.due).toLocaleString()}
                    </small>
                  )}
                  <select
                    disabled={busy}
                    aria-label={"Status of " + m.title}
                    value={state}
                    onChange={(e) => void move(m.id, e.target.value as (typeof states)[number])}
                  >
                    {states.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
              ))}
          </section>
        ))}
      </div>
    </section>
  );
}

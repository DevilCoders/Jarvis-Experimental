import { useEffect, useState, useSyncExternalStore } from "react";
import {
  api,
  type Config,
  type Metrics,
  type Pipeline,
  type FlowNode,
  type Reply,
} from "../services/api";
import type { SaveConfig } from "./Tools";
let events: string[] = [];
const observers = new Set<() => void>();
const subscribe = (fn: () => void) => {
  observers.add(fn);
  return () => {
    observers.delete(fn);
  };
};
const history = () => events;
const pending = new Map<string, AbortController>(),
  lastRun = new Map<string, number>(),
  raised = new Set<string>();
let sample: Metrics | undefined;
function log(message: string) {
  events = [new Date().toLocaleTimeString() + " · " + message, ...events].slice(0, 100);
  observers.forEach((fn) => fn());
}
function check(key: "cpu" | "ram" | "always", value: number) {
  return key === "always" || (!!sample && sample[key] >= value);
}
async function run(plan: Pipeline, config: Config, preview = false) {
  if (pending.has(plan.id)) return;
  const control = new AbortController();
  pending.set(plan.id, control);
  const say = (s: string) => log(plan.name + " · " + s);
  const groups: FlowNode[][] = [];
  for (const node of plan.nodes) {
    if (!groups.length || !node.parallel) groups.push([]);
    groups.at(-1)!.push(node);
  }
  say(preview ? "Simulation" : "Started");
  try {
    for (const [i, group] of groups.entries()) {
      const work = async (node: FlowNode) => {
        const flow = config.workflows.find((f) => f.id === node.workflow);
        if (!flow) throw Error("Missing workflow.");
        if (!check(node.condition, node.threshold)) {
          say("Skipped " + flow.name);
          return;
        }
        if (preview) {
          say(
            "Stage " +
              (i + 1) +
              " · would run " +
              flow.name +
              " × " +
              node.repeat +
              (node.approval ? " after approval" : ""),
          );
          return;
        }
        if (
          node.approval &&
          !window.confirm("Run local briefing “" + flow.name + "” × " + node.repeat + "?")
        )
          throw Error("Approval declined.");
        for (let j = 0; j < node.repeat; j++) {
          for (let n = 0; n <= node.retries; n++) {
            if (control.signal.aborted) return;
            try {
              const answer = await api<Reply>("query", {
                text: "run " + flow.name,
                source: "local",
              });
              if (answer.method !== "workflow" || answer.match !== flow.id)
                throw Error("Check enabled steps for " + flow.name);
              say(flow.name + " · " + answer.response);
              break;
            } catch (e) {
              if (n === node.retries) throw e;
              say("Retry " + (n + 1) + " · " + flow.name);
              await new Promise((r) => setTimeout(r, 500 * (n + 1)));
            }
          }
        }
      };
      if (control.signal.aborted) break;
      const results = await Promise.allSettled(group.map(work));
      for (const result of results) if (result.status === "rejected") throw result.reason;
    }
    say(control.signal.aborted ? "Cancelled" : preview ? "Simulation complete" : "Completed");
  } catch (e) {
    say("Stopped · " + String(e));
  } finally {
    pending.delete(plan.id);
  }
}
export function usePipelines(
  config: Config | undefined,
  metrics: Metrics | undefined,
  awake: boolean,
) {
  useEffect(() => {
    sample = metrics;
    if (!config || !metrics || !awake) return;
    for (const plan of config.pipelines) {
      if (!plan.enabled || plan.trigger === "manual") continue;
      const hit = plan.trigger === "startup" || check(plan.trigger, plan.threshold);
      if (!hit) {
        raised.delete(plan.id);
        continue;
      }
      if (!raised.has(plan.id) && Date.now() - (lastRun.get(plan.id) ?? 0) > 60000) {
        raised.add(plan.id);
        lastRun.set(plan.id, Date.now());
        void run(plan, config);
      }
    }
  }, [config, metrics, awake]);
  return useSyncExternalStore(subscribe, history);
}
export function Pipelines({
  config,
  save,
  back,
}: {
  config: Config;
  save: SaveConfig;
  back: () => void;
}) {
  const events = useSyncExternalStore(subscribe, history);
  const fresh = (): Pipeline => ({
    id: crypto.randomUUID(),
    name: "System briefing",
    trigger: "manual",
    threshold: 80,
    enabled: true,
    nodes: [],
  });
  const [plan, set] = useState<Pipeline>(config.pipelines[0] ?? fresh()),
    [status, info] = useState("");
  const node = (i: number, patch: Partial<FlowNode>) =>
    set({ ...plan, nodes: plan.nodes.map((n, j) => (i === j ? { ...n, ...patch } : n)) });
  function move(i: number, j: number) {
    if (
      i === j ||
      j < 0 ||
      j >= plan.nodes.length ||
      !Number.isInteger(i) ||
      i < 0 ||
      i >= plan.nodes.length
    )
      return;
    const list = plan.nodes.slice();
    list.splice(j, 0, ...list.splice(i, 1));
    set({ ...plan, nodes: list });
  }
  async function commit(remove = false) {
    const rest = config.pipelines.filter((p) => p.id !== plan.id);
    try {
      await save({ ...config, pipelines: remove ? rest : [...rest, plan] });
      if (remove) set(rest[0] ?? fresh());
      info(remove ? "Removed" : "Saved automation");
    } catch (e) {
      info(String(e));
    }
  }
  return (
    <div className="bench station">
      <div className="bar">
        <button onClick={back}>Briefings</button>
        <h3>Visual automation</h3>
        <select
          aria-label="Saved automation"
          value={plan.id}
          onChange={(e) => set(config.pipelines.find((p) => p.id === e.target.value) ?? fresh())}
        >
          <option value="">New automation</option>
          {config.pipelines.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button onClick={() => set(fresh())}>New automation</button>
      </div>
      {!config.workflows.length && (
        <p>Create a read-only briefing first. Each node runs one saved briefing.</p>
      )}
      <div className="bar">
        <input
          aria-label="Automation name"
          value={plan.name}
          onChange={(e) => set({ ...plan, name: e.target.value })}
        />
        <select
          aria-label="Automation trigger"
          value={plan.trigger}
          onChange={(e) => set({ ...plan, trigger: e.target.value as Pipeline["trigger"] })}
        >
          <option value="manual">Manual trigger</option>
          <option value="startup">First active sample</option>
          <option value="cpu">CPU rises to</option>
          <option value="ram">RAM rises to</option>
        </select>
        {["cpu", "ram"].includes(plan.trigger) && (
          <label className="inline">
            <input
              aria-label="Trigger threshold"
              type="number"
              min={1}
              max={100}
              value={plan.threshold}
              onChange={(e) => set({ ...plan, threshold: +e.target.value })}
            />
            %
          </label>
        )}
        <label className="inline">
          <input
            type="checkbox"
            checked={plan.enabled}
            onChange={(e) => set({ ...plan, enabled: e.target.checked })}
          />
          Enable events
        </label>
      </div>
      <small>
        Drag nodes to reorder. A parallel group finishes before the next stage begins. Simulation
        evaluates conditions without running any steps.
      </small>
      {plan.nodes.map((n, i) => (
        <div
          key={i}
          className="tile"
          draggable
          onDragStart={(e) => e.dataTransfer.setData("application/x-jarvis-node", String(i))}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            move(parseInt(e.dataTransfer.getData("application/x-jarvis-node")), i);
          }}
        >
          <div className="bar">
            <strong>
              {i + 1} {i ? (n.parallel ? "∥" : "↓") : "●"}
            </strong>
            <select
              aria-label={"Workflow " + (i + 1)}
              value={n.workflow}
              onChange={(e) => node(i, { workflow: e.target.value })}
            >
              {config.workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Condition"
              value={n.condition}
              onChange={(e) => node(i, { condition: e.target.value as FlowNode["condition"] })}
            >
              <option value="always">Always</option>
              <option value="cpu">If CPU ≥</option>
              <option value="ram">If RAM ≥</option>
            </select>
            {n.condition !== "always" && (
              <input
                aria-label="Threshold"
                type="number"
                min={1}
                max={100}
                value={n.threshold}
                onChange={(e) => node(i, { threshold: +e.target.value })}
              />
            )}
            <button disabled={!i} onClick={() => move(i, i - 1)}>
              ↑
            </button>
            <button disabled={i === plan.nodes.length - 1} onClick={() => move(i, i + 1)}>
              ↓
            </button>
            <button onClick={() => set({ ...plan, nodes: plan.nodes.filter((_, k) => k !== i) })}>
              Remove
            </button>
          </div>
          <div className="bar">
            <label className="inline">
              Repeat
              <select value={n.repeat} onChange={(e) => node(i, { repeat: +e.target.value })}>
                {[1, 2, 3, 4, 5].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="inline">
              Retries
              <select value={n.retries} onChange={(e) => node(i, { retries: +e.target.value })}>
                {[0, 1, 2].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {i > 0 && (
              <label className="inline">
                <input
                  type="checkbox"
                  checked={n.parallel}
                  onChange={(e) => node(i, { parallel: e.target.checked })}
                />
                Parallel with previous
              </label>
            )}
            <label className="inline">
              <input
                type="checkbox"
                checked={n.approval}
                onChange={(e) => node(i, { approval: e.target.checked })}
              />
              Ask before running
            </label>
          </div>
        </div>
      ))}
      <div className="bar">
        <button
          disabled={!config.workflows.length || plan.nodes.length >= 12}
          onClick={() =>
            set({
              ...plan,
              nodes: [
                ...plan.nodes,
                {
                  workflow: config.workflows[0].id,
                  repeat: 1,
                  retries: 0,
                  parallel: false,
                  approval: false,
                  condition: "always",
                  threshold: 80,
                },
              ],
            })
          }
        >
          Add node
        </button>
        <button disabled={!plan.nodes.length} onClick={() => void run(plan, config, true)}>
          Simulate
        </button>
        {pending.has(plan.id) ? (
          <button onClick={() => pending.get(plan.id)?.abort()}>Stop run</button>
        ) : (
          <button disabled={!plan.nodes.length} onClick={() => void run(plan, config)}>
            Run automation
          </button>
        )}
        <button className="primary" disabled={!plan.nodes.length} onClick={() => void commit()}>
          Save automation
        </button>
        {config.pipelines.some((p) => p.id === plan.id) && (
          <button
            onClick={() => {
              if (window.confirm("Delete this automation?")) void commit(true);
            }}
          >
            Delete automation
          </button>
        )}
      </div>
      <span role="status">{status}</span>
      <div className="rows">
        {events.map((line, i) => (
          <div className="log" key={i}>
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}

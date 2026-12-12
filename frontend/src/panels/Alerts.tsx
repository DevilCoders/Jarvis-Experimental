import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import type { Config, Metrics } from "../services/api";
import { detector, keys, type Signal, type Limits } from "../services/signals";
import type { SaveConfig, Panel } from "./Tools";
const advice = {
  cpu: "Check for a recent build or background job. Review the process list before interrupting work.",
  ram: "Review the largest resident processes. Save your changes before closing unused programs.",
  gpu: "Inspect running GPU workloads and consider staggering concurrent jobs.",
  vram: "Check loaded models. A smaller context window can reduce memory pressure when supported.",
  disk: "Review free space on the profile drive. Back up important work before removing old builds.",
  temp: "Pause intensive jobs and check the host cooling system.",
};
export function useAlerts(
  metrics: Metrics | undefined,
  limits: Limits | undefined,
  awake: boolean,
) {
  const [events, add] = useState<Signal[]>([]),
    [until, set] = useState(0),
    [unread, count] = useState(0);
  const check = useRef(detector());
  useEffect(() => {
    if (!metrics || !limits || !awake || Date.now() < until) {
      check.current = detector();
      return;
    }
    const list = check.current(metrics, limits, Date.now());
    if (list.length) {
      add((old) => [...list, ...old].slice(0, 100));
      count((n) => n + list.length);
    }
  }, [metrics, limits, awake, until]);
  return {
    events,
    unread,
    until,
    read: () => count(0),
    snooze: () => {
      set(until > Date.now() ? 0 : Date.now() + 3600000);
      count(0);
    },
    clear: () => {
      count(0);
      add([]);
    },
  };
}
export function Alerts({
  config,
  save,
  open,
  feed,
}: {
  config: Config;
  save: SaveConfig;
  open: (name: Panel) => void;
  feed: ReturnType<typeof useAlerts>;
}) {
  const [options, edit] = useState(config.settings.alerts),
    [note, notify] = useState("");
  useEffect(() => feed.read(), [feed.events]);
  return (
    <section className="bench">
      <h3>
        <Bell />
        System alerts
      </h3>
      <small>
        Watch for sustained resource pressure while J.A.R.V.I.S. is open. Samples arrive about every
        two seconds. Unavailable sensors are skipped. No changes are made to your computer.
      </small>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await save({ ...config, settings: { ...config.settings, alerts: options } });
            notify("Saved alert settings");
          } catch (e) {
            notify(String(e));
          }
        }}
      >
        <label className="inline">
          <input
            type="checkbox"
            checked={options.enabled}
            onChange={(e) => edit({ ...options, enabled: e.target.checked })}
          />
          Enable monitoring
        </label>
        <div className="duo">
          {[...keys, "samples" as const].map((key) => (
            <label key={key}>
              {key === "samples"
                ? "Consecutive samples"
                : key === "temp"
                  ? "CPU temperature · °C"
                  : key.toUpperCase() + " · %"}
              <input
                type="number"
                required
                min={key === "samples" ? 2 : 1}
                max={key === "samples" ? 30 : key === "temp" ? 130 : 100}
                value={options[key] || ""}
                onChange={(e) => edit({ ...options, [key]: Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
        <div className="bar">
          <button className="primary">Save alerts</button>
          <button type="button" onClick={feed.snooze}>
            {feed.until > Date.now() ? "Resume now" : "Snooze one hour"}
          </button>
          <button type="button" onClick={() => open("Infrastructure")}>
            Inspect infrastructure
          </button>
          <button type="button" onClick={feed.clear}>
            Clear timeline
          </button>
        </div>
        {note}
      </form>
      <h3>Session timeline · {feed.events.length}</h3>
      {feed.events.map(({ key, at, value, limit, recovery }, i) => (
        <div className="tile" key={i}>
          <strong>
            {new Date(at).toLocaleTimeString()} · {key.toUpperCase()}{" "}
            {recovery ? "recovered" : "high"} · {value}
            {key === "temp" ? "°C" : "%"} · limit {limit}
          </strong>
          {!recovery && <p>{advice[key]}</p>}
        </div>
      ))}
    </section>
  );
}

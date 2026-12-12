import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api, type AI } from "../services/api";
import { download } from "./Builder";
type Event = { operation: string; status: number; method: string; ms: number; at: number };
export function Audit({ ai }: { ai: AI }) {
  const [events, set] = useState<Event[]>([]),
    [query, type] = useState(""),
    [failed, filter] = useState(false),
    [error, warn] = useState("");
  async function load(clear = false) {
    try {
      warn("");
      set(await api(clear ? "audit/clear" : "audit", clear ? {} : undefined));
    } catch (e) {
      warn(String(e));
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const rows = events.filter(
    (e) => (!failed || e.status >= 400) && e.operation.includes(query.toLowerCase()),
  );
  return (
    <section className="bench">
      <h3>
        <ShieldCheck />
        Privacy and activity
      </h3>
      <div className="duo">
        <div className="tile">
          <strong>{ai.private_only ? "Private-only mode" : "Standard mode"}</strong>
          <p>
            {ai.active} ·{" "}
            {ai.routing === "off"
              ? "manual only"
              : ai.routing === "typed"
                ? "typed fallback"
                : "voice and typed fallback"}
          </p>
        </div>
        <div className="tile">
          <strong>Credential sources</strong>
          {Object.entries(ai.credentials).map(([provider, value]) => (
            <div key={provider}>
              {provider} · {value}
            </div>
          ))}
        </div>
      </div>
      <small>
        The last 250 completed local API operations, excluding background polling and this view. The
        service keeps metadata in memory only. Native terminal activity and external processes are
        outside this log.
      </small>
      <div className="bar">
        <input
          aria-label="Filter activity"
          placeholder="Filter by operation"
          value={query}
          onChange={(e) => type(e.target.value)}
        />
        <label className="inline">
          <input type="checkbox" checked={failed} onChange={(e) => filter(e.target.checked)} />
          Errors only
        </label>
        <button onClick={() => void load()}>Refresh</button>
        <button
          onClick={() => download(new Blob([JSON.stringify(rows, null, 2)]), "api-events.json")}
        >
          Export filtered log
        </button>
        <button onClick={() => void load(true)}>Clear session activity</button>
      </div>
      <strong>{rows.length} events</strong>
      {error && <p role="alert">{error}</p>}
      <div className="rows">
        {rows.map((event, i) => (
          <div className="bar tile" key={i}>
            <small>{new Date(event.at).toLocaleTimeString()}</small>
            {event.method}
            <strong>{event.operation}</strong>
            <span style={{ color: event.status >= 400 ? "#ff8b89" : "#51ffb9" }}>
              {event.status}
            </span>{" "}
            · {event.ms} ms
          </div>
        ))}
      </div>
    </section>
  );
}

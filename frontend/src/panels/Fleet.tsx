import { useEffect, useState } from "react";
import { api, type Metrics } from "../services/api";
import { publishPins, type Pin } from "../visuals/network";
import { Activity, RefreshCw } from "lucide-react";
type Sample = {
  timestamp: number;
  disk: number;
  free: number;
  up: number;
  sent: number;
  received: number;
  battery: number | null;
  tools: Record<string, boolean>;
  processes: { name: string; pid: number; mb: number }[];
  monitors: boolean;
};
const points: Metrics[] = [];
export function recordMetrics(sample: Metrics) {
  points.push(sample);
  if (points.length > 180) points.shift();
}
function Graph({
  label,
  field,
  color,
}: {
  label: string;
  field: "cpu" | "ram" | "gpu" | "vram";
  color: string;
}) {
  const value = points.at(-1)?.[field];
  const d = points
    .map((m, i) =>
      [(i * 400) / Math.max(1, points.length - 1), 90 - (m[field] ?? 0) * 0.8].join(","),
    )
    .join(" ");
  return (
    <div className="tile">
      <div className="bar">
        <strong>{label}</strong>
        {value == null ? "N/A" : value + "%"}
      </div>
      <svg
        style={{ width: "100%", height: "85px" }}
        viewBox="0 0 400 95"
        preserveAspectRatio="none"
        aria-label={label + " history"}
      >
        {[10, 50, 90].map((y) => (
          <path key={y} d={"M0 " + y + " h400"} stroke="#113847" />
        ))}
        {value != null && <polyline points={d} strokeWidth="2" fill="none" stroke={color} />}
      </svg>
    </div>
  );
}
let pins: Pin[] = [];
export function Fleet({ terminal }: { terminal: () => void }) {
  const [rows, set] = useState<Sample[]>([]),
    [err, warn] = useState(""),
    [busy, wait] = useState(false),
    [filter, search] = useState(""),
    [services, show] = useState(pins);
  useEffect(() => {
    let closed = false;
    const tick = () =>
      api<Sample>("fleet").then(
        (s) => {
          if (!closed) set((old) => [s, ...old.slice(0, 1)]);
        },
        (e) => warn(String(e)),
      );
    void tick();
    const timer = setInterval(tick, 4000);
    return () => {
      closed = true;
      clearInterval(timer);
    };
  }, []);
  const [s, p] = rows;
  const delta = (key: "sent" | "received") =>
    p && s.timestamp > p.timestamp
      ? Math.max(0, (s[key] - p[key]) / 1024 / (s.timestamp - p.timestamp)).toFixed(1) + " KiB/s"
      : "Measuring…";
  async function check() {
    warn("");
    wait(true);
    try {
      pins = await api<Pin[]>("fleet/check", {});
      show(pins);
      publishPins(pins);
    } catch (e) {
      warn(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="bench station">
      <div className="bar">
        <h3>
          <Activity />
          Infrastructure
        </h3>
        <small>Last {points.length} samples · session only</small>
        <button onClick={terminal}>Operations terminal</button>
      </div>
      {err && <p role="alert">{err}</p>}
      <div className="duo">
        {(["cpu", "ram", "gpu", "vram"] as const).map((field, i) => (
          <Graph
            key={field}
            field={field}
            label={field.toUpperCase()}
            color={["#19cfff", "#48efb4", "#ffb14d", "#b0abff"][i]}
          />
        ))}
      </div>
      {s && (
        <>
          <div className="duo">
            <div className="tile">
              <strong>Host · {Math.floor(s.up / 3600)} h uptime</strong>
              <span>
                Profile disk · {s.disk}% used · {s.free} GiB free
              </span>
              <span>
                Network · ↓ {delta("received")} · ↑ {delta("sent")}
              </span>
              <small>Battery · {s.battery == null ? "N/A" : s.battery + "%"}</small>
              <input
                aria-label="Filter processes"
                placeholder="Largest 35 processes"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
              <div className="rows" style={{ maxHeight: 165 }}>
                {s.processes
                  .filter((p) => p.name.toLowerCase().includes(filter.toLowerCase()))
                  .map((p) => (
                    <div key={p.pid}>
                      {p.name} · PID {p.pid} · {p.mb} MiB
                    </div>
                  ))}
              </div>
            </div>
            <div className="tile">
              <strong>Host tools</strong>
              <div className="bar">
                {Object.entries(s.tools).map(([k, yes]) => (
                  <span className={yes ? "good" : ""} key={k}>
                    {k} {yes ? "✓" : "—"}
                  </span>
                ))}
              </div>
              <small>
                Installed CLI tools. Use the approved desktop terminal for status and management.
              </small>
              <strong>Service locations</strong>
              {s.monitors ? (
                <button disabled={busy} onClick={() => void check()}>
                  <RefreshCw />
                  Check configured services
                </button>
              ) : (
                <small>
                  Configure JARVIS_MONITORS before launch. External checks are unavailable in
                  private-only mode.
                </small>
              )}
              {services.map((m, i) => (
                <div key={i}>
                  {m.name} · {m.status || "Unreachable"} · {m.ms} ms
                </div>
              ))}
              {!!services.length && (
                <button
                  onClick={() => {
                    pins = [];
                    show([]);
                    publishPins([]);
                  }}
                >
                  Clear globe markers
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

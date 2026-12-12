import { useState } from "react";
import { api } from "../services/api";
import { Lightbulb } from "lucide-react";
export function Lights({ locked }: { locked: boolean }) {
  const [state, set] = useState<Record<string, string>>({}),
    [error, warn] = useState(""),
    [busy, start] = useState(false);
  async function refresh(entity?: string) {
    warn("");
    start(true);
    try {
      if (entity) {
        const action = state[entity] === "on" ? "turn_off" : "turn_on";
        if (!confirm(action.replace("_", " ") + " " + entity + " through Home Assistant?")) return;
        await api("home/light", { entity, action });
      }
      set(await api("home/status", {}));
    } catch (e) {
      warn(String(e));
    } finally {
      start(false);
    }
  }
  return (
    <section className="bench">
      <h3>
        <Lightbulb />
        Home Assistant · lighting
      </h3>
      {locked ? (
        <p>Home Assistant is disabled in private-only mode.</p>
      ) : (
        <>
          <p>
            Only lights listed in JARVIS_HA_LIGHTS are available. Configure the server URL and
            access token outside the app. Each change requires confirmation.
          </p>
          <small>
            JARVIS_HA_URL · HTTPS or loopback HTTP
            <br />
            JARVIS_HA_TOKEN · long-lived access token
            <br />
            JARVIS_HA_LIGHTS · comma-separated light IDs
          </small>
          <button disabled={busy} onClick={() => void refresh()}>
            Read light states
          </button>
          {Object.entries(state).map(([id, value]) => (
            <div key={id} className="bar tile">
              <strong>{id}</strong> · {value}
              <button disabled={busy || value === "unavailable"} onClick={() => void refresh(id)}>
                Turn {value === "on" ? "off" : "on"}
              </button>
            </div>
          ))}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}

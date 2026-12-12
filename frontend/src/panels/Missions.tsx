import { useState } from "react";
import { launch, useMissions, cancelJob, discardJobs, plans } from "../services/missions";
import { download } from "./Builder";
import type { AI } from "../services/api";
import { Play, Square, Layers } from "lucide-react";
export function Missions({ ai, configure }: { ai: AI; configure: () => void }) {
  const jobs = useMissions();
  const [mode, pick] = useState("Engineering"),
    [text, write] = useState(""),
    [chosen, select] = useState(""),
    [err, warn] = useState("");
  const selected = jobs.find((j) => j.id === chosen) ?? jobs[0];
  const plan =
    mode === "Automatic"
      ? /fix|error|crash|debug/i.test(text)
        ? "Diagnosis"
        : /review|test/i.test(text)
          ? "Review"
          : /code|build|create/i.test(text)
            ? "Engineering"
            : "Council"
      : mode;
  const count = plans[plan].flat().length;
  return (
    <section className="bench station">
      <div className="bar">
        <h3>
          <Layers />
          Mission control
        </h3>
        <button onClick={configure}>
          {ai.active} · {ai.profiles[ai.active].model}
        </button>
        <small>Up to 3 concurrent missions</small>
      </div>
      <div className="ide">
        <div className="tile explorer">
          <strong>Session timeline</strong>
          {jobs.map((j) => (
            <button key={j.id} aria-pressed={j.id === selected?.id} onClick={() => select(j.id)}>
              {j.title} · {j.state}
              <br />
              {j.description.slice(0, 42)}
            </button>
          ))}
          <button onClick={discardJobs} disabled={!jobs.some((j) => j.state !== "running")}>
            Clear finished
          </button>
        </div>
        <div className="bench">
          <div className="bar">
            {["Automatic", ...Object.keys(plans)].map((t) => (
              <button key={t} aria-pressed={mode === t} onClick={() => pick(t)}>
                {t}
              </button>
            ))}
          </div>
          <textarea
            rows={4}
            maxLength={7600}
            aria-label="Mission objective"
            placeholder="Describe an objective, constraints and acceptance tests…"
            value={text}
            onChange={(e) => write(e.target.value)}
          />
          <small>{plans[plan].map((g) => g.join(" + ")).join(" → ")}</small>
          <small>
            Each role is a separate model request. Proposals pass to later stages on the same saved
            profile. No tools run. Charges may apply. Closing this panel keeps the job running until
            you quit.
          </small>
          <div className="bar">
            <button
              className="primary"
              disabled={!text.trim()}
              onClick={() => {
                try {
                  select(launch(ai, plan, text.trim()));
                  write("");
                  warn("");
                } catch (e) {
                  warn(String(e));
                }
              }}
            >
              <Play />
              Start {count} requests · {ai.active}
            </button>
          </div>
          {err && <p role="alert">{err}</p>}
          {selected && (
            <>
              <h3>
                {selected.title} · {selected.state}
              </h3>
              <div className="bar">
                <small>
                  {new Date(selected.start).toLocaleTimeString()} · {selected.provider} /{" "}
                  {selected.model}
                </small>
                {selected.state === "running" ? (
                  <button onClick={() => cancelJob(selected.id)}>
                    <Square />
                    Stop mission
                  </button>
                ) : (
                  <>
                    <button
                      disabled={selected.provider !== ai.active}
                      onClick={() => {
                        pick(selected.title);
                        write(selected.description);
                      }}
                    >
                      Reuse objective
                    </button>
                    <button
                      onClick={() =>
                        download(new Blob([JSON.stringify(selected, null, 2)]), "mission.json")
                      }
                    >
                      Export transcript
                    </button>
                  </>
                )}
              </div>
              <div>{selected.description}</div>
              {selected.notice && <span role="alert">{selected.notice}</span>}
              {selected.steps.map((s, i) => (
                <details
                  className="tile"
                  key={selected.id + i}
                  open={
                    s.state === "failed" || (s.state === "done" && i === selected.steps.length - 1)
                  }
                >
                  <summary>
                    {i + 1} · {s.role} · {s.state}{" "}
                    {s.end && s.start ? ((s.end - s.start) / 1000).toFixed(2) + " s" : ""}
                  </summary>
                  {s.answer && <pre>{s.answer}</pre>}
                </details>
              ))}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

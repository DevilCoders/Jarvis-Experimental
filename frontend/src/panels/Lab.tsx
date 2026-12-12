import { useEffect, useRef, useState } from "react";
import { FlaskConical } from "lucide-react";
import { request, type AI, type Reply } from "../services/api";
import { download } from "./Builder";

type Result = {
  alias: string;
  prompt: string;
  expected?: string;
  pass?: boolean;
  ms: number;
  response: string;
  tokens?: number;
  confirmed?: boolean;
  requested?: Record<string, number>;
};

export function Lab({ ai, close }: { ai: AI; close: () => void }) {
  const [primary, setA] = useState(ai.profiles.private.model),
    [secondary, setB] = useState(""),
    [suite, write] = useState("What is 6 × 7? Reply in digits. | 42"),
    [options, enable] = useState(false),
    [values, configure] = useState({
      temperature: 0.3,
      top_p: 0.95,
      max_tokens: 512,
      context: 4096,
    });
  const [running, setRunning] = useState(false),
    [rows, record] = useState<Result[]>([]),
    [message, notify] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const cases = suite
    .trim()
    .split("\n")
    .filter((s) => s.trim())
    .map((s) => s.split("|").map((p) => p.trim()));
  const aliases = [...new Set([primary.trim(), secondary.trim()].filter(Boolean))];
  const total = cases.length * aliases.length;
  async function benchmark() {
    const c = new AbortController();
    controller.current = c;
    setRunning(true);
    record([]);
    notify("");
    let count = 0;
    try {
      for (const [prompt, expected] of cases) {
        for (const alias of aliases) {
          const start = performance.now();
          const requested = options ? values : undefined;
          const res = await request(
            "ai/ask",
            {
              provider: "private",
              target: ai.profiles.private,
              text: prompt,
              experiment: { alias, options: requested },
            },
            c.signal,
          );
          const {
            response,
            output_tokens,
            options_applied,
          }: Reply & { output_tokens?: number; options_applied?: boolean } = await res.json();
          const ms = Math.max(1, Math.round(performance.now() - start));
          const row = {
            alias,
            prompt,
            expected,
            pass: expected ? response.toLowerCase().includes(expected.toLowerCase()) : undefined,
            ms,
            response,
            tokens: output_tokens,
            confirmed: options_applied,
            requested,
          };
          record((prior) => [...prior, row]);
          notify(++count + " of " + total + " complete");
        }
      }
    } catch (e) {
      notify(c.signal.aborted ? "Stopped" : String(e));
    } finally {
      setRunning(false);
      controller.current = null;
    }
  }
  return (
    <section className="bench">
      <div className="bar">
        <h3>
          <FlaskConical />
          Private inference lab
        </h3>
        <button onClick={close}>Back to private runtime</button>
      </div>
      <small>
        Each prompt goes directly to your local process. Use model aliases defined by your runtime.
        No history or vault context is included.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void benchmark();
        }}
      >
        <fieldset disabled={running} className="bench">
          <div className="duo">
            {[primary, secondary].map((s, i) => (
              <label key={i}>
                {i ? "Compare with" : "Model alias"}
                <input
                  required={!i}
                  maxLength={100}
                  pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]*"
                  placeholder="Optional alias"
                  value={s}
                  onChange={(e) => (i ? setB : setA)(e.target.value)}
                />
              </label>
            ))}
          </div>
          <label>
            Evaluation prompts · one per line, up to 10
            <textarea
              required
              rows={3}
              value={suite}
              maxLength={16000}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <small>
            Append | and an optional expected phrase. Scoring uses a case-insensitive substring
            match.
          </small>
          <label className="inline">
            <input type="checkbox" checked={options} onChange={(e) => enable(e.target.checked)} />{" "}
            Request sampling options
          </label>
          {options && (
            <div className="duo">
              {(Object.keys(values) as (keyof typeof values)[]).map((field, i) => (
                <label key={field}>
                  {["Temperature", "Top P", "Maximum output tokens", "Context window"][i]}
                  <input
                    type="number"
                    required
                    min={[0, 0.01, 1, 256][i]}
                    max={[2, 1, 65536, 1048576][i]}
                    step={i < 2 ? 0.01 : 1}
                    value={values[field]}
                    onChange={(e) => configure({ ...values, [field]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
          )}
          <button
            className="primary"
            disabled={!total || cases.length > 10 || cases.some((c) => !c[0] || c.length > 2)}
          >
            Benchmark {total} requests
          </button>
        </fieldset>
      </form>
      <div className="bar">
        <strong>{message}</strong>
        {running && <button onClick={() => controller.current?.abort()}>Stop benchmark</button>}
        {rows.length > 0 && (
          <button
            onClick={() => download(new Blob([JSON.stringify(rows, null, 2)]), "evaluation.json")}
          >
            Export prompts and results
          </button>
        )}
      </div>
      {[...new Set(rows.map((r) => r.alias))].map((alias) => {
        const group = rows.filter((r) => r.alias === alias);
        return (
          <small key={alias}>
            {alias} · mean {Math.round(group.reduce((sum, r) => sum + r.ms, 0) / group.length)} ms ·{" "}
            {group.filter((r) => r.pass).length}/{group.filter((r) => r.expected).length} checks
            passed
          </small>
        );
      })}
      {rows.map((r, i) => (
        <details key={i}>
          <summary>
            {r.alias} · {r.pass == null ? "Unscored" : r.pass ? "Pass" : "Miss"} · {r.ms} ms ·{" "}
            {r.tokens
              ? Math.round((1000 * r.tokens) / r.ms) + " tokens/s"
              : Math.round((1000 * r.response.length) / r.ms) + " chars/s"}{" "}
            {r.requested && (r.confirmed ? "· options confirmed" : "· options unconfirmed")}
          </summary>
          <pre>
            {r.prompt}
            {"\n\n"}
            {r.response}
          </pre>
        </details>
      ))}
    </section>
  );
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AudioBus } from "../services/audio";
import {
  Download,
  Upload,
  Plus,
  Trash2,
  X,
  Save,
  Check,
  ArrowLeft,
  Search,
  Play,
  Copy,
} from "lucide-react";
import {
  api,
  type Boot,
  type Config,
  type Rule,
  type Reply,
  type Turn,
  type Metrics,
} from "../services/api";

export type Panel =
  | "Research"
  | "Web Search"
  | "Lighting"
  | "Activity"
  | "Find tools"
  | "Task board"
  | "Alerts"
  | "Deployments"
  | "Plugins"
  | "Knowledge"
  | "Builder"
  | "Missions"
  | "Infrastructure"
  | "Terminal"
  | "AI providers"
  | "Code Generation"
  | "Debug & Analyze"
  | "Codex"
  | "Custom Workflows"
  | "Automation"
  | "Queries"
  | "Settings"
  | "Memory"
  | "Logs"
  | "System Control"
  | "Calculator"
  | "Browser"
  | "Clear"
  | "Chat";
export type SaveConfig = (data: Config) => Promise<Config>;

export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className="dialog" role="dialog" aria-modal aria-label={title}>
        <h2>
          {title}
          <button aria-label="Close panel" onClick={close}>
            <X />
          </button>
        </h2>
        <div className="dialogContent">{children}</div>
      </section>
    </div>
  );
}
export function QueryEditor({ boot, save }: { boot: Boot; save: SaveConfig }) {
  const { config, actions } = boot;
  const [search, filter] = useState(""),
    [edit, setEdit] = useState<Rule>(),
    [remove, setRemove] = useState("");
  const [test, setTest] = useState(""),
    [result, setResult] = useState<Reply>();
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [incoming, setIncoming] = useState<Config>();
  const [busy, setBusy] = useState(false);
  const find = config.rules.filter((r) =>
    [r.id, r.category, ...r.patterns, ...r.responses]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const isNew = !config.rules.some((r) => r.id === edit?.id);
  async function commit(data: Config, message = "Query saved") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await save(data);
      setEdit(undefined);
      setRemove("");
      setIncoming(undefined);
      setNotice(message);
      setResult(undefined);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  function update(rule: Rule) {
    const rules = config.rules.filter((r) => r.id !== rule.id);
    rules.splice(
      Math.max(
        0,
        config.rules.findIndex((r) => r.id === rule.id),
      ),
      0,
      rule,
    );
    return commit({ ...config, rules });
  }
  function download(backup: boolean) {
    const data = backup ? config : config.rules;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    a.download = "jarvis-" + (backup ? "backup" : "queries") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function upload(file?: File) {
    if (!file) return;
    setError("");
    setNotice("");
    try {
      if (file.size > 4000000) throw Error("File exceeds 4 MB");
      const data = JSON.parse(await file.text());
      if (Array.isArray(data)) setIncoming({ ...config, rules: data });
      else if (data?.settings && Array.isArray(data.rules)) setIncoming(data);
      else throw Error("Expected a rule array or backup");
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {edit ? (
        <form
          className="edit"
          onSubmit={(e) => {
            e.preventDefault();
            void update({
              ...edit,
              patterns: edit.patterns.filter((s) => s.trim()),
              responses: edit.responses.filter((s) => s.trim()),
            });
          }}
        >
          <div className="tools">
            <button
              type="button"
              onClick={() => {
                setEdit(undefined);
                setError("");
              }}
            >
              <ArrowLeft />
              All queries
            </button>
            <b>{isNew ? "New query" : edit.id}</b>
          </div>
          <div className="two">
            <label>
              Trigger phrases · one per line
              <textarea
                required
                rows={5}
                value={edit.patterns.join("\n")}
                onChange={(e) => setEdit({ ...edit, patterns: e.target.value.split("\n") })}
              />
            </label>
            <label>
              Answers · one per line
              <textarea
                required
                rows={5}
                value={edit.responses.join("\n")}
                onChange={(e) => setEdit({ ...edit, responses: e.target.value.split("\n") })}
              />
            </label>
            <small className="wide">
              Variables · {"{time} {date} {cpu} {ram} {available} {gpu} {vram} {temp}"}
            </small>
            <label>
              Category
              <input
                required
                maxLength={60}
                value={edit.category}
                onChange={(e) => setEdit({ ...edit, category: e.target.value })}
              />
            </label>
            <label>
              Priority
              <input
                required
                type="number"
                min="-100"
                max="100"
                value={edit.priority}
                onChange={(e) => setEdit({ ...edit, priority: Number(e.target.value) })}
              />
            </label>
            <label>
              Matching
              <select
                value={edit.mode}
                onChange={(e) => setEdit({ ...edit, mode: e.target.value as Rule["mode"] })}
              >
                {["exact", "keyword", "fuzzy"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Approved action
              <select
                value={edit.action ?? ""}
                onChange={(e) => setEdit({ ...edit, action: e.target.value || null })}
              >
                <option value="">None</option>
                {actions.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="tools">
            <label>
              <input
                type="checkbox"
                checked={edit.enabled}
                onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })}
              />{" "}
              Enabled
            </label>
            <button className="primary" disabled={busy}>
              <Save />
              Save query
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="tools">
            <Search />
            <input
              placeholder="Search registered queries"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
            <button
              className="primary"
              onClick={() => {
                setError("");
                setEdit({
                  id: crypto.randomUUID(),
                  enabled: true,
                  patterns: [""],
                  responses: [""],
                  category: "general",
                  mode: "exact",
                  action: null,
                  priority: 0,
                });
              }}
            >
              <Plus />
              Add query
            </button>
          </div>
          <div className="tools">
            <button onClick={() => download(false)}>
              <Download />
              Export JSON
            </button>
            <button onClick={() => download(true)}>
              <Copy />
              Backup
            </button>
            <label className="file">
              <Upload />
              Import / restore
              <input
                hidden
                type="file"
                accept=".json"
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          {incoming && (
            <div className="tools">
              Replace current data with {incoming.rules.length} queries and{" "}
              {Array.isArray(incoming.workflows) ? incoming.workflows.length : 0} workflows,
              including any daily schedules?
              <button onClick={() => void commit(incoming, "Import complete")}>Replace</button>
              <button onClick={() => setIncoming(undefined)}>Cancel</button>
            </div>
          )}
          {notice && <p role="status">{notice}</p>}
          <form
            className="tools"
            onSubmit={async (e) => {
              e.preventDefault();
              setError("");
              try {
                setResult(await api<Reply>("query", { text: test }));
              } catch (e) {
                setError(String(e));
              }
            }}
          >
            <input
              placeholder="Test a phrase without running actions"
              required
              value={test}
              onChange={(e) => setTest(e.target.value)}
            />
            <button>
              <Play />
              Test
            </button>
          </form>
          {result && (
            <p className="result">
              {result.response}
              <small>
                {result.method} · {result.match ?? "no match"} · {result.score} ·{" "}
                {result.action ?? "no action"}
              </small>
            </p>
          )}
          <div className="list">
            {find.map((rule) => (
              <div key={rule.id} className="rule">
                <input
                  type="checkbox"
                  aria-label={"Enable " + rule.patterns[0]}
                  checked={rule.enabled}
                  disabled={busy}
                  onChange={() => void update({ ...rule, enabled: !rule.enabled })}
                />
                <button className="ruleName" onClick={() => setEdit(rule)}>
                  {rule.patterns[0]}
                  <small>
                    {rule.category} / {rule.mode} / {rule.patterns.length} phrases
                  </small>
                </button>
                {remove === rule.id ? (
                  <>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void commit(
                          { ...config, rules: config.rules.filter((r) => r.id !== rule.id) },
                          "Query removed",
                        )
                      }
                    >
                      Confirm delete
                    </button>
                    <button onClick={() => setRemove("")}>Cancel</button>
                  </>
                ) : (
                  <button
                    aria-label={"Delete " + rule.patterns[0]}
                    onClick={() => setRemove(rule.id)}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            ))}
            {!find.length && <p>No matching queries.</p>}
          </div>
        </>
      )}
    </>
  );
}

export function Preferences({
  boot,
  bus,
  save,
  close,
}: {
  boot: Boot;
  bus: AudioBus;
  save: SaveConfig;
  close: () => void;
}) {
  const [cfg, set] = useState(boot.config.settings),
    [error, setError] = useState("");
  const [measuring, setMeasuring] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]),
    [device, selectDevice] = useState(bus.device);
  const [aliases, setAliases] = useState(
    Object.entries(cfg.pronunciation)
      .map(([k, v]) => k + "=" + v)
      .join("\n"),
  );
  useEffect(() => {
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((items) => setDevices(items.filter((d) => d.kind === "audioinput")))
      .catch(() => {});
  }, []);
  const [notice, setNotice] = useState("");
  const measurement = useRef<AbortController | null>(null);
  useEffect(() => () => measurement.current?.abort(), []);
  async function calibrate() {
    const controller = new AbortController();
    measurement.current = controller;
    setMeasuring(true);
    setNotice("");
    setError("");
    try {
      const threshold = await bus.calibrate(cfg.gain, controller.signal);
      set((current) => ({ ...current, threshold }));
      setNotice("Suggested threshold " + threshold + ". Save settings to apply.");
    } catch (e) {
      if (!controller.signal.aborted) setError(String(e));
    } finally {
      measurement.current = null;
      setMeasuring(false);
    }
  }
  const ranges = [
    ["gain", "Mic sensitivity", 0.5, 4, 0.1],
    ["threshold", "Noise threshold", 0.002, 0.15, 0.001],
    ["silence", "Silence (ms)", 300, 2000, 50],
    ["speed", "Speech rate (wpm)", 90, 300, 5],
    ["volume", "Volume", 0, 1, 0.05],
  ] as const;
  return (
    <form
      className="edit"
      onSubmit={async (e) => {
        e.preventDefault();
        if (measuring) return;
        try {
          const pronunciation = Object.fromEntries(
            aliases
              .split("\n")
              .filter((x) => x.trim())
              .map((line) => {
                const idx = line.indexOf("=");
                if (idx < 1) throw Error("Use one word=pronunciation per line.");
                return [line.slice(0, idx).trim(), line.slice(idx + 1).trim()];
              }),
          );
          await save({ ...boot.config, settings: { ...cfg, pronunciation } });
          if (bus.device !== device) {
            bus.device = device;
            if (bus.active) {
              bus.disable();
              void bus.enable();
            }
          }
          close();
        } catch (e) {
          setError(String(e));
        }
      }}
    >
      <div className="two">
        <label>
          Listening mode
          <select
            value={cfg.mode}
            onChange={(e) => set({ ...cfg, mode: e.target.value as typeof cfg.mode })}
          >
            <option value="continuous">Continuous</option>
            <option value="wake">Wake word · {cfg.wake_phrase}</option>
          </select>
        </label>
        <label>
          Speech language
          <select value={cfg.language} onChange={(e) => set({ ...cfg, language: e.target.value })}>
            {boot.languages.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          System voice
          <select value={cfg.voice} onChange={(e) => set({ ...cfg, voice: e.target.value })}>
            {boot.voices.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <details className="wide bench">
          <summary>Offline voice engines and microphone</summary>
          <div className="duo">
            <label>
              Recognition
              <select
                value={cfg.recognition}
                onChange={(e) => set({ ...cfg, recognition: e.target.value as "vosk" | "whisper" })}
              >
                <option value="vosk">Vosk</option>
                <option disabled={!boot.engines.whisper} value="whisper">
                  Whisper.cpp · automatic language
                </option>
              </select>
            </label>
            <label>
              Speech engine
              <select
                value={cfg.synthesis}
                onChange={(e) => set({ ...cfg, synthesis: e.target.value as "espeak" | "piper" })}
              >
                <option value="espeak">eSpeak NG</option>
                <option value="piper" disabled={!boot.engines.piper}>
                  Piper · local neural voice
                </option>
              </select>
            </label>
            <label>
              Wake phrase
              <input
                required
                maxLength={40}
                value={cfg.wake_phrase}
                onChange={(e) => set({ ...cfg, wake_phrase: e.target.value })}
              />
            </label>
            <label>
              Input device
              <select value={device} onChange={(e) => selectDevice(e.target.value)}>
                <option value="">System default</option>
                {devices
                  .filter((d) => d.deviceId)
                  .map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || "Microphone " + (i + 1)}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <label>
            Pronunciation dictionary
            <textarea
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              placeholder="CPU=see pee you"
            />
          </label>
          <small>
            Optional voices require local executables and models. Device selection lasts until
            restart.
          </small>
        </details>
        {ranges.map(([k, label, min, max, step]) => (
          <label key={k}>
            {label} · {cfg[k]}
            <input
              type="range"
              disabled={measuring && (k === "gain" || k === "threshold")}
              min={min}
              max={max}
              step={step}
              value={cfg[k]}
              onChange={(e) => set({ ...cfg, [k]: +e.target.value })}
            />
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={cfg.speech}
            onChange={(e) => set({ ...cfg, speech: e.target.checked })}
          />{" "}
          Spoken responses
        </label>
        <label>
          <input
            type="checkbox"
            checked={cfg.debug}
            onChange={(e) => set({ ...cfg, debug: e.target.checked })}
          />{" "}
          Development mode
        </label>
        <div className="wide tools calibration">
          <button type="button" disabled={measuring} onClick={() => void calibrate()}>
            Calibrate microphone
          </button>
          <small role="status">
            {measuring
              ? "Measuring background noise… Stay quiet for two seconds."
              : notice || "Stay quiet for two seconds to set the noise threshold for this room."}
          </small>
        </div>
        <label className="wide">
          Fallback response
          <textarea
            required
            rows={3}
            value={cfg.fallback}
            onChange={(e) => set({ ...cfg, fallback: e.target.value })}
          />
        </label>
      </div>
      <small>
        Local audio only. Add Vosk language folders as described in the README. Sleep mode listens
        only for wake commands.
      </small>
      {error && <p role="alert">{error}</p>}
      <div className="tools">
        <button className="primary" disabled={measuring}>
          <Check />
          Save settings
        </button>
      </div>
    </form>
  );
}

export function Calculator() {
  const [display, set] = useState("0"),
    [stored, store] = useState(0),
    [op, choose] = useState(""),
    [fresh, reset] = useState(true);
  function key(k: string) {
    if (k === "C") {
      set("0");
      store(0);
      choose("");
      reset(true);
      return;
    }
    if (/[\d.]/.test(k)) {
      const current = fresh || display === "Error" ? "0" : display;
      if (k === "." && current.includes(".")) return;
      if (current.length < 14) set(current === "0" && k !== "." ? k : current + k);
      reset(false);
      return;
    }
    const b = Number(display);
    const n =
      op && !fresh
        ? (
            { "+": stored + b, "−": stored - b, "×": stored * b, "÷": stored / b } as Record<
              string,
              number
            >
          )[op]
        : b;
    set(Number.isFinite(n) ? String(Number(n.toPrecision(12))) : "Error");
    store(n);
    choose(k === "=" ? "" : k);
    reset(true);
  }
  return (
    <div className="calc">
      <output>{display}</output>
      {[..."789÷456×123−0.C+", "="].map((k) => (
        <button key={k} onClick={() => key(k)}>
          {k}
        </button>
      ))}
    </div>
  );
}

export function metricLines(m: Metrics) {
  return (["cpu", "gpu", "ram", "vram", "temp"] as const).map((k) => {
    const v = m[k];
    return (
      <div className="meter" key={k}>
        <span>{k.toUpperCase()}</span>
        <div>
          <i style={{ width: (v ?? 0) + "%" }} />
        </div>
        <span>{v === null ? "N/A" : Math.round(v) + (k === "temp" ? "°C" : "%")}</span>
      </div>
    );
  });
}
export function History({ turns, debug }: { turns: Turn[]; debug: boolean }) {
  return (
    <div className="history">
      {turns.length === 0
        ? "No queries this session."
        : turns.map((t, i) => (
            <div key={i}>
              <small>
                {t.time} {debug && [t.match, t.method, t.score, t.action].join(" · ")}
              </small>
              <strong>{t.query}</strong>
              <p className="preserve">{t.response}</p>
              {t.notice && <small>{t.notice}</small>}
            </div>
          ))}
    </div>
  );
}

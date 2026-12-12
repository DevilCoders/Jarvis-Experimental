import { version } from "../../package.json";
import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  AudioLines,
  Blocks,
  BookOpen,
  Bot,
  BrainCircuit,
  Calculator as Calc,
  ChevronRight,
  CircleCheckBig,
  CircleDot,
  Clock3,
  CodeXml,
  Cpu,
  Database,
  Files,
  Globe,
  Hammer,
  History as HistoryIcon,
  ListChecks,
  LockKeyhole,
  Maximize,
  Mic,
  MicOff,
  Minus,
  MonitorCog,
  ScanSearch,
  Search,
  SendHorizontal,
  Sparkles,
  Settings,
  Square,
  Workflow,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Workflows } from "./panels/Workflows";
import { WebSearch, Research } from "./panels/Research";
import { Operations } from "./panels/Operations";
import { Launcher } from "./panels/Launcher";
import { Board, due } from "./panels/Board";
import { useVault } from "./services/vault";
import { Alerts, useAlerts } from "./panels/Alerts";
import { Audit } from "./panels/Audit";
import { Lights } from "./panels/Lights";
import { Plugins } from "./panels/Plugins";
import { AIStudio } from "./panels/AIStudio";
import { Knowledge } from "./panels/Knowledge";
import { Fleet, recordMetrics } from "./panels/Fleet";
import { Builder } from "./panels/Builder";
import { Missions } from "./panels/Missions";
import { usePipelines } from "./panels/Pipelines";
import { useMissions } from "./services/missions";
import { archive } from "./services/vault";
import type { Scene } from "./visuals/Constellation";
import { Hologram, Reactor } from "./visuals/Hologram";
import {
  api,
  request,
  telemetry,
  type Boot,
  type Config,
  type Metrics,
  type Reply,
  type State,
  type Turn,
} from "./services/api";
import { AudioBus } from "./services/audio";
import {
  Calculator,
  Dialog,
  History,
  Preferences,
  QueryEditor,
  metricLines,
  type Panel,
} from "./panels/Tools";
import "@fontsource/orbitron/latin-700.css";
import "@fontsource/rajdhani/latin-500.css";
import "@fontsource/rajdhani/latin-600.css";
import "@fontsource/rajdhani/latin-700.css";
import "@fontsource/exo-2/latin-400.css";
import "./style.css";

const Terminal = lazy(() => import("./panels/Terminal"));
const capabilities: [LucideIcon, string, Panel?][] = [
  [Bot, "Assistant", "Chat"],
  [Sparkles, "AI providers", "AI providers"],
  [CodeXml, "Code Generation", "Code Generation"],
  [Hammer, "Build & Compile", "Terminal"],
  [ScanSearch, "Debug & Analyze", "Debug & Analyze"],
  [MonitorCog, "System Control", "System Control"],
  [Files, "File Management", "Builder"],
  [Search, "Web Search", "Web Search"],
  [BookOpen, "Research", "Research"],
  [Workflow, "Automation", "Automation"],
  [Blocks, "Custom Workflows", "Custom Workflows"],
  [BrainCircuit, "Memory", "Memory"],
  [Database, "Query Management", "Queries"],
  [Settings, "Settings", "Settings"],
];
const commands: [LucideIcon, string, string][] = [
  [Activity, "System status", "show system information"],
  [Clock3, "Current time", "what time is it"],
  [Calc, "Open calculator", "open calculator"],
  [Globe, "Open browser", "open browser"],
  [ListChecks, "Show commands", "show registered commands"],
];
const tabs = ["Chat", "Codex", "Builder", "Terminal", "Browser", "Memory", "Queries", "Logs"];
const unavailable = "Unavailable · this action is not implemented";
const pad = (n: number) => String(n).padStart(2, "0");
function Clock({ uptime = false }) {
  const [date, set] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => set(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (uptime) {
    const n = Math.floor(performance.now() / 1000);
    return (
      <>
        UPTIME &nbsp;{pad(Math.floor(n / 3600))}:{pad(Math.floor(n / 60) % 60)}:{pad(n % 60)}
      </>
    );
  }
  return (
    <div className="clock">
      <strong>{[date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(":")}</strong>
      <span>
        {date.toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "2-digit",
          year: "numeric",
        })}
      </span>
    </div>
  );
}
function HudPanel({
  title,
  icon: Icon,
  children,
  variant = "",
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
  variant?: string;
}) {
  return (
    <section className={"hud " + variant}>
      <span className="edge top" />
      <span className="edge bottom" />
      <h2>
        <Icon />
        {title}
        <i />
      </h2>
      <div className="inside">{children}</div>
    </section>
  );
}
function Header({ state, online, launch }: { state: State; online: boolean; launch: () => void }) {
  const native = window.desktop;
  return (
    <header>
      <svg
        className="barArt"
        viewBox="0 0 1600 110"
        preserveAspectRatio="none"
        fill="none"
        stroke="#146789"
      >
        <path d="M0 10L10 0H494L561 74H1040L1106 0H1582L1600 19V70L1577 94H1225L1208 78H1084L1057 103H538L515 88H435L418 103H24L0 79" />
        <path d="M0 70L27 97H204L211 90H348M494 0L555 80H1047L1106 0M1254 84H1573L1599 57" />
        <path
          stroke="#07dcff"
          strokeWidth="2"
          d="M0 79L23 103H119M1599 70L1576 94H1494M534 45L561 74H635M965 74H1040L1066 44"
        />
        <path stroke="#21eaff" strokeWidth="5" d="M151 97H195L202 90H249M1379 88H1440M764 74H836" />
      </svg>
      <div className="brand">
        <Reactor />
        <div>
          <h1>J.A.R.V.I.S.</h1>
          <span>Just A Rather Very Intelligent System</span>
        </div>
      </div>
      <div className="status">
        <b className={online ? "online" : "down"}>
          <i /> SYSTEM {online ? "ONLINE" : "OFFLINE"}
        </b>
        <em>//</em>
        <span>
          MODE: <b>ASSISTANT</b>
        </span>
        <em>//</em>
        <span>
          STATUS: <b>{state.replace("_", " ")}</b>
        </span>
      </div>
      <div className="window">
        <Clock />
        <div>
          <button title="Find tools (Ctrl+K)" aria-label="Find tools" onClick={launch}>
            <Search />
          </button>
          {native && (
            <button aria-label="Minimize" onClick={native.minimize}>
              <Minus />
            </button>
          )}
          <button
            aria-label="Toggle fullscreen"
            onClick={() =>
              native
                ? native.fullscreen()
                : document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
            }
          >
            {native ? <Square /> : <Maximize />}
          </button>
          {native && (
            <button aria-label="Close window" onClick={native.close}>
              <X />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
function Footer() {
  return (
    <footer>
      <svg viewBox="0 0 1600 80" preserveAspectRatio="none" fill="none" stroke="currentColor">
        <defs>
          <g id="rail">
            <path d="M0 5H116L137 25H436L469 58H801M0 19L16 35H425L463 73H800M11 45H372L390 63H428" />
            <path strokeWidth="3" d="M0 19L16 35H210M325 35H425L463 73H603M472 58H565" />
            <path strokeWidth="6" stroke="#47edff" d="M42 34H202L211 26H252M665 72H801" />
            <path strokeDasharray="4 6" strokeWidth="6" d="M276 25H352M499 66H540" />
          </g>
        </defs>
        <use href="#rail" />
        <use href="#rail" transform="translate(1600 0) scale(-1 1)" />
      </svg>
      <div className="motto">
        BUILD <i>•</i> AUTOMATE <i>•</i> OPTIMIZE <i>•</i> EVOLVE
      </div>
      <small>
        <Clock uptime />
      </small>
      <small>J.A.R.V.I.S. &nbsp; / &nbsp; V.{version}</small>
    </footer>
  );
}

function App() {
  const missions = useMissions();
  const running = missions.filter((j) => j.state === "running").length;
  const [bus] = useState(() => new AudioBus());
  const [state, setState] = useState<State>("INITIALIZING");
  const vault = useVault();
  const pendingTasks = vault?.entries.filter(
    (m) => m.project === vault.project && due(m, Date.now()),
  ).length;
  const [scene, display] = useState<Scene>("Earth");
  const [boot, setBoot] = useState<Boot>(),
    [metrics, setMetrics] = useState<Metrics>();
  const [mic, setMic] = useState(false),
    [micMessage, setMicMessage] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]),
    [logs, setLogs] = useState<string[]>([]);
  const [text, write] = useState(""),
    [panel, setPanel] = useState<Panel>();
  const [error, setError] = useState(""),
    [sleeping, sleep] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pendingRequest = useRef<AbortController | null>(null);
  const memory = useRef({ asleep: false, seq: 0, connected: false, asked: false });
  const session = memory.current;
  const current = turns[0];
  const config = boot?.config;
  const feed = useAlerts(metrics, config?.settings.alerts, state !== "OFFLINE" && !sleeping);
  const activity = usePipelines(config, metrics, state !== "OFFLINE" && !sleeping);
  const busy = ["PROCESSING", "EXECUTING", "RESPONDING"].includes(state);
  function transition(next: State) {
    if (next === bus.state) return;
    bus.state = next;
    setState(next);
    setLogs((old) => [new Date().toLocaleTimeString() + "  /  " + next, ...old].slice(0, 100));
  }
  function idle() {
    transition(
      !session.connected ? "OFFLINE" : bus.active && !session.asleep ? "LISTENING" : "STANDBY",
    );
  }
  function failure(reason: string) {
    setError(reason);
    transition("ERROR");
    window.setTimeout(() => {
      if (bus.state === "ERROR") idle();
    }, 4000);
  }
  function open(name?: Panel) {
    if (
      document.querySelector('.builder[data-dirty="true"]') &&
      !window.confirm("Discard unsaved edits?")
    )
      return;
    if (name === "Browser" && boot?.ai.private_only) {
      setPanel("Browser");
      return;
    }
    if (name === "Browser" && window.desktop) {
      window.desktop.browser().catch(() => failure("Unable to launch the default browser"));
      return;
    }
    setPanel(name === "Chat" ? undefined : name);
    if (name === "Chat") input.current?.focus();
  }
  async function save(data: Config) {
    const config = await api<Config>("config", data);
    setBoot((prev) => prev && { ...prev, config });
    bus.settings = config.settings;
    return config;
  }
  function cancel() {
    session.seq++;
    pendingRequest.current?.abort();
    bus.stop();
    idle();
  }
  async function respond(query: string, reply: Reply, seq: number) {
    void archive(reply.method, query, reply.response).catch((e) =>
      setTurns((prev) =>
        prev.map((turn, i) => (i ? turn : { ...turn, notice: "Archive failed. " + String(e) })),
      ),
    );
    setTurns((prev) =>
      [{ ...reply, query, time: new Date().toLocaleTimeString() }, ...prev].slice(0, 100),
    );
    transition("RESPONDING");
    if (reply.action !== "stop")
      await bus.speak(
        reply.response.length > 1500
          ? reply.response.slice(0, 1450) + "… Read the full response in Memory."
          : reply.response,
      );
    if (seq === session.seq) idle();
  }
  async function submit(raw: string, voice = false, localOnly = false) {
    let query = raw.trim();
    if (!query || !session.connected) {
      idle();
      return;
    }
    if (voice) {
      const wake = bus.settings.wake_phrase.toLowerCase();
      const addressed = new RegExp("^" + wake + "(?=$|[\\s,.!?])[,!?.\\s]*", "i");
      const hasPrefix = addressed.test(query);
      if (hasPrefix) query = "jarvis " + query.replace(addressed, "");
      const phrase = query
        .toLowerCase()
        .replace(/[^a-z ]/g, "")
        .trim();
      const waking = /^(jarvis )?(wake up|resume|wake)$/.test(phrase);
      if ((session.asleep && !waking) || (bus.settings.mode === "wake" && !hasPrefix)) {
        idle();
        return;
      }
    }
    const seq = ++session.seq;
    pendingRequest.current?.abort();
    const control = (pendingRequest.current = new AbortController());
    bus.stop();
    setError("");
    transition("PROCESSING");
    try {
      const source =
        localOnly || panel || boot?.ai.routing === "off" ? "local" : voice ? "voice" : "typed";
      const reply: Reply = await (
        await request("query", { text: query, source, provider: boot?.ai.active }, control.signal)
      ).json();
      if (seq !== session.seq) return;
      const action = reply.action;
      if (action) {
        transition("EXECUTING");
        await new Promise((r) => setTimeout(r, 140));
        if (seq !== session.seq) return;
        switch (action) {
          case "get_system_info":
            open("System Control");
            break;
          case "calculator":
            open("Calculator");
            break;
          case "queries":
            open("Queries");
            break;
          case "settings":
            open("Settings");
            break;
          case "history":
            open("Memory");
            break;
          case "browser":
            open("Browser");
            break;
          case "clear":
            open("Clear");
            break;
          case "sleep":
          case "wake":
            session.asleep = action === "sleep";
            sleep(session.asleep);
            open();
            break;
        }
      }
      await respond(query, reply, seq);
    } catch (e) {
      if (seq === session.seq) failure(String(e));
    }
  }
  useEffect(() => {
    const scheduled = config?.workflows.filter((w) => w.daily && !w.schedule_paused);
    if (!scheduled?.length) return;
    let disposed = false,
      pending = false;
    const idleForBriefing = () =>
      session.connected &&
      !bus.calibrating &&
      !session.asleep &&
      (bus.state === "LISTENING" || bus.state === "STANDBY");
    async function check() {
      const now = new Date();
      const time = pad(now.getHours()) + ":" + pad(now.getMinutes());
      const day = (now.getDay() + 6) % 7;
      if (
        pending ||
        !idleForBriefing() ||
        !scheduled?.some((w) => w.daily === time && w.days.includes(day))
      )
        return;
      pending = true;
      try {
        const due = await api<{ name: string; reply: Reply } | null>("schedule", {});
        if (!disposed && due && idleForBriefing())
          await respond("Daily · " + due.name, due.reply, ++session.seq);
      } catch (e) {
        if (!disposed && session.connected) failure(String(e));
      } finally {
        pending = false;
      }
    }
    void check();
    const timer = setInterval(check, 5000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [config, bus]);
  bus.onState = transition;
  bus.onText = (t) => void submit(t, true);
  bus.onError = failure;
  bus.onMic = (on, msg) => {
    setMic(on);
    setMicMessage(msg);
    if (["STANDBY", "LISTENING", "USER_SPEAKING", "PROCESSING"].includes(bus.state)) idle();
  };
  useEffect(() => {
    const off = telemetry(
      (data) => {
        session.connected = true;
        setBoot(data);
        recordMetrics(data.metrics);
        setMetrics(data.metrics);
        bus.settings = data.config.settings;
        idle();
        if (!session.asked) {
          session.asked = true;
          void bus.enable();
        }
      },
      (m) => {
        recordMetrics(m);
        setMetrics(m);
      },
      () => {
        session.connected = false;
        pendingRequest.current?.abort();
        session.seq++;
        bus.stop();
        transition("OFFLINE");
      },
    );
    const keyboard = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "k" && !document.querySelector('[role="dialog"]')) {
        e.preventDefault();
        open("Find tools");
      }
      if (e.key === "Escape" && !e.defaultPrevented) open();
    };
    window.addEventListener("keydown", keyboard);
    return () => {
      off();
      pendingRequest.current?.abort();
      bus.destroy();
      window.removeEventListener("keydown", keyboard);
    };
  }, []);
  const message =
    state === "ERROR"
      ? error
      : state === "OFFLINE"
        ? "Reconnecting to local service…"
        : sleeping
          ? "Standing by"
          : state === "USER_SPEAKING"
            ? "Listening…"
            : busy && state !== "RESPONDING"
              ? "Processing request…"
              : (current?.response ?? "How can I help you, Master?");
  const subtitle = sleeping
    ? "Say “" + (config?.settings.wake_phrase ?? "Jarvis") + ", wake up” to resume"
    : boot?.ai.routing && boot.ai.routing !== "off"
      ? "Queries first · " +
        boot.ai.active.toUpperCase() +
        " for unmatched " +
        (boot.ai.routing === "voice" ? "text and voice" : "text")
      : config?.settings.mode === "wake"
        ? "Begin your request with “" + config.settings.wake_phrase + "”"
        : mic
          ? "Speak naturally or type your request…"
          : "Type a request or enable voice input";
  return (
    <div className="shell" data-state={state} data-theme={config?.settings.theme}>
      <Header
        launch={() => open("Find tools")}
        state={state}
        online={!!boot && state !== "OFFLINE"}
      />
      <main>
        <aside className="left">
          <HudPanel title="Capabilities" icon={Blocks} variant="cap">
            {capabilities.map(([Icon, name, target]) => (
              <button
                key={name}
                title={target ? name : unavailable}
                disabled={!target || !boot}
                className={(panel ?? "Chat") === target ? "selected" : ""}
                onClick={() => open(target)}
              >
                <Icon />
                <span>{name}</span>
                {!target ? (
                  <LockKeyhole className="lock" />
                ) : target === (panel ?? "Chat") ? (
                  <ChevronRight className="arrow" />
                ) : null}
              </button>
            ))}
          </HudPanel>
          <HudPanel title="Voice link" icon={AudioLines} variant="link">
            <button
              className="voiceLink"
              title={micMessage || "Click to mute"}
              disabled={!boot}
              onClick={() => (mic ? bus.disable() : void bus.enable())}
            >
              {mic ? <Mic /> : <MicOff />}
              <span>
                {mic ? "Mic connected" : "Mic offline"}
                <small>
                  {mic
                    ? config?.settings.mode === "wake"
                      ? "Wake word"
                      : "Continuous"
                    : "Enable microphone"}
                </small>
              </span>
              <i className={mic ? "on" : ""} />
            </button>
          </HudPanel>
        </aside>
        <div className="center">
          <section className="stage">
            <Hologram bus={bus} busy={busy} scene={scene} rules={config?.rules ?? []} />
            <select
              aria-label="Hologram view"
              className="sceneMenu"
              value={scene}
              onChange={(e) => display(e.target.value as Scene)}
            >
              {["Earth", "Queries", "Memory", "Missions"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <div className="response" aria-live="polite">
              <button title={message} onClick={() => (current ? open("Memory") : open("Chat"))}>
                {message}
              </button>
              <span>{subtitle}</span>
            </div>
          </section>
          <section className="hud console">
            <span className="edge top" />
            <span className="edge bottom" />
            <nav>
              {tabs.map((tab) => {
                const enabled =
                  [
                    "Chat",
                    "Codex",
                    "Builder",
                    "Terminal",
                    "Browser",
                    "Memory",
                    "Queries",
                    "Logs",
                  ].includes(tab) && !(tab === "Codex" && boot?.ai.runtime_only);
                return (
                  <button
                    key={tab}
                    disabled={!enabled || !boot}
                    title={enabled ? tab : unavailable}
                    className={tab === "Chat" ? "active" : ""}
                    onClick={() => open(tab as Panel)}
                  >
                    {tab}
                    {!enabled && <LockKeyhole />}
                  </button>
                );
              })}
            </nav>
            <div className="chat" aria-live="polite">
              {current && (
                <div>
                  <b>YOU</b>
                  <ChevronRight />
                  {current.query}
                </div>
              )}
              <div>
                <b>
                  {current && current.method in (boot?.ai.profiles ?? {})
                    ? current.method.toUpperCase()
                    : "J.A.R.V.I.S."}
                </b>
                <ChevronRight />
                {state === "ERROR"
                  ? error
                  : (current?.response ?? "I'm ready. Tell me what you need.")}
              </div>
              {current?.notice && <small className="aiError">{current.notice}</small>}
              {current && config?.settings.debug && (
                <small>
                  {current.match ?? "unregistered"} · {current.method} · score {current.score} ·{" "}
                  {current.action ?? "no action"}
                </small>
              )}
            </div>
            <form
              className="command"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) {
                  void submit(text);
                  write("");
                }
              }}
            >
              <label>
                <i />
                <input
                  aria-label="Command"
                  ref={input}
                  value={text}
                  onChange={(e) => write(e.target.value)}
                  placeholder="Type your request or speak…"
                  maxLength={500}
                  autoComplete="off"
                />
              </label>
              <div>
                <button
                  type="button"
                  disabled={!boot}
                  title={micMessage || "Mute microphone"}
                  aria-label="Microphone"
                  onClick={() => (mic ? bus.disable() : void bus.enable())}
                >
                  {mic ? <Mic /> : <MicOff />}
                </button>
                {(state === "SPEAKING" || busy) && !text ? (
                  <button
                    type="button"
                    aria-label={state === "SPEAKING" ? "Stop talking" : "Cancel request"}
                    onClick={cancel}
                  >
                    <Square />
                  </button>
                ) : (
                  <button aria-label="Send" disabled={!session.connected}>
                    <SendHorizontal />
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="Preferences"
                disabled={!boot}
                onClick={() => open("Settings")}
              >
                <Settings />
              </button>
            </form>
          </section>
        </div>
        <aside className="right">
          <HudPanel title="Active tasks" icon={ListChecks} variant="tasks">
            <button onClick={() => open("Missions")}>
              <ListChecks />
              Mission control {running ? "· " + running + " active" : ""}
            </button>
            <button title="System alerts" onClick={() => open("Alerts")}>
              <CircleDot />
              {feed.unread
                ? feed.unread + " system alerts"
                : busy
                  ? "Processing request"
                  : state === "SPEAKING"
                    ? "Playing response"
                    : sleeping
                      ? "Waiting for wake word"
                      : state === "USER_SPEAKING"
                        ? "Receiving speech"
                        : "Waiting for your command…"}
            </button>
            <button onClick={() => open("Task board")}>
              <CircleCheckBig />
              {pendingTasks
                ? pendingTasks + " tasks due"
                : state === "OFFLINE"
                  ? "Service offline"
                  : state === "ERROR"
                    ? "Check assistant log"
                    : sleeping
                      ? "Sleep mode"
                      : mic
                        ? "Listening enabled"
                        : "Task board"}
            </button>
            <button onClick={() => open("Memory")}>
              <HistoryIcon />
              {turns.length
                ? turns.length + " recent " + (turns.length === 1 ? "query" : "queries")
                : "No recent queries"}
            </button>
          </HudPanel>
          <HudPanel title="System metrics" icon={Cpu} variant="metrics">
            {metrics && metricLines(metrics)}
          </HudPanel>
          <HudPanel title="Quick commands" icon={Zap} variant="quick">
            {commands.map(([Icon, label, q]) => (
              <button
                key={label}
                disabled={!session.connected}
                onClick={() => void submit(q, false, true)}
              >
                <Icon />
                {label}
              </button>
            ))}
          </HudPanel>
        </aside>
      </main>
      <Footer />
      {panel && boot && (
        <Dialog
          title={
            panel === "Queries"
              ? "Query management"
              : panel === "Memory"
                ? "Session memory"
                : panel === "Clear"
                  ? "Clear conversation?"
                  : panel
          }
          close={() => open()}
        >
          {["AI providers", "Codex", "Code Generation", "Debug & Analyze"].includes(panel) && (
            <AIStudio
              key={panel}
              ai={boot.ai}
              panel={panel}
              onSave={(ai) => {
                write("");
                cancel();
                setBoot((prev) => prev && { ...prev, ai });
              }}
            />
          )}
          {(panel === "Automation" || panel === "Custom Workflows") && (
            <Workflows
              config={boot.config}
              save={save}
              schedule={panel === "Automation"}
              run={(name) => {
                open();
                void submit("run " + name, false, true);
              }}
            />
          )}
          {panel === "Queries" && <QueryEditor boot={boot} save={save} />}
          {panel === "Settings" && (
            <Preferences boot={boot} bus={bus} save={save} close={() => open()} />
          )}
          {panel === "Plugins" && <Plugins />}
          {panel === "Web Search" && <WebSearch locked={boot.ai.private_only} />}
          {panel === "Research" && <Research memory={() => open("Knowledge")} />}
          {panel === "Lighting" && <Lights locked={boot.ai.private_only} />}
          {panel === "Activity" && <Audit ai={boot.ai} />}
          {panel === "Find tools" && <Launcher open={open} />}
          {panel === "Task board" && <Board open={open} />}
          {panel === "Alerts" && (
            <Alerts feed={feed} config={boot.config} save={save} open={open} />
          )}
          {panel === "Calculator" && <Calculator />}
          {panel === "Knowledge" && <Knowledge />}
          {panel === "Builder" && <Builder deploy={() => open("Deployments")} />}
          {panel === "Deployments" && <Operations />}
          {panel === "Infrastructure" && <Fleet terminal={() => open("Terminal")} />}
          {panel === "Missions" && <Missions ai={boot.ai} configure={() => open("AI providers")} />}
          {panel === "Terminal" && (
            <Suspense fallback={<p>Loading terminal…</p>}>
              <Terminal />
            </Suspense>
          )}
          {panel === "Memory" && (
            <>
              <div className="tools">
                Current session · last 100 requests
                <button onClick={() => open("Knowledge")}>Encrypted memory</button>
                <button onClick={() => open("Clear")}>Clear conversation</button>
              </div>
              <History turns={turns} debug={boot.config.settings.debug} />
            </>
          )}
          {panel === "Logs" && (
            <>
              <div className="tools">
                <button onClick={() => open("Activity")}>Privacy and activity</button>
              </div>
              <p>Automation history</p>
              {activity.map((e, i) => (
                <div className="log" key={i}>
                  {e}
                </div>
              ))}
              <p>Session events · local rule engine</p>
              {logs.map((l, i) => (
                <div className="log" key={i}>
                  {l}
                </div>
              ))}
            </>
          )}
          {panel === "System Control" && metrics && (
            <div className="details">
              {metricLines(metrics)}
              <div className="tools">
                <button onClick={() => open("Infrastructure")}>Infrastructure</button>
                <button onClick={() => open("Plugins")}>Plugins</button>
                <button onClick={() => open("Deployments")}>Workers and deployment</button>
                <button onClick={() => open("Lighting")}>Lighting</button>
                <button onClick={() => open("Alerts")}>Alerts</button>
                {window.desktop && (
                  <>
                    <button onClick={() => window.desktop?.display("pin")}>
                      Toggle always on top
                    </button>
                    <button onClick={() => window.desktop?.display("next")}>Next display</button>
                  </>
                )}
              </div>
              <label>
                Interface palette{" "}
                <select
                  aria-label="Interface palette"
                  value={boot.config.settings.theme}
                  onChange={(e) =>
                    void save({
                      ...boot.config,
                      settings: { ...boot.config.settings, theme: e.target.value },
                    }).catch((e) => failure(String(e)))
                  }
                >
                  {["Ice", "Aurora", "Solar", "Violet"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <p>{metrics.available} GB available memory</p>
              <p>
                {boot.config.rules.filter((r) => r.enabled).length} enabled queries · Local rules
                first · AI {boot.ai.routing === "off" ? "manual only" : boot.ai.active}
              </p>
              <small>N/A indicates no supported sensor on this host.</small>
            </div>
          )}
          {panel === "Browser" && boot.ai.private_only && (
            <p>External browsing is disabled in private-only mode.</p>
          )}
          {panel === "Browser" && !boot.ai.private_only && (
            <>
              <p>Open example.org in your default browser?</p>
              <div className="tools">
                <button onClick={() => open()}>Cancel</button>
                <button
                  onClick={() => {
                    open();
                    window.open("https://example.org/", "_blank", "noopener,noreferrer");
                  }}
                >
                  Open browser
                </button>
              </div>
            </>
          )}
          {panel === "Clear" && (
            <>
              <p>
                This removes all queries and replies from session memory. Saved commands are
                preserved.
              </p>
              <div className="tools">
                <button onClick={() => open()}>Cancel</button>
                <button
                  onClick={() => {
                    cancel();
                    setTurns([]);
                    open();
                  }}
                >
                  Clear now
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

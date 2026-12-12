import { useEffect, useRef, useState } from "react";
import { Terminal as Shell } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { api } from "../services/api";
import { currentProject } from "./Builder";
export default function Terminal() {
  const [projects, list] = useState<string[]>([]),
    [name, choose] = useState(currentProject),
    [preset, pick] = useState("shell"),
    [status, info] = useState(""),
    [running, mark] = useState(false);
  const host = useRef<HTMLDivElement>(null),
    key = useRef<string | null>(null),
    term = useRef<Shell | null>(null);
  const bridge = window.desktop?.terminal;
  useEffect(() => {
    if (!bridge) return;
    void api<string[]>("projects").then(
      (rows) => {
        list(rows);
        choose(rows.includes(currentProject) ? currentProject : (rows[0] ?? ""));
      },
      (e) => info(String(e)),
    );
    const t = new Shell({
      cursorBlink: true,
      fontSize: 14,
      theme: { background: "#020c13", foreground: "#b1f8ff", cursor: "#0df" },
      scrollback: 3000,
    });
    term.current = t;
    const fit = new FitAddon();
    t.loadAddon(fit);
    t.open(host.current!);
    fit.fit();
    t.writeln(
      "J.A.R.V.I.S.  /  LOCAL TERMINAL\r\nSelect a project and approve the session on your desktop.",
    );
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(host.current!);
    t.onData((s) => {
      if (key.current) bridge.input(key.current, s);
    });
    t.onResize(({ cols, rows }) => {
      if (key.current) bridge.input(key.current, [cols, rows]);
    });
    const unsubscribe = bridge.listen((data) => {
      if (data !== null) t.write(data);
      else {
        key.current = null;
        mark(false);
        info("Session ended.");
      }
    });
    return () => {
      unsubscribe();
      if (key.current) bridge.input(key.current, null);
      observer.disconnect();
      term.current = null;
      t.dispose();
    };
  }, [bridge]);
  async function start() {
    if (!bridge) return;
    mark(true);
    info("");
    try {
      const id = await bridge.start(name, preset);
      if (!id) {
        mark(false);
        info("Session declined.");
        return;
      }
      const t = term.current;
      if (!t) {
        bridge.input(id, null);
        return;
      }
      key.current = id;
      bridge.input(id, [t.cols, t.rows]);
      t.focus();
      info("Local shell active · closing this panel ends the session.");
    } catch (e) {
      info(String(e));
      mark(false);
    }
  }
  return (
    <div className="bench station">
      <h3>Build &amp; Compile · Local terminal</h3>
      {!bridge ? (
        <p>
          Open the Linux or Windows desktop application to run a terminal. Browser connections have
          no access to the shell.
        </p>
      ) : (
        <>
          <div className="bar">
            <select
              aria-label="Terminal project"
              value={name}
              onChange={(e) => choose(e.target.value)}
              disabled={running}
            >
              <option value="">Scratch directory</option>
              {projects.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <select
              aria-label="Initial command"
              value={preset}
              onChange={(e) => pick(e.target.value)}
              disabled={running}
            >
              {Object.entries({
                shell: "Interactive shell",
                tests: "Run Python unit tests",
                build: "npm run build",
                node: "npm test",
                deps: "npm dependencies",
                init: "Git · initialize",
                status: "Git · status",
                diff: "Git · changes",
                log: "Git · log",
                containers: "Docker Compose · status",
                docker: "Docker · containers",
                podman: "Podman · containers",
                kubernetes: "Kubernetes · pods",
                vm: "Virtual machines",
                services: "System services",
                logs: "System logs",
              }).map(([v, s]) => (
                <option key={v} value={v}>
                  {s}
                </option>
              ))}
            </select>
            {running ? (
              <button
                onClick={() => {
                  if (key.current) {
                    bridge.input(key.current, null);
                    key.current = null;
                    mark(false);
                    info("Session closed.");
                  }
                }}
              >
                End session
              </button>
            ) : (
              <button className="primary" onClick={() => void start()}>
                Start terminal
              </button>
            )}
          </div>
          <small>
            Full user permissions. Review project scripts before running them. AI cannot type here.
          </small>
          <div
            ref={host}
            style={{ height: "49vh", minWidth: 0, background: "#020c13", padding: 8 }}
          />
          <div role="status">{status}</div>
        </>
      )}
    </div>
  );
}

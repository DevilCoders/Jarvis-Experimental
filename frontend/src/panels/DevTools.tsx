import { useState } from "react";
import { api } from "../services/api";
export function DevTools({ text, file, files }: { text: string; file: string; files: string[] }) {
  const [sql, set] = useState("SELECT 'Jarvis SQL' AS name, sqlite_version() AS version;"),
    [mode, choose] = useState("SQLite"),
    [output, print] = useState(""),
    [url, address] = useState("http://127.0.0.1:3000/"),
    [method, select] = useState("GET"),
    [body, write] = useState("{}");
  async function run() {
    try {
      print("Running…");
      if (mode === "SQLite") print(JSON.stringify(await api("scratch", { sql }), null, 2));
      else if (window.desktop) print(await window.desktop.localHttp(url, method, body));
    } catch (e) {
      print(String(e));
    }
  }
  return (
    <details className="tile">
      <summary>Developer tools</summary>
      <div className="bar">
        {["SQLite", "Local REST", "Project map"].map((m) => (
          <button
            key={m}
            onClick={() => {
              choose(m);
              print("");
            }}
            aria-pressed={mode === m}
          >
            {m}
          </button>
        ))}
      </div>
      {mode === "SQLite" ? (
        <>
          <small>
            Temporary in-memory database per run. Use a SQL script ending in SELECT. Up to 100 rows.
          </small>
          <textarea
            aria-label="SQL editor"
            value={sql}
            onChange={(e) => set(e.target.value)}
            maxLength={30000}
          />
          <div className="bar">
            <button onClick={() => void run()}>Run SQL</button>
            {file.endsWith(".sql") && <button onClick={() => set(text)}>Use editor text</button>}
          </div>
        </>
      ) : mode === "Local REST" ? (
        window.desktop ? (
          <>
            <div className="bar">
              <select aria-label="Method" value={method} onChange={(e) => select(e.target.value)}>
                <option>GET</option>
                <option>POST</option>
              </select>
              <input
                aria-label="Local endpoint"
                value={url}
                onChange={(e) => address(e.target.value)}
              />
              <button onClick={() => void run()}>Review request</button>
            </div>
            {method === "POST" && (
              <textarea
                value={body}
                onChange={(e) => write(e.target.value)}
                aria-label="JSON body"
                maxLength={20000}
              />
            )}
          </>
        ) : (
          <small>Local API testing requires desktop confirmation.</small>
        )
      ) : (
        <>
          <small>Paths in the current project · {files.length} files</small>
          <pre>
            {files
              .map((f) =>
                f
                  .split("/")
                  .map((p, i) => "  ".repeat(i) + "└ " + p)
                  .join("\n"),
              )
              .join("\n")}
          </pre>
          <button
            onClick={() =>
              print(
                "# Project inventory\n\n" +
                  files.map((f) => "- " + f).join("\n") +
                  "\n\n## Current file\n\n" +
                  file +
                  "\n\n" +
                  text
                    .split("\n")
                    .filter((l) =>
                      /^(export |class |def |function |interface |import |from )/.test(l),
                    )
                    .join("\n"),
              )
            }
          >
            Generate file documentation
          </button>
        </>
      )}
      {output && <pre>{output}</pre>}
    </details>
  );
}

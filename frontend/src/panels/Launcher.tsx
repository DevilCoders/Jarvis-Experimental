import { useState } from "react";
import { Command } from "lucide-react";
import type { Panel } from "./Tools";
const options: [Panel, string][] = [
  ["Deployments", "Workers and batches"],
  ["Alerts", "Resource warnings"],
  ["Task board", "Project deadlines and notes"],
  ["Missions", "Multi-role AI jobs"],
  ["AI providers", "Models and inference lab"],
  ["Knowledge", "Encrypted memory"],
  ["Builder", "Editor, SQL and API tools"],
  ["Terminal", "Git, tests and services"],
  ["Queries", "Voice commands"],
  ["Research", "Citations and OCR"],
  ["Web Search", "External search"],
  ["Automation", "Schedules and pipelines"],
  ["Plugins", "Signed command packs"],
  ["Infrastructure", "Processes and monitors"],
  ["Lighting", "Home Assistant"],
  ["System Control", "Hardware and appearance"],
  ["Activity", "Privacy and API activity"],
  ["Memory", "Current session"],
  ["Settings", "Speech and microphone"],
  ["Calculator", "Arithmetic"],
  ["Logs", "Session events"],
];
export function Launcher({ open }: { open: (p: Panel) => void }) {
  const [q, type] = useState("");
  const entries = options.filter((p) => p.join(" ").toLowerCase().includes(q.toLowerCase().trim()));
  return (
    <div className="bench">
      <h3>
        <Command />
        Jump to a tool · Ctrl+K
      </h3>
      <input
        autoFocus
        aria-label="Find tool"
        placeholder="Search tools by name or purpose…"
        value={q}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && entries.length) open(entries[0][0]);
        }}
      />
      <div className="duo">
        {entries.map(([key, desc]) => (
          <button key={key} onClick={() => open(key)}>
            <strong>{key}</strong>
            <small>{desc}</small>
          </button>
        ))}
      </div>
      {!entries.length && "No matching tools."}
    </div>
  );
}

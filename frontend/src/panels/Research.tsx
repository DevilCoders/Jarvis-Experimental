import { useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { api } from "../services/api";
import { put, related, useVault } from "../services/vault";
import { download } from "./Builder";

export function WebSearch({ locked }: { locked: boolean }) {
  const [q, type] = useState(""),
    [error, warn] = useState("");
  const url = "https://duckduckgo.com/?q=" + encodeURIComponent(q.trim());
  return (
    <section className="bench">
      <h3>
        <Search />
        External search
      </h3>
      {locked ? (
        <p>
          Web search is disabled in private-only mode. Research can search your unlocked vault
          offline.
        </p>
      ) : (
        <>
          <label>
            Search terms
            <input value={q} maxLength={400} onChange={(e) => type(e.target.value)} />
          </label>
          <small>
            Only the terms you enter here will be sent to DuckDuckGo in your browser. The assistant
            does not read the results.
          </small>
          <pre>{url}</pre>
          <button
            className="primary"
            disabled={!q.trim()}
            onClick={() => {
              if (window.desktop)
                window.desktop.search(q.trim()).catch(() => warn("Cannot launch browser."));
              else if (confirm("Search DuckDuckGo for " + q.trim() + "?"))
                window.open(url, "_blank", "noopener,noreferrer");
            }}
          >
            Review and open search
          </button>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}

export function Research({ memory }: { memory: () => void }) {
  const vault = useVault();
  const [q, type] = useState(""),
    [title, name] = useState(""),
    [text, write] = useState(""),
    [message, notify] = useState(""),
    [busy, set] = useState(false);
  const docs = vault?.entries.filter((e) => e.project === vault.project) ?? [];
  const sources = related(docs, q)
    .slice(0, 8)
    .map((entry, i) => {
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      const scored = entry.text
        .split(/\n+|(?<=[.!?])\s+/)
        .filter(Boolean)
        .map((s) => ({ s, score: terms.filter((w) => s.toLowerCase().includes(w)).length }));
      return {
        n: i + 1,
        source: entry.title,
        excerpt: scored
          .sort((a, b) => b.score - a.score)
          .slice(0, 2)
          .map((p) => p.s)
          .join(" ")
          .slice(0, 640),
      };
    });
  const report = sources
    .map(({ source, n, excerpt }) => "[" + n + "] " + source + "\n" + excerpt)
    .join("\n\n");
  async function read(file: File) {
    set(true);
    notify("");
    try {
      if (file.size > 3900000) throw Error("Choose a PNG under 3.9 MB.");
      const raw = await file.arrayBuffer();
      if (new DataView(raw).getUint32(0) !== 0x89504e47) throw Error("Choose a PNG screenshot.");
      const value = await api<string>("research/ocr", raw);
      write(value);
      name(file.name);
      if (!value) notify("No text recognized.");
    } catch (e) {
      notify(String(e));
    } finally {
      set(false);
    }
  }
  return (
    <section className="bench">
      <div className="bar">
        <h3>
          <BookOpen />
          Local research
        </h3>
        <button onClick={memory}>
          {vault ? "Project · " + vault.project : "Unlock encrypted memory"}
        </button>
      </div>
      <small>
        Search the current vault project for ranked text passages. Citations show the saved source
        title. Exports are plain text.
      </small>
      {vault && (
        <>
          <label>
            Find evidence
            <input value={q} onChange={(e) => type(e.target.value)} maxLength={300} />
          </label>
          {sources.length ? (
            <>
              <div className="rows">
                {sources.map((c) => (
                  <div key={c.n} className="tile">
                    <strong>
                      [{c.n}] {c.source}
                    </strong>
                    <p>{c.excerpt}</p>
                  </div>
                ))}
              </div>
              <button onClick={() => download(new Blob([q + "\n\n" + report]), "research.txt")}>
                Export excerpts and sources
              </button>
            </>
          ) : (
            <small>No matching passages.</small>
          )}
        </>
      )}
      <h3>Source notebook</h3>
      <small>
        Paste text or import a PNG through local Tesseract OCR. Set JARVIS_TESSERACT to the
        executable path to enable OCR. The image is never archived.
      </small>
      <label>
        PNG screenshot
        <input
          type="file"
          accept="image/png"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void read(f);
            e.target.value = "";
          }}
        />
      </label>
      <label>
        Source title or URL
        <input value={title} onChange={(e) => name(e.target.value)} maxLength={400} />
      </label>
      <label>
        Review source text
        <textarea rows={5} value={text} onChange={(e) => write(e.target.value)} maxLength={32000} />
      </label>
      <button
        disabled={busy || !vault || !title.trim() || !text.trim()}
        onClick={() => {
          if (vault) {
            set(true);
            void put({ kind: "document", title, text, tags: "research", project: vault.project })
              .then(
                () => {
                  write("");
                  name("");
                  notify("Saved source");
                },
                (e) => notify(String(e)),
              )
              .finally(() => set(false));
          }
        }}
      >
        Save to encrypted memory
      </button>
      {busy ? "Processing locally…" : message}
    </section>
  );
}

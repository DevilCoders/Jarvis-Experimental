import { useEffect, useState } from "react";
import { PackageCheck } from "lucide-react";
import { api } from "../services/api";
type Manifest = {
  id: string;
  name: string;
  description: string;
  version: string;
  enabled: boolean;
  fingerprint: string;
  commands: { phrase: string; reply: string }[];
};
function Summary({ item }: { item: Manifest }) {
  return (
    <div className="bench tile">
      <h3>
        {item.name} · {item.version}
      </h3>
      <small>
        {item.id} · {item.description}
      </small>
      <strong style={{ overflowWrap: "anywhere" }}>Key SHA-256 · {item.fingerprint}</strong>
      {item.commands.map((c) => (
        <div key={c.phrase}>
          <strong>{c.phrase}</strong> → {c.reply}
        </div>
      ))}
    </div>
  );
}
export function Plugins() {
  const [items, update] = useState<Manifest[]>([]),
    [preview, show] = useState<{ item: Manifest; data: object }>(),
    [error, warn] = useState(""),
    [busy, set] = useState(false);
  async function run(action: () => Promise<void>) {
    warn("");
    set(true);
    try {
      await action();
    } catch (e) {
      warn(String(e));
    } finally {
      set(false);
    }
  }
  useEffect(() => {
    void run(async () => update(await api("plugins")));
  }, []);
  const change = (id: string, action: string) =>
    run(async () => update(await api("plugins/manage", { id, action })));
  return (
    <section className="bench">
      <h3>
        <PackageCheck />
        Offline plugins
      </h3>
      <small>
        Signed phrase packs can reply with fixed text after your workflows and queries. They cannot
        run code, use the network or access files.
      </small>
      <label>
        Inspect a signed pack
        <input
          type="file"
          accept=".json"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            show(undefined);
            if (f)
              void run(async () => {
                if (f.size > 110000) throw Error("Pack too large.");
                const data = JSON.parse(await f.text());
                if (typeof data?.payload !== "string" || !data.public_key || !data.signature)
                  throw Error("Select a signed JSON envelope.");
                const item = await api<Manifest>("plugins/inspect", data);
                show({ item, data });
              });
          }}
        />
      </label>
      {preview && (
        <>
          <Summary item={preview.item} />
          <p>
            Compare this key with the publisher’s fingerprint. A valid signature alone cannot
            establish identity. Installing replaces the same ID and enables its phrases.
          </p>
          <div className="bar">
            <button
              disabled={busy}
              className="primary"
              onClick={() =>
                run(async () => {
                  update(
                    await api(
                      "plugins/install?fingerprint=" + preview.item.fingerprint,
                      preview.data,
                    ),
                  );
                  show(undefined);
                })
              }
            >
              Trust key and install
            </button>
            <button onClick={() => show(undefined)}>Cancel</button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <h3>Installed · {items.length}/32</h3>
      {items.map((item) => (
        <div className="bench" key={item.id}>
          <Summary item={item} />
          <div className="bar">
            <button
              disabled={busy}
              onClick={() => change(item.id, item.enabled ? "disable" : "enable")}
            >
              {item.enabled ? "Disable" : "Enable"}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (confirm("Uninstall " + item.name + "?")) void change(item.id, "uninstall");
              }}
            >
              Uninstall
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}

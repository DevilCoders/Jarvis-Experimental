import { useSyncExternalStore } from "react";
import { api } from "./api";

export type RecordKind =
  | "note"
  | "document"
  | "conversation"
  | "preference"
  | "correction"
  | "decision"
  | "mission"
  | "task";
export type Memory = {
  id: string;
  lane?: "Backlog" | "Active" | "Done";
  due?: number;
  kind: RecordKind;
  project: string;
  title: string;
  text: string;
  tags: string;
  updated: number;
};
type VaultData = { project: string; archive: boolean; recall: boolean; entries: Memory[] };
type Envelope = { version: 1; revision: number; salt: string; nonce: string; ciphertext: string };
const utf8 = new TextEncoder();
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
function unhex(s: string, length: number) {
  if (typeof s !== "string" || s.length !== 2 * length || !/^[a-f0-9]+$/.test(s))
    throw Error("Damaged backup");
  return Uint8Array.from(s.match(/../g)!, (x) => parseInt(x, 16));
}
function encode(data: ArrayBuffer) {
  const b = new Uint8Array(data);
  let raw = "";
  for (let i = 0; i < b.length; i += 16384) raw += String.fromCharCode(...b.subarray(i, i + 16384));
  return btoa(raw);
}
const label = utf8.encode("jarvis-memory-v1");
const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));
async function derive(pass: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", utf8.encode(pass), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: unhex(salt, 16), iterations: 600000, hash: "SHA-256" },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function decrypt(box: Envelope, key: CryptoKey): Promise<VaultData> {
  try {
    if (box.version !== 1) throw Error();
    const raw = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unhex(box.nonce, 12), additionalData: label },
      key,
      Uint8Array.from(atob(box.ciphertext), (s) => s.charCodeAt(0)),
    );
    const d = JSON.parse(new TextDecoder().decode(raw));
    if (
      !Array.isArray(d.entries) ||
      typeof d.project !== "string" ||
      typeof d.archive !== "boolean" ||
      typeof d.recall !== "boolean" ||
      d.entries.some(
        (e: Memory) =>
          !Number.isFinite(e.updated) ||
          (e.due !== undefined &&
            (!Number.isSafeInteger(e.due) || !Number.isFinite(new Date(e.due).getTime()))) ||
          (e.lane !== undefined && !["Backlog", "Active", "Done"].includes(e.lane)) ||
          [e.kind, e.id, e.title, e.project, e.text, e.tags].some((v) => typeof v !== "string"),
      )
    )
      throw Error();
    return d;
  } catch {
    throw Error("Wrong passphrase or damaged vault.");
  }
}
type Open = { data: VaultData; key: CryptoKey; box: Envelope };
let active: Open | undefined;
let timer = 0,
  epoch = 0;
const listeners = new Set<() => void>();
function publish() {
  listeners.forEach((fn) => fn());
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useVault() {
  return useSyncExternalStore(subscribe, () => active?.data);
}
export function lock() {
  epoch++;
  clearTimeout(timer);
  active = undefined;
  publish();
}
function resetTimer() {
  clearTimeout(timer);
  timer = window.setTimeout(lock, 15 * 60 * 1000);
}
export async function unlock(pass: string, create: boolean, backup?: File) {
  if (active) throw Error("First lock the current vault.");
  const seq = ++epoch;
  const previous = await api<Envelope | null>("vault");
  if (!backup && create !== !previous) throw Error("Vault state changed. Reopen this panel.");
  if (!previous && !backup && pass.length < 12) throw Error("Use at least 12 characters.");
  if (backup && backup.size > 4000000) throw Error("Backup exceeds the vault size limit.");
  const box: Envelope = backup
    ? JSON.parse(await backup.text())
    : (previous ?? { version: 1, revision: 0, salt: hex(random(16)), nonce: "", ciphertext: "" });
  const key = await derive(pass, box.salt);
  const data: VaultData =
    backup || previous
      ? await decrypt(box, key)
      : { project: "Personal", archive: false, recall: false, entries: [] };
  if (seq !== epoch) return;
  if (backup || !previous) {
    if (backup) {
      data.archive = false;
      data.recall = false;
    }
    box.revision = previous?.revision ?? 0;
    await persist({ key, box, data });
  }
  if (seq !== epoch) return;
  active = { key, box, data };
  resetTimer();
  publish();
}
async function persist(session: Open) {
  const iv = random(12);
  const raw = utf8.encode(JSON.stringify(session.data));
  if (raw.length > 2900000) throw Error("Vault full. Export a backup and remove old records.");
  const ciphertext = encode(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: label }, session.key, raw),
  );
  const next: Envelope = {
    version: 1,
    salt: session.box.salt,
    revision: session.box.revision,
    nonce: hex(iv),
    ciphertext,
  };
  next.revision = await api<number>("vault", next);
  Object.assign(session.box, next);
}
let pending = Promise.resolve();
export function change(update: (d: VaultData) => VaultData) {
  const seq = epoch;
  const op = pending.then(async () => {
    if (!active || seq !== epoch) throw Error("Unlock the vault first.");
    const current = active;
    const data = update(current.data);
    await persist({ ...current, data });
    if (current === active) {
      current.data = data;
      resetTimer();
      publish();
    }
  });
  pending = op.catch(() => {});
  return op;
}
export function put(input: Omit<Memory, "id" | "updated"> & { id?: string }) {
  if (!input.title.trim() || !input.text.trim() || !input.project.trim())
    return Promise.reject(Error("Enter a title, project and content."));
  const next: Memory = { ...input, updated: Date.now(), id: input.id || crypto.randomUUID() };
  return change((d) => ({ ...d, entries: [next, ...d.entries.filter((e) => e.id !== next.id)] }));
}
export function archive(
  source: string,
  question: string,
  answer: string,
  kind: RecordKind = "conversation",
) {
  if (!active?.data.archive) return Promise.resolve();
  return put({
    project: active.data.project,
    kind,
    title: question.slice(0, 100),
    text: question + "\n\n" + answer,
    tags: source,
  });
}
export function backup() {
  if (!active) return;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(active.box)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "jarvis-memory.encrypted.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Offline term vectors with concept expansion and second-order co-occurrence.
const concepts = [
  "bug defect regression error crash failure fault broken exception",
  "auth authentication credentials login signin password",
  "deploy release ship publish distribution package",
  "ram memory usage capacity",
  "speed performance optimize latency slow",
  "database storage sqlite db",
  "privacy offline local private confidentiality",
  "gpu graphics vram",
  "testing tests test verify validation",
  "documentation guide docs readme",
  "voice speech audio microphone",
].map((x) => x.split(" "));
const words = (s: string) =>
  s
    .toLowerCase()
    .match(/[\p{L}\p{N}_-]{2,}/gu)
    ?.filter(
      (w) => !"the is to a for this an you of and in on it at with from as".split(" ").includes(w),
    ) ?? [];
const lexicon = new Map<string, string>(
  concepts.flatMap((list, i) => list.map((w) => [w, "#" + i] as const)),
);
function terms(input: string) {
  const set = new Set(words(input));
  for (const word of set) {
    const group = lexicon.get(word);
    if (group) set.add(group);
  }
  return set;
}
export function related(entries: Memory[], q: string) {
  if (!q.trim()) return entries;
  const query = terms(q);
  const docs = entries.map((e) => ({
    e,
    t: terms([e.title, e.tags, e.kind, e.text].join(" ")),
    h: terms(e.title + " " + e.tags),
  }));
  const freq = new Map<string, number>();
  for (const d of docs) for (const t of d.t) freq.set(t, (freq.get(t) ?? 0) + 1);
  const idf = (w: string) => 1 + Math.log((1 + docs.length) / (1 + (freq.get(w) ?? 0)));
  const co = new Map<string, number>();
  for (const d of docs)
    if (d.t.size <= 160 && Array.from(query).some((w) => d.t.has(w))) {
      for (const w of d.t)
        if (!query.has(w) && !w.startsWith("#") && (freq.get(w) ?? 0) > 1)
          co.set(w, (co.get(w) ?? 0) + 1);
    }
  return docs
    .map(({ e, t, h }) => {
      let score = 0,
        neighbors = 0;
      for (const w of query)
        if (t.has(w)) score += idf(w) * (w.startsWith("#") ? 0.6 : 1) * (h.has(w) ? 2 : 1);
      for (const w of t) if (co.has(w)) neighbors += idf(w);
      if (
        e.text.toLowerCase().includes(q.trim().toLowerCase()) ||
        e.title.toLowerCase().includes(q.trim().toLowerCase())
      )
        score += 3;
      return {
        e,
        score: score ? score + Math.min(1, neighbors * 0.05) : neighbors >= 3 ? 0.25 : 0,
      };
    })
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.e);
}
export function privateRecall(text: string) {
  const d = active?.data;
  if (!d?.recall) return "";
  const scope = d.entries.filter((e) => e.project === d.project);
  const selected = [
    ...scope.filter((e) => e.kind === "preference").slice(0, 2),
    ...related(
      scope.filter((e) => e.kind !== "preference"),
      text,
    ).slice(0, 4),
  ];
  return selected
    .map((e) => e.kind + " · " + e.title + "\n" + e.text.slice(0, 1200))
    .join("\n\n")
    .slice(0, 5000);
}

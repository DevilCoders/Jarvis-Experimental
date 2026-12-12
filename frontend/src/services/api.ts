export type Rule = {
  id: string;
  enabled: boolean;
  patterns: string[];
  responses: string[];
  category: string;
  action: string | null;
  priority: number;
  mode: "exact" | "keyword" | "fuzzy";
};
export type Settings = {
  alerts: import("./signals").Limits;
  theme: string;
  wake_phrase: string;
  recognition: "vosk" | "whisper";
  synthesis: "espeak" | "piper";
  pronunciation: Record<string, string>;
  voice: string;
  language: string;
  speed: number;
  volume: number;
  threshold: number;
  gain: number;
  silence: number;
  mode: "continuous" | "wake";
  speech: boolean;
  debug: boolean;
  fallback: string;
};
export type Briefing = {
  id: string;
  name: string;
  steps: string[];
  daily: string | null;
  days: number[];
  schedule_paused: boolean;
};
export type FlowNode = {
  workflow: string;
  repeat: number;
  retries: number;
  parallel: boolean;
  approval: boolean;
  condition: "always" | "cpu" | "ram";
  threshold: number;
};
export type Pipeline = {
  id: string;
  name: string;
  nodes: FlowNode[];
  trigger: "manual" | "cpu" | "ram" | "startup";
  threshold: number;
  enabled: boolean;
};
export type Config = {
  pipelines: Pipeline[];
  rules: Rule[];
  settings: Settings;
  workflows: Briefing[];
};
export type Metrics = {
  cpu: number;
  ram: number;
  disk: number | null;
  available: number;
  gpu: number | null;
  vram: number | null;
  temp: number | null;
};
export type ProviderName = "codex" | "claude" | "ollama" | "custom" | "private";
export type Profile = { model: string; endpoint: string; protocol: "chat" | "simple" };
export type AI = {
  private_only: boolean;
  runtime_only: boolean;
  runtime_configured: boolean;
  active: ProviderName;
  routing: "off" | "typed" | "voice";
  profiles: Record<ProviderName, Profile>;
  credentials: Record<ProviderName, "none" | "environment" | "session">;
};
export type Boot = {
  engines: { whisper: boolean; piper: boolean };
  ai: AI;
  config: Config;
  actions: string[];
  languages: string[];
  voices: string[];
  metrics: Metrics;
};
export type Reply = {
  notice?: string;
  response: string;
  action: string | null;
  match: string | null;
  method: string;
  score: number;
};
export type Turn = Reply & { query: string; time: string };
export type State =
  | "INITIALIZING"
  | "STANDBY"
  | "LISTENING"
  | "USER_SPEAKING"
  | "PROCESSING"
  | "RESPONDING"
  | "SPEAKING"
  | "EXECUTING"
  | "ERROR"
  | "OFFLINE";

declare global {
  interface Window {
    desktop?: {
      localHttp: (url: string, method: string, body: string) => Promise<string>;
      terminal: {
        start: (project: string, preset: string) => Promise<string | null>;
        input: (id: string, data: string | number[] | null) => void;
        listen: (cb: (data: string | null) => void) => () => void;
      };
      display: (action: "pin" | "next") => void;
      search: (q: string) => Promise<boolean>;
      minimize: () => void;
      fullscreen: () => void;
      close: () => void;
      browser: () => Promise<boolean>;
      project?: (name: string) => Promise<void>;
    };
  }
}

export async function request(path: string, body?: object, signal?: AbortSignal) {
  const binary = body instanceof ArrayBuffer;
  const r = await fetch("/api/" + path, {
    method: body === undefined ? "GET" : path === "config" ? "PUT" : "POST",
    headers: {
      "X-Jarvis": "1",
      "Content-Type": binary ? "application/octet-stream" : "application/json",
    },
    body: binary ? body : JSON.stringify(body),
    signal,
  });
  if (!r.ok) {
    const detail = (await r.json().catch(() => ({}))).detail;
    throw Error(
      typeof detail === "string"
        ? detail
        : (detail?.[0]?.msg ?? "Local service error: " + r.status),
    );
  }
  return r;
}
export async function api<T>(path: string, body?: object): Promise<T> {
  return (await request(path, body)).json();
}

export function telemetry(
  onInit: (data: Boot) => void,
  onMetrics: (m: Metrics) => void,
  offline: () => void,
) {
  let closed = false,
    socket: WebSocket | undefined,
    retry: number,
    timer: number;
  async function connect() {
    try {
      const data = await api<Boot>("init");
      if (closed) return;
      onInit(data);
      socket = new WebSocket("ws://" + location.host + "/api/live");
      socket.onmessage = (e) => onMetrics(JSON.parse(e.data));
      socket.onopen = () => {
        timer = window.setInterval(() => {
          if (socket?.readyState === 1) socket.send("metrics");
        }, 2000);
      };
      socket.onclose = schedule;
    } catch {
      schedule();
    }
  }
  function schedule() {
    clearInterval(timer);
    if (!closed) {
      offline();
      retry = window.setTimeout(connect, 2500);
    }
  }
  void connect();
  return () => {
    closed = true;
    clearTimeout(retry);
    clearInterval(timer);
    socket?.close();
  };
}

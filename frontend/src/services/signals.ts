import type { Metrics } from "./api";
export const keys = ["cpu", "ram", "gpu", "vram", "temp", "disk"] as const;
export type Sensor = (typeof keys)[number];
export type Limits = Record<Sensor, number> & { enabled: boolean; samples: number };
export type Signal = { key: Sensor; value: number; limit: number; at: number; recovery: boolean };

export function detector() {
  let previous = 0,
    config = "";
  const pending = new Map<Sensor, number>(),
    active = new Set<Sensor>();
  return (m: Metrics, p: Limits, now: number) => {
    const signature = JSON.stringify(p);
    if (signature !== config || now - previous > 12000) {
      pending.clear();
      active.clear();
      config = signature;
    }
    previous = now;
    const list: Signal[] = [];
    if (p.enabled)
      for (const key of keys) {
        const value = m[key],
          limit = p[key];
        if (value == null || !Number.isFinite(value)) {
          pending.delete(key);
          continue;
        }
        const recovery = active.has(key);
        const met = recovery ? value < Math.max(1, limit - 3) : value >= limit;
        const hits = met ? (pending.get(key) ?? 0) + 1 : 0;
        pending.set(key, hits);
        if (hits >= p.samples) {
          list.push({ key, value, limit, at: now, recovery });
          pending.delete(key);
          if (recovery) active.delete(key);
          else active.add(key);
        }
      }
    return list;
  };
}

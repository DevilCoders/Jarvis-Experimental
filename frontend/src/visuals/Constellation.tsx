import { useEffect, useMemo, useRef } from "react";
import { useVault } from "../services/vault";
import { useMissions } from "../services/missions";
import type { Rule } from "../services/api";

export type Scene = "Earth" | "Queries" | "Memory" | "Missions";
type Particle = { name: string; group: string; state: string };

export function Constellation({ scene, rules }: { scene: Scene; rules: Rule[] }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    status = useRef<HTMLOutputElement>(null);
  const data = useVault(),
    jobs = useMissions();
  const points = useMemo<Particle[]>(() => {
    switch (scene) {
      case "Queries":
        return rules
          .filter((r) => r.enabled)
          .map((r) => ({ name: r.patterns[0], group: r.category, state: r.mode }));
      case "Memory":
        return (data?.entries ?? []).map((r) => ({
          name: r.title,
          group: r.project,
          state: r.kind,
        }));
      default:
        return jobs.flatMap((job, i) =>
          job.steps.map((s) => ({
            name: s.role,
            group: job.title + " " + (i + 1),
            state: s.state,
          })),
        );
    }
  }, [rules, scene, jobs, data]);
  useEffect(() => {
    const el = canvas.current!,
      label = status.current!,
      ctx = el.getContext("2d")!;
    const groups = Array.from(new Set(points.slice(0, 120).map((p) => p.group)));
    const names = new Map(groups.map((g, i) => [g, i]));
    let yaw = 0,
      pitch = 0.25,
      frame = 0,
      last = 0,
      held = false,
      paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let mx = -1,
      my = -1;
    function draw(t: number) {
      frame = requestAnimationFrame(draw);
      if (t - last < 32) return;
      if (!paused && !held && mx < 0) yaw += Math.min(50, t - last) * 0.00018;
      last = t;
      const w = el.clientWidth,
        h = el.clientHeight,
        d = Math.min(devicePixelRatio, 2);
      if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) {
        el.width = Math.round(w * d);
        el.height = Math.round(h * d);
      }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2,
        cy = h * 0.355,
        r = Math.min(w * 0.35, h * 0.38);
      const project = (x: number, y: number, z: number) => {
        const a = x * Math.cos(yaw) - z * Math.sin(yaw),
          b = z * Math.cos(yaw) + x * Math.sin(yaw);
        const depth = b * Math.cos(pitch) + y * Math.sin(pitch),
          k = 1 + depth * 0.21;
        return {
          x: cx + a * r * k,
          y: cy + (y * Math.cos(pitch) - b * Math.sin(pitch)) * r * k,
          z: depth,
        };
      };
      const hubs = groups.map((_, i) => {
        const a = (i * 2 * Math.PI) / groups.length;
        return { x: 0.96 * Math.cos(a), y: 0.58 * Math.sin(a), z: 0.4 * Math.sin(a * 2) };
      });
      const centers = hubs.map((p) => project(p.x, p.y, p.z));
      const nodes = points
        .slice(0, 120)
        .map((obj, i) => {
          const n = names.get(obj.group)!,
            p = hubs[n],
            a = 2.4 * i,
            b = 0.16 + (i % 4) * 0.06;
          return {
            ...project(p.x + Math.cos(a) * b, p.y + Math.sin(a) * b * 0.72, p.z + Math.cos(i) * b),
            obj,
            n,
          };
        })
        .sort((a, b) => a.z - b.z);
      const line = (
        from: { x: number; y: number },
        to: { x: number; y: number },
        color: string,
      ) => {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle = color;
        ctx.stroke();
      };
      function dot(x: number, y: number, size: number, color: string) {
        ctx.shadowBlur = 14;
        ctx.shadowColor = color;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, 2 * Math.PI);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
      ctx.font = "bold 14px Rajdhani, sans-serif";
      ctx.textAlign = "center";
      for (let j = 0; j < 4; j++) {
        ctx.strokeStyle = "#00acfa30";
        ctx.beginPath();
        ctx.ellipse(cx, cy, r * (1.12 + j * 0.035), r * (0.72 + j * 0.035), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const c of centers) line({ x: cx, y: cy }, c, "#30def99c");
      for (const p of nodes) line(centers[p.n], p, "#1acfff85");
      let hovered = "";
      for (const { obj, x, y, z } of nodes) {
        const hot = Math.hypot(x - mx, y - my) < 10;
        const tone =
          (
            {
              running: "#ffce55",
              failed: "#ff3857",
              done: "#27ffb0",
              cancelled: "#859ebc",
            } as Record<string, string>
          )[obj.state] || "#4de4ff";
        dot(x, y, hot ? 7 : 3 + z * 0.9, tone);
        if (hot) hovered = obj.name + " · " + obj.state;
      }
      const labels: { x: number; y: number }[] = [];
      for (const [i, p] of centers.entries()) {
        dot(p.x, p.y, 5, "#ff4a5b");
        if (Math.hypot(p.x - mx, p.y - my) < 10) hovered = groups[i];
        if (labels.some((l) => Math.abs(p.y - l.y) < 18 && Math.abs(p.x - l.x) < 108)) continue;
        labels.push(p);
        ctx.fillStyle = "#00131eee";
        ctx.fillRect(p.x - 54, p.y - 25, 108, 18);
        ctx.fillStyle = "#9ff4ff";
        ctx.fillText(groups[i].slice(0, 18), p.x, p.y - 12, 106);
      }
      const core = ctx.createRadialGradient(cx, cy, 1, cx, cy, 60);
      core.addColorStop(0, "#00b8ed77");
      core.addColorStop(1, "#00afff00");
      ctx.fillStyle = core;
      ctx.fillRect(cx - 60, cy - 60, 120, 120);
      dot(cx, cy, 9, "#bcfcff");
      ctx.fillStyle = "#cffaff";
      ctx.fillText(
        nodes.length
          ? scene + " · " + nodes.length + (points.length > 120 ? " of " + points.length : "")
          : scene === "Memory"
            ? "Unlock memory and add notes"
            : "No active records",
        cx,
        cy + 30,
      );
      label.textContent = hovered;
    }
    el.onpointerdown = (e) => {
      held = true;
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove = (e) => {
      mx = e.offsetX;
      my = e.offsetY;
      if (held) {
        yaw += e.movementX * 0.008;
        pitch += e.movementY * 0.008;
      }
    };
    el.onlostpointercapture = () => {
      held = false;
    };
    el.onpointerleave = () => {
      mx = my = -1;
    };
    el.onkeydown = (e) => {
      switch (e.key) {
        case "ArrowRight":
          yaw += 0.2;
          break;
        case "ArrowLeft":
          yaw -= 0.2;
          break;
        case "ArrowUp":
          pitch += 0.15;
          break;
        case "ArrowDown":
          pitch -= 0.15;
          break;
        case " ":
          paused = !paused;
          break;
        case "Home":
          yaw = 0;
          pitch = 0.25;
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [points, scene]);
  return (
    <>
      <canvas
        className="earth"
        ref={canvas}
        tabIndex={0}
        aria-label={scene + " constellation. Drag to rotate. Space to pause."}
      />
      <output className="globeLabel" ref={status} />
    </>
  );
}

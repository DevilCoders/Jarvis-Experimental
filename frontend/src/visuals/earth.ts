import { drawNetwork } from "./network";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import atlasUrl from "world-atlas/land-50m.json?url";

export async function loadLand() {
  const response = await fetch(atlasUrl);
  if (!response.ok) throw Error("Could not load local map data");
  return (await response.json()) as Topology;
}

const TAU = Math.PI * 2;
const W = 2048,
  H = W / 2;

// Bake an equirectangular phosphor texture once. The silhouette, grid and
// illumination are evaluated separately, so the limb stays fixed in eye space.
function texture(atlas: Topology) {
  const map = document.createElement("canvas");
  map.width = W;
  map.height = H;
  const ctx = map.getContext("2d")!;
  const land = feature(atlas, atlas.objects.land as GeometryCollection);
  ctx.fillStyle = "#777";
  ctx.strokeStyle = "white";
  ctx.lineWidth = 1.6;
  for (const { geometry } of land.features) {
    if (geometry.type !== "MultiPolygon" && geometry.type !== "Polygon") continue;
    for (const polygon of geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.coordinates) {
      ctx.beginPath();
      for (const ring of polygon) {
        for (const [lon, lat] of ring) ctx.lineTo((lon / 360 + 0.5) * W, (0.5 - lat / 180) * H);
        ctx.closePath();
      }
      ctx.fill("evenodd");
      ctx.stroke();
    }
  }
  const pixels = ctx.getImageData(0, 0, W, H).data;
  const raster = new Uint8Array(W * H);
  for (let i = 0; i < raster.length; i++) {
    const x = i % W,
      y = i >> 11;
    const grid = x % 85 === 0 || y % 85 === 0 ? 16 : 0;
    const mask = (pixels[i * 4] * pixels[i * 4 + 3]) / 255;
    const point = x % 4 < 2 && y % 4 < 2;
    const noise = Math.random();
    const coverage =
      0.65 + 0.22 * Math.sin(x * 0.05 + y * 0.012) + 0.13 * Math.sin(y * 0.08 - x * 0.1);
    const lights = mask > 0 && noise > 0.957 ? 170 : 0;
    raster[i] = Math.min(
      255,
      grid +
        (mask > 0
          ? mask * (0.16 + noise * (point ? 1.38 : 0.32)) * coverage +
            lights +
            (mask > 165 ? 85 : 0)
          : noise * 6 + (noise > 0.996 ? 55 : 0)),
    );
  }
  return raster;
}

// Software fallback for computers without WebGL2. Only depth and lighting are
// fixed. Inverse rotation recomputes UVs at each frame to support true tilt.
function cpuGlobe(tex: Uint8Array) {
  const surface = document.createElement("canvas");
  const n = (surface.width = surface.height = 440);
  const ctx = surface.getContext("2d")!;
  const frame = ctx.createImageData(n, n),
    data = frame.data;
  const depth = new Float32Array(n * n),
    rim = new Float32Array(n * n),
    shade = new Float32Array(n * n);
  const position = Float32Array.from({ length: n }, (_, i) => ((i + 0.5) * 2) / n - 1);
  for (let i = 0; i < n * n; i++) {
    const x = position[i % n],
      y = -position[Math.floor(i / n)];
    const z = Math.sqrt(1 - x * x - y * y);
    if (!Number.isFinite(z)) continue;
    depth[i] = z;
    rim[i] = Math.pow(1 - z, 3) * 210 + Math.pow(1 - z, 1.3) * 38;
    shade[i] = 0.88 + 0.34 * y + 0.36 * (1 - z);
    data[i * 4 + 3] = 255;
  }
  let previous = NaN,
    lastPitch = NaN;
  return (angle: number, pitch: number) => {
    if (angle === previous && pitch === lastPitch) return surface;
    previous = angle;
    lastPitch = pitch;
    const cos = Math.cos(pitch),
      sin = Math.sin(pitch),
      offset = (0.5 + angle / TAU) * W;
    for (let j = 0; j < n; j++) {
      const y = -position[j];
      for (let k = 0; k < n; k++) {
        const i = j * n + k,
          z = depth[i];
        if (!z) continue;
        const u = offset + (Math.atan2(position[k], z * cos - y * sin) * W) / TAU;
        const v = (0.5 - Math.asin(Math.max(-1, Math.min(1, y * cos + z * sin))) / Math.PI) * H;
        const row = Math.min(H - 1, Math.floor(v)) * W;
        const col = Math.floor(u),
          fraction = u - col;
        const light =
          (tex[row + (col & (W - 1))] * (1 - fraction) +
            tex[row + ((col + 1) & (W - 1))] * fraction) *
            shade[i] +
          rim[i];
        data[i * 4] = Math.max(0, light - 165) * 1.8;
        data[i * 4 + 1] = 12 + light * 1.12;
        data[i * 4 + 2] = 25 + light * 1.66;
      }
    }
    ctx.putImageData(frame, 0, 0);
    return surface;
  };
}

function spark(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, "white");
  g.addColorStop(0.14, "#5effff");
  g.addColorStop(0.35, "#00cbff80");
  g.addColorStop(1, "#00aaff00");
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

export function paintEarth(canvas: HTMLCanvasElement, atlas: Topology, caption: HTMLElement) {
  const c = canvas.getContext("2d")!;
  const tex = texture(atlas);
  let software: ReturnType<typeof cpuGlobe> | undefined;
  let gpu: ReturnType<typeof import("./globe").gpuGlobe> | undefined;
  let disposed = false;
  const gl = document
    .createElement("canvas")
    .getContext("webgl2", { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true });
  canvas.dataset.renderer = "canvas";
  if (gl)
    void import("./globe")
      .then(({ gpuGlobe }) => {
        if (disposed) return;
        gpu = gpuGlobe(gl, tex, W);
        canvas.dataset.renderer = "three";
        software = undefined;
      })
      .catch(() => {
        canvas.dataset.renderer = "canvas";
      });

  let drag: { id: number; x: number; y: number } | null = null;
  let pointer: number[] | null = null;
  let phase = 0,
    latitude = 0.25,
    paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let heldUntil = 0;
  const clamp = (n: number) => Math.max(-1.5, Math.min(1.5, n));
  const radius = () => Math.min(canvas.clientWidth * 0.249, canvas.clientHeight * 0.338);
  const signal = new AbortController();
  const options = { signal: signal.signal };
  function move(e: PointerEvent) {
    const bounds = canvas.getBoundingClientRect(),
      r = radius();
    if (!r) return;
    pointer = [
      (e.clientX - bounds.left - bounds.width / 2) / r,
      (e.clientY - bounds.top - bounds.height * 0.385) / r,
    ];
    if (drag && drag.id === e.pointerId) {
      angle -= (e.clientX - drag.x) / r;
      latitude = clamp(latitude + (e.clientY - drag.y) / r);
      drag.x = e.clientX;
      drag.y = e.clientY;
    }
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (drag || e.button !== 0) return;
      move(e);
      if (!pointer || Math.hypot(...pointer) > 1.1) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      canvas.focus({ preventScroll: true });
    },
    options,
  );
  canvas.addEventListener("pointermove", move, options);
  canvas.addEventListener(
    "pointerleave",
    () => {
      pointer = null;
    },
    options,
  );
  canvas.addEventListener(
    "lostpointercapture",
    () => {
      drag = null;
      heldUntil = performance.now() + 1800;
    },
    options,
  );
  canvas.addEventListener(
    "keydown",
    (e) => {
      switch (e.key) {
        case "ArrowLeft":
          angle -= 0.23;
          break;
        case "ArrowRight":
          angle += 0.23;
          break;
        case "ArrowUp":
          latitude = clamp(latitude + 0.17);
          break;
        case "ArrowDown":
          latitude = clamp(latitude - 0.17);
          break;
        case " ":
          paused = !paused;
          break;
        case "Home":
          angle = 0.32;
          phase = 0;
          latitude = 0.25;
          break;
        default:
          return;
      }
      heldUntil = performance.now() + 1400;
      e.preventDefault();
    },
    options,
  );
  const stars = Array.from({ length: 220 }, () => [
    Math.random() * 5 - 2.5,
    Math.random() * 2.5,
    Math.random(),
  ]);
  let id = 0,
    last = -100,
    angle = 0.32,
    spin = 0;
  const tick = (ms: number) => {
    id = requestAnimationFrame(tick);
    if (ms - last < 32) return;
    const t = ms / 1000,
      dt = Math.min(0.1, (ms - last) / 1000);
    last = ms;
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!h || !w) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.floor(w * scale) || canvas.height !== Math.floor(h * scale)) {
      canvas.width = w * scale;
      canvas.height = h * scale;
    }
    const r = Math.min(w * 0.249, h * 0.338);
    c.setTransform(scale * r, 0, 0, scale * r, (w * scale) / 2, h * scale * 0.385);
    c.clearRect(-5, -3, 10, 7);
    const busy = canvas.dataset.busy === "true";
    spin += dt * (busy ? 0.93 : 0.105);
    if (!drag && !paused && ms >= heldUntil) {
      phase += dt;
      angle = (angle + dt * 0.122) % TAU;
      latitude += (0.25 - latitude) * (1 - Math.exp(-dt * 0.22));
    }
    const pitch = clamp(latitude + 0.23 * Math.sin(phase * 0.31));
    canvas.dataset.longitude = angle.toFixed(4);
    canvas.dataset.latitude = pitch.toFixed(4);
    canvas.dataset.paused = String(paused);
    for (const [x, y, a] of stars) {
      c.fillStyle = "rgba(57,208,255," + (0.46 + 0.4 * Math.sin(t * 1.4 + a * 52)) + ")";
      const s = 0.002 + 0.007 * a;
      c.fillRect(x, 1.38 - ((y + t * 0.033 * (a + 0.2)) % 2.6), s, s);
    }
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate(spin * (i % 2 ? 1 : -1) + i);
      c.strokeStyle = ["#1382bb80", "#4fcaff8a", "#007fa85e", "#24c6ff55"][i];
      c.setLineDash(
        [
          [0.003, 0.029],
          [0.14, 0.04, 0.48, 0.21],
          [0.003, 0.045],
          [0.3, 0.32],
        ][i],
      );
      c.lineWidth = [0.043, 0.005, 0.014, 0.003][i];
      c.beginPath();
      c.arc(0, 0, 1.078 + i * 0.058, 0, TAU);
      c.stroke();
      c.restore();
    }
    function orbit(front: boolean) {
      for (let i = 0; i < 2; i++) {
        c.save();
        c.rotate((i ? -0.22 : 0.165) + 0.07 * Math.sin(spin + i));
        const a = i ? 1.83 : 1.59,
          b = i ? 0.313 : 0.265;
        c.beginPath();
        c.ellipse(0, 0, a, b, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
        const g = c.createLinearGradient(-a, 0, a, 0);
        g.addColorStop(0, "#72ffff");
        g.addColorStop(0.32, "#009bcd70");
        g.addColorStop(0.66, "#11d7ff70");
        g.addColorStop(1, "#7afcff");
        c.strokeStyle = g;
        c.shadowColor = "#00cfff";
        c.shadowBlur = 6 * scale;
        c.lineWidth = 0.006;
        c.stroke();
        const phase = (spin * 3.4 + i * 3.6) % TAU;
        if (phase < Math.PI === front) spark(c, a * Math.cos(phase), b * Math.sin(phase), 0.06);
        c.restore();
      }
    }
    orbit(false);
    c.save();
    c.shadowBlur = 24 * scale;
    c.shadowColor = "#008dff";
    const useGPU = gpu && gl && !gl.isContextLost();
    const globe = useGPU ? gpu!.draw(angle, pitch) : (software ??= cpuGlobe(tex))(angle, pitch);
    c.drawImage(globe, -1, -1, 2, 2);
    c.shadowBlur = 7 * scale;
    c.shadowColor = "#07e8ff";
    c.strokeStyle = "#38ebffe6";
    c.beginPath();
    c.arc(0, 0, 1, 0, TAU);
    c.lineWidth = 0.008;
    c.stroke();
    c.restore();
    const city = drawNetwork(c, angle, pitch, t, r, pointer);
    const label =
      city ||
      (canvas === document.activeElement
        ? paused
          ? "Rotation paused · Space to resume"
          : "Drag or use arrows · Space to pause"
        : "");
    if (caption.textContent !== label) caption.textContent = label;
    orbit(true);
    spark(c, 0, -1, 0.12);
  };
  tick(performance.now());
  return () => {
    disposed = true;
    signal.abort();
    gpu?.dispose();
    cancelAnimationFrame(id);
  };
}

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
  const raster = new Uint8ClampedArray(W * H);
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
    raster[i] =
      grid +
      (mask > 0
        ? mask * (0.16 + noise * (point ? 1.38 : 0.32)) * coverage + lights + (mask > 165 ? 85 : 0)
        : noise * 6 + (noise > 0.996 ? 55 : 0));
  }
  return raster;
}

function sphere(atlas: Topology) {
  const surface = document.createElement("canvas");
  const n = (surface.width = surface.height = 560);
  const ctx = surface.getContext("2d")!;
  const tex = texture(atlas),
    frame = ctx.createImageData(n, n);
  const uv = new Int32Array(n * n).fill(-1),
    rim = new Float32Array(n * n),
    shade = new Float32Array(n * n);
  const pitch = 0.31;
  for (let i = 0; i < n * n; i++) {
    const x = (((i % n) + 0.5) * 2) / n - 1,
      y = 1 - ((Math.floor(i / n) + 0.5) * 2) / n;
    const z = Math.sqrt(1 - x * x - y * y);
    if (!Number.isFinite(z)) continue;
    const lat = Math.asin(y * Math.cos(pitch) + z * Math.sin(pitch));
    const lon = Math.atan2(x, z * Math.cos(pitch) - y * Math.sin(pitch));
    uv[i] = (Math.floor((0.5 - lat / Math.PI) * H) << 11) + Math.floor((0.5 + lon / TAU) * W);
    rim[i] = Math.pow(1 - z, 3) * 210 + Math.pow(1 - z, 1.3) * 38;
    shade[i] = 0.88 + 0.34 * y + 0.36 * (1 - z);
    frame.data[i * 4 + 3] = 255;
  }
  let previous = -1;
  return (angle: number) => {
    const offset = ((angle / TAU) * W + W) % W;
    if (Math.abs(offset - previous) < 0.07) return surface;
    previous = offset;
    const frac = offset % 1,
      whole = offset | 0,
      data = frame.data;
    for (let i = 0; i < uv.length; i++) {
      const a = uv[i];
      if (a < 0) continue;
      const row = a & ~2047,
        u = a + whole;
      const t =
        (tex[row | (u & 2047)] * (1 - frac) + tex[row | ((u + 1) & 2047)] * frac) * shade[i];
      const b = t + rim[i];
      data[i * 4] = Math.max(0, b - 165) * 1.8;
      data[i * 4 + 1] = 12 + b * 1.12;
      data[i * 4 + 2] = 25 + b * 1.66;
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

// City nodes are projected in the same coordinate system as the surface.
const nodes = [
  [-74, 40],
  [-46, -23],
  [-0.1, 51],
  [2, 48],
  [31, 30],
  [37, 55],
  [77, 28],
  [116, 40],
  [139, 36],
  [103, 1],
  [55, 25],
  [28, -26],
  [-122, 37],
  [18, 59],
  [36, -1],
  [151, -34],
  [-99, 19],
  [-5, 34],
  [12, 42],
  [100, 14],
  [3, 6],
  [67, 25],
  [-58, -34],
  [121, 31],
  [29, 41],
  [47, -19],
  [73, 19],
  [-80, 26],
];
function network(c: CanvasRenderingContext2D, angle: number, t: number) {
  const pts = nodes.map(([lon, lat]) => {
    const a = (lon * TAU) / 360 - angle,
      b = (lat * TAU) / 360;
    const x = Math.sin(a) * Math.cos(b),
      z = Math.cos(a) * Math.cos(b);
    return [
      x,
      -Math.sin(b) * Math.cos(0.31) + z * Math.sin(0.31),
      z * Math.cos(0.31) + Math.sin(b) * Math.sin(0.31),
    ];
  });
  pts.forEach(([x, y, z], i) => {
    if (z < 0) return;
    for (let j = 0; j < i; j++) {
      const [u, v, w] = pts[j];
      const d = Math.hypot(u - x, v - y);
      if (w < 0 || d > 0.86 || d < 0.16 || (i + j) % 3 === 1) continue;
      const mx = (u + x) * (0.5 + d * 0.14),
        my = (v + y) * (0.5 + d * 0.14) - d * 0.2;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(mx, my, u, v);
      c.strokeStyle = (i + j) % 5 === 0 ? "#62faffac" : "#23ceff68";
      c.lineWidth = 0.003;
      c.stroke();
      const p = (t * 0.21 + i * 0.37 + j * 0.57) % 1,
        q = 1 - p;
      if ((i + j) % 4 === 0)
        spark(
          c,
          x * q * q + 2 * p * q * mx + u * p * p,
          y * q * q + 2 * p * q * my + v * p * p,
          0.024,
        );
    }
    spark(c, x, y, 0.048 + 0.02 * Math.sin(t * 2 + i));
  });
}

export function paintEarth(canvas: HTMLCanvasElement, atlas: Topology) {
  const c = canvas.getContext("2d")!,
    draw = sphere(atlas);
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
    angle = (angle + dt * 0.037) % TAU;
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
    c.drawImage(draw(angle), -1, -1, 2, 2);
    c.shadowBlur = 7 * scale;
    c.shadowColor = "#07e8ff";
    c.strokeStyle = "#38ebffe6";
    c.beginPath();
    c.arc(0, 0, 1, 0, TAU);
    c.lineWidth = 0.008;
    c.stroke();
    c.restore();
    network(c, angle, t);
    orbit(true);
    spark(c, 0, -1, 0.12);
  };
  tick(performance.now());
  return () => cancelAnimationFrame(id);
}

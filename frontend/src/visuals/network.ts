import { Euler, Vector3 } from "three";

export type Pin = { name: string; lat: number; lon: number; status: number; ms: number };
let servicePins: (Pin & { point: Vector3 })[] = [];
export function publishPins(pins: Pin[]) {
  servicePins = pins.map((pin) => ({
    ...pin,
    point: new Vector3().setFromSphericalCoords(1, Math.PI / 2 - pin.lat * rad, pin.lon * rad),
  }));
}
const rad = Math.PI / 180;
// Approximate city centres, in degrees. Links illustrate motion, not live traffic.
const locations: Record<string, [number, number]> = {
  London: [-0.128, 51.507],
  Madrid: [-3.704, 40.417],
  Stockholm: [18.069, 59.329],
  Istanbul: [28.978, 41.008],
  Moscow: [37.618, 55.756],
  Rome: [12.496, 41.903],
  Cairo: [31.236, 30.044],
  Lagos: [3.379, 6.524],
  Dakar: [-17.447, 14.716],
  Nairobi: [36.822, -1.292],
  Johannesburg: [28.047, -26.204],
  Dubai: [55.27, 25.205],
  Mumbai: [72.878, 19.076],
  Delhi: [77.209, 28.614],
  Bangkok: [100.502, 13.756],
  Singapore: [103.82, 1.352],
  Shanghai: [121.474, 31.23],
  Tokyo: [139.692, 35.69],
  Beijing: [116.407, 39.904],
  Sydney: [151.209, -33.869],
  Perth: [115.861, -31.951],
  Auckland: [174.764, -36.849],
  Honolulu: [-157.858, 21.307],
  Vancouver: [-123.12, 49.283],
  "San Francisco": [-122.42, 37.775],
  "Mexico City": [-99.133, 19.433],
  Chicago: [-87.63, 41.878],
  "New York": [-74.006, 40.713],
  Miami: [-80.192, 25.762],
  Bogotá: [-74.072, 4.711],
  Lima: [-77.043, -12.046],
  "São Paulo": [-46.633, -23.55],
  "Buenos Aires": [-58.382, -34.604],
  Santiago: [-70.669, -33.449],
  Reykjavík: [-21.94, 64.146],
  Helsinki: [24.939, 60.17],
  Almaty: [76.928, 43.238],
  Osaka: [135.502, 34.694],
  Anchorage: [-149.9, 61.219],
  Manila: [120.984, 14.6],
  Suva: [178.45, -18.14],
};
const paths = [
  "Reykjavík|London|Madrid|Dakar|Lagos|Nairobi|Johannesburg|Lagos",
  "London|Stockholm|Moscow|Istanbul|Rome|Madrid",
  "Rome|Cairo|Lagos",
  "Istanbul|Cairo|Dubai|Nairobi|Cairo",
  "Istanbul|Dubai|Mumbai|Nairobi",
  "Moscow|Almaty|Delhi|Dubai",
  "Mumbai|Delhi|Bangkok|Singapore|Mumbai",
  "Almaty|Beijing|Tokyo|Osaka|Shanghai|Beijing",
  "Shanghai|Bangkok|Manila|Shanghai",
  "Manila|Tokyo|Honolulu|Suva|Auckland|Sydney|Perth|Singapore|Manila|Sydney",
  "Tokyo|Anchorage|Vancouver|San Francisco|Honolulu",
  "San Francisco|Mexico City|Miami|New York|Chicago|Vancouver",
  "Chicago|San Francisco",
  "Chicago|Miami|Bogotá|Mexico City",
  "New York|Reykjavík",
  "New York|London",
  "Bogotá|Lima|Santiago|Buenos Aires|São Paulo|Bogotá",
  "Lima|São Paulo|Dakar",
  "São Paulo|Johannesburg",
  "Stockholm|Helsinki|Moscow",
];

const cities = Object.entries(locations).map(([name, [lon, lat]]) => ({
  name,
  lon,
  lat,
  point: new Vector3().setFromSphericalCoords(1, Math.PI / 2 - lat * rad, lon * rad),
}));
const routes = paths.flatMap((path) => {
  const names = path.split("|");
  return names.slice(1).map((name, i) => {
    const a = cities.find((city) => city.name === names[i])!.point;
    const b = cities.find((city) => city.name === name)!.point;
    const distance = a.angleTo(b);
    // Lift each great-circle path off the surface, then rotate it with the globe.
    return Array.from({ length: 41 }, (_, k) => {
      const u = k / 40;
      return a
        .clone()
        .multiplyScalar(Math.sin((1 - u) * distance))
        .addScaledVector(b, Math.sin(u * distance))
        .normalize()
        .multiplyScalar(1 + Math.sin(u * Math.PI) * distance * 0.14);
    });
  });
});

export function drawNetwork(
  c: CanvasRenderingContext2D,
  angle: number,
  pitch: number,
  t: number,
  r: number,
  pointer: number[] | null,
) {
  const rotation = new Euler(pitch, -angle, 0);
  const point = new Vector3();
  c.save();
  c.lineWidth = 1.1 / r;
  c.lineCap = "round";
  routes.forEach((route, i) => {
    const phase = (t * 0.38 + i * 0.39) % 1;
    const pulse = Math.round(phase * (route.length - 1));
    let visible = false;
    c.beginPath();
    for (const p of route) {
      point.copy(p).applyEuler(rotation);
      const { x, y, z } = point;
      if (z < 0 && x * x + y * y < 1) {
        visible = false;
        continue;
      }
      if (visible) c.lineTo(x, -y);
      else c.moveTo(x, -y);
      visible = true;
    }
    c.strokeStyle = `rgba(255,32,55,${0.49 + 0.32 * Math.sin(t * 2.7 + i * 2.1)})`;
    c.stroke();
    point.copy(route[pulse]).applyEuler(rotation);
    if (point.z > 0) {
      c.fillStyle = "#ff8390";
      c.beginPath();
      c.arc(point.x, -point.y, 1.2 / r, 0, Math.PI * 2);
      c.fill();
    }
  });
  let nearest = 0.072;
  let label = "";
  cities.forEach(({ name, point: p, lon, lat }, i) => {
    point.copy(p).applyEuler(rotation);
    if (point.z < 0.02) return;
    const x = point.x,
      y = -point.y;
    const dist = pointer ? Math.hypot(pointer[0] - x, pointer[1] - y) : Infinity;
    if (dist < nearest) {
      nearest = dist;
      label = `${name}  ·  ${Math.abs(lat).toFixed(2)}°${lat > 0 ? "N" : "S"}  ${Math.abs(lon).toFixed(2)}°${lon > 0 ? "E" : "W"}`;
    }
    const phase = (t * 0.57 + i * 0.32) % 1;
    const size = (Math.max(2.4, r * 0.016) * (1 + 0.18 * Math.sin(t * 3.6 + i * 2))) / r;
    const glow = c.createRadialGradient(x, y, 0, x, y, size * 3.6);
    glow.addColorStop(0, "#fff");
    glow.addColorStop(0.12, "#ffb4a9");
    glow.addColorStop(0.24, "#ff001b");
    glow.addColorStop(0.42, "#ff0428af");
    glow.addColorStop(1, "#ff002000");
    c.fillStyle = glow;
    c.fillRect(x - size * 4, y - size * 4, size * 8, size * 8);
    c.strokeStyle = `rgba(255,40,58,${(1 - phase) ** 1.5})`;
    c.beginPath();
    c.arc(x, y, size * (1.3 + phase * 3.3), 0, Math.PI * 2);
    c.stroke();
  });
  for (const pin of servicePins) {
    point.copy(pin.point).applyEuler(rotation);
    if (point.z < 0.02) continue;
    c.strokeStyle = pin.status >= 200 && pin.status < 400 ? "#1affbc" : "#ffad42";
    c.lineWidth = 2 / r;
    const side = (8 + Math.sin(4 * t) * 1.8) / r;
    c.strokeRect(point.x - side, -point.y - side, side * 2, side * 2);
    if (pointer && Math.hypot(pointer[0] - point.x, pointer[1] + point.y) < 0.06)
      label = pin.name + " · " + (pin.status || "Unreachable") + " · " + pin.ms + " ms";
  }
  c.restore();
  return label;
}

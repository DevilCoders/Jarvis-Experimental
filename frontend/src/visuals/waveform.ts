import type { AudioBus } from "../services/audio";
export function waveform(canvas: HTMLCanvasElement, bus: AudioBus) {
  const c = canvas.getContext("2d")!;
  const samples = new Float32Array(1024),
    spectrum = new Uint8Array(512);
  let amplitude = 0,
    previous = 0,
    frame = 0,
    wasFlat = false;
  const tick = (ms: number) => {
    frame = requestAnimationFrame(tick);
    const meter = bus.meter;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      scale = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.floor(w * scale) || canvas.height !== Math.floor(h * scale)) {
      canvas.width = w * scale;
      canvas.height = h * scale;
      wasFlat = false;
    }
    let target = 0;
    if (meter) {
      meter.getFloatTimeDomainData(samples);
      meter.getByteFrequencyData(spectrum);
      const rms = Math.sqrt(samples.reduce((a, x) => a + x * x, 0) / samples.length);
      if (rms > 0.003) target = Math.min(1, Math.sqrt(rms * 9));
    }
    // Keep the rise and decay times consistent on slower graphics hardware.
    const elapsed = Math.max(0, ms - previous);
    previous = ms;
    const smoothing = 1 - Math.exp(-elapsed / (target > amplitude ? 30 : 79));
    amplitude += (target - amplitude) * smoothing;
    if (amplitude < 0.002) amplitude = 0;
    if (!amplitude && wasFlat) return;
    wasFlat = !amplitude;
    canvas.dataset.active = String(!wasFlat);
    c.setTransform(scale, 0, 0, scale, 0, (h * scale) / 2);
    c.clearRect(0, -h / 2, w, h);
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "#00deff00");
    g.addColorStop(0.09, "#01ffff");
    g.addColorStop(0.5, "#baffff");
    g.addColorStop(0.91, "#01ffff");
    g.addColorStop(1, "#00deff00");
    c.strokeStyle = g;
    c.shadowColor = "#00edff";
    c.shadowBlur = 8 * scale;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(w, 0);
    c.lineWidth = 1.35;
    c.stroke();
    c.fillStyle = "#b9ffff";
    for (const x of [0.09, 0.91]) {
      c.beginPath();
      c.arc(x * w, 0, 3, 0, Math.PI * 2);
      c.fill();
      c.fill();
    }
    if (!amplitude) return;
    for (let layer = -9; layer <= 9; layer++) {
      if (!layer) continue;
      c.globalAlpha = 1 - Math.abs(layer) * 0.068;
      c.beginPath();
      for (let i = 0; i <= 400; i++) {
        const x = i / 400,
          u = Math.abs(2 * x - 1);
        const env = Math.max(0, 1 - u ** 1.45);
        const shape = 0.09 + 0.9 * Math.cos(u * 14 + Math.sin(ms * 0.004) * 0.54) ** 4;
        const energy = spectrum[Math.floor(4 + u * 150)] / 255;
        const y =
          amplitude *
          h *
          0.052 *
          layer *
          env *
          (shape * (0.55 + 0.45 * energy) + 0.09 * Math.sin(u * 48 - ms * 0.009));
        c.lineTo(x * w, y);
      }
      c.stroke();
    }
    c.globalAlpha = 1;
  };
  tick(0);
  return () => cancelAnimationFrame(frame);
}

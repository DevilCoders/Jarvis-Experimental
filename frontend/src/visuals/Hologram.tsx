import { useEffect, useRef } from "react";
import { Constellation, type Scene } from "./Constellation";
import type { Rule } from "../services/api";
import { loadLand, paintEarth } from "./earth";
import type { AudioBus } from "../services/audio";
import { waveform } from "./waveform";

export function Reactor() {
  return (
    <svg className="reactor" viewBox="-54 -54 108 108" fill="none" stroke="currentColor">
      <circle r="49" strokeDasharray="49 9 23 10 54 11" strokeWidth="2" />
      <circle r="44" strokeWidth="3" opacity=".6" />
      <circle r="40" strokeDasharray="1 3" strokeWidth="3" />
      <circle r="31" strokeWidth="12" strokeDasharray="11.23 5" className="spin" />
      <circle r="20" strokeWidth="2" />
      <circle r="16" strokeWidth="4" opacity=".6" />
      <circle r="12" fill="#91fcff" />
      <circle r="9" fill="#e1ffff" />
    </svg>
  );
}

export function Circuit() {
  return (
    <svg className="circuit" viewBox="0 0 1000 600" preserveAspectRatio="none" fill="none">
      <defs>
        <pattern id="grid" width="36" height="36" patternUnits="userSpaceOnUse">
          <path d="M36 0H0V36" stroke="#085978" opacity=".22" />
          <path d="M0 4V0H4" stroke="#52c2db" opacity=".3" />
        </pattern>
        <g id="traces" stroke="currentColor">
          <path
            opacity=".5"
            d="M0 4H145L183 42H242L273 11H334M0 8H143L181 46H244L275 15H330M0 552H64L102 514H225L252 487V450L301 401M0 558H67L105 520H226L258 488V458L309 407"
          />
          <path strokeWidth="3" d="M0 4H53M153 15L176 38H205M63 553L102 514H139" />
          {Array.from({ length: 14 }, (_, i) => (
            <path
              key={i}
              opacity={0.13 + (i % 4) * 0.06}
              d={`M0 ${100 + i * 9}H${52 - i * 2}l${77 + i * 3} ${77 + i * 3}h${45 + i * 4}l87 -87 M0 ${390 + i * 5}h${53 + i * 4}l48 -48h${38 + i * 4}l67 67`}
            />
          ))}
          <path
            d="M9 96V57L35 31H81M8 475V509L32 533M7 220V311M91 46H140L177 83H215L237 61"
            opacity=".65"
          />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <path key={i} d={`M${18 + i * 9} 576l12 -16`} strokeWidth="5" opacity=".6" />
          ))}
          <path strokeDasharray="1 5" strokeWidth="6" d="M12 312V456M25 67H120" />
          <g fill="#4beaff">
            {[
              [145, 4],
              [207, 42],
              [139, 514],
              [217, 83],
              [9, 96],
              [7, 265],
              [227, 520],
            ].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="2" />
            ))}
          </g>
        </g>
      </defs>
      <rect width="1000" height="600" fill="url(#grid)" />
      <use href="#traces" />
      <use href="#traces" transform="translate(1000 0) scale(-1 1)" />
    </svg>
  );
}

function Platform() {
  return (
    <div className="platform">
      <svg viewBox="-300 -52 600 104" preserveAspectRatio="none" fill="none" stroke="currentColor">
        <defs>
          <linearGradient id="metal">
            <stop stopColor="#0af" />
            <stop offset=".08" stopColor="#011627" />
            <stop offset=".4" stopColor="#001021" />
            <stop offset=".5" stopColor="#13749b" />
            <stop offset=".62" stopColor="#001021" />
            <stop offset=".93" stopColor="#011627" />
            <stop offset="1" stopColor="#0af" />
          </linearGradient>
        </defs>
        <ellipse cy="10" rx="283" ry="38" fill="url(#metal)" stroke="#044566" />
        <ellipse cy="4" rx="282" ry="38" fill="#000c1b" />
        <ellipse rx="273" ry="37" strokeWidth="4" strokeDasharray="66 10 91 5 5 52" />
        <ellipse rx="255" ry="36" fill="#031e2f" stroke="#0094cb" />
        <ellipse cy="-4" rx="235" ry="34" fill="#020914" strokeWidth="3" />
        <ellipse cy="-4" rx="204" ry="28" stroke="#1b91d3" strokeWidth="5" strokeDasharray="3 5" />
        <ellipse cy="-6" rx="180" ry="24" strokeWidth="2" />
        <ellipse cy="-7" rx="156" ry="20" strokeWidth="4" strokeDasharray="40 12 50 45" />
        <ellipse cy="-7" rx="128" ry="17" stroke="#0982d1" strokeWidth="4" />
        <ellipse cy="-8" rx="100" ry="13" strokeWidth="2" />
        <ellipse cy="-8" rx="75" ry="10" fill="#00baff99" stroke="#bbffff" strokeWidth="3" />
      </svg>
      <div className="beam" />
      <div className="flare" />
    </div>
  );
}
export function Hologram({
  bus,
  busy,
  scene,
  rules,
}: {
  bus: AudioBus;
  busy: boolean;
  scene: Scene;
  rules: Rule[];
}) {
  const caption = useRef<HTMLOutputElement>(null),
    globe = useRef<HTMLCanvasElement>(null),
    wave = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (scene !== "Earth") return;
    let dispose: (() => void) | undefined;
    let disposed = false;
    loadLand()
      .then((atlas) => {
        if (!disposed && globe.current)
          dispose = paintEarth(globe.current, atlas, caption.current!);
      })
      .catch((error) => bus.onError(String(error)));
    return () => {
      disposed = true;
      dispose?.();
    };
  }, [bus, scene]);
  useEffect(() => waveform(wave.current!, bus), [bus]);
  return (
    <>
      <Circuit />
      <div className="floor" />
      {scene !== "Earth" ? (
        <Constellation rules={rules} scene={scene} />
      ) : (
        <>
          <canvas
            className="earth"
            ref={globe}
            tabIndex={0}
            aria-label="Interactive Earth. Drag or use arrow keys to rotate, Space to pause, Home to reset."
            data-busy={busy}
          />
          <output ref={caption} className="globeLabel" aria-live="off" />
        </>
      )}
      <Platform />
      <canvas className="wave" ref={wave} />
    </>
  );
}

// The spin wheel drawing (owner request 2026-12-06), shared by the Admin's preview and the guest's page: equal slices
// with their labels and colours (the chances are never shown to guests), a pointer at the top, and a smooth spin that
// stops on the slice the server picked. The browser never picks the result; it only turns the wheel to it.
'use client';

import { useState } from 'react';

export interface WheelSlice {
  label: string;
  color: string;
}

// The rotation (degrees) that brings slice `index` of `count` under the pointer, at least `turns` full turns past `from`.
export function rotationFor(index: number, count: number, from: number, turns = 6): number {
  const slice = 360 / count;
  // A little randomness inside the slice so the pointer does not always stop dead centre.
  const jitter = (Math.random() - 0.5) * slice * 0.6;
  const target = 360 - (index * slice + slice / 2) + jitter;
  const base = from - (((from % 360) + 360) % 360);
  return base + turns * 360 + target;
}

// Black or white text, whichever reads better on the slice colour.
function textColor(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 170 ? '#0f172a' : '#ffffff';
}

// A point on the circle (angle in degrees, 0 at the top, clockwise).
function point(angle: number, radius: number): [number, number] {
  const rad = ((angle - 90) * Math.PI) / 180;
  return [100 + radius * Math.cos(rad), 100 + radius * Math.sin(rad)];
}

// The wheel. `rotation` is the angle to turn to; `durationMs` 0 shows it without animation.
export function SpinWheelGraphic({ slices, rotation, durationMs = 0, size = 320, onSpinEnd, label = 'Prize wheel' }: { slices: WheelSlice[]; rotation: number; durationMs?: number; size?: number; onSpinEnd?: () => void; label?: string }) {
  const count = Math.max(slices.length, 1);
  const slice = 360 / count;
  return (
    <div className="relative mx-auto" style={{ width: size, maxWidth: '100%', aspectRatio: '1 / 1' }} role="img" aria-label={`${label}: ${slices.map((s) => s.label).join(', ')}`}>
      {/* Clipped to the circle: a turned square would otherwise stick out past the screen edge on a phone. */}
      <div className="h-full w-full overflow-hidden rounded-full shadow-lg">
      <svg
        viewBox="0 0 200 200"
        className="h-full w-full"
        style={{ transform: `rotate(${rotation}deg)`, transition: durationMs > 0 ? `transform ${durationMs}ms cubic-bezier(0.12, 0.8, 0.18, 1)` : 'none' }}
        onTransitionEnd={() => onSpinEnd?.()}
        data-testid="spin-wheel-svg"
      >
        <circle cx="100" cy="100" r="99" fill="#0f172a" />
        {slices.length === 0 ? (
          <circle cx="100" cy="100" r="94" fill="#e2e8f0" />
        ) : (
          slices.map((s, i) => {
            const start = i * slice;
            const end = start + slice;
            const [x1, y1] = point(start, 94);
            const [x2, y2] = point(end, 94);
            const path = count === 1 ? 'M100,6 A94,94 0 1,1 99.99,6 Z' : `M100,100 L${x1},${y1} A94,94 0 ${slice > 180 ? 1 : 0},1 ${x2},${y2} Z`;
            const mid = start + slice / 2;
            // Labels on the left half are turned the other way, so none reads upside down.
            const [tx, ty] = point(mid, 58);
            const text = s.label.length > 14 ? `${s.label.slice(0, 13)}…` : s.label;
            return (
              <g key={i}>
                <path d={path} fill={s.color} stroke="#ffffff" strokeWidth="0.8" />
                <text x={tx} y={ty} fill={textColor(s.color)} fontSize={count > 8 ? 6.5 : 8} fontWeight="700" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${mid > 180 ? mid + 90 : mid - 90} ${tx} ${ty})`}>
                  {text}
                </text>
              </g>
            );
          })
        )}
        <circle cx="100" cy="100" r="13" fill="#ffffff" stroke="#0f172a" strokeWidth="2" />
      </svg>
      </div>
      {/* The pointer, fixed at the top. */}
      <svg viewBox="0 0 24 24" className="absolute left-1/2 top-0 h-9 w-9 -translate-x-1/2 -translate-y-1/3 drop-shadow" aria-hidden>
        <path d="M12 22 L4 4 H20 Z" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

// A wheel with its own rotation state, for previews: `spinTo(index)` turns it to a slice.
export function useWheelRotation() {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  return {
    rotation,
    spinning,
    spinTo(index: number, count: number) {
      setSpinning(true);
      setRotation((from) => rotationFor(index, count, from));
    },
    done() {
      setSpinning(false);
    },
  };
}

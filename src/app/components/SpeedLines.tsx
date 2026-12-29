import type { CSSProperties } from 'react';

interface SpeedLinesProps {
  /** 0 = hidden, 1 = full nitrous streaks. */
  intensity: number;
}

const LINE_COUNT = 18;

/** DOM-only radial speed streaks (VISUAL_DESIGN.md §7). No GPU cost. */
export default function SpeedLines({ intensity }: SpeedLinesProps) {
  if (intensity <= 0.02) return null;
  const lines = [];
  for (let i = 0; i < LINE_COUNT; i++) {
    const angle = (360 / LINE_COUNT) * i + (i % 2 === 0 ? 0 : 7);
    const style = {
      '--hp-angle': `${angle}deg`,
      '--hp-line-alpha': (0.25 + 0.55 * intensity).toFixed(2),
      '--hp-line-scale': (0.75 + 0.45 * intensity).toFixed(2),
      opacity: Math.min(1, 0.35 + 0.65 * intensity),
    } as CSSProperties;
    lines.push(
      <span
        key={i}
        className="hp-speed-line"
        style={style}
      />,
    );
  }
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden="true">
      {lines}
    </div>
  );
}

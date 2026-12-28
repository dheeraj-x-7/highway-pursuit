import type { PerfSnapshot } from '../../shared/types';

interface PerfOverlayProps {
  perf: PerfSnapshot;
}

/** Debug overlay shown only when the page is opened with ?debug=perf. */
export default function PerfOverlay({ perf }: PerfOverlayProps) {
  const rows: Array<[string, string]> = [
    ['fps', `${perf.fps.toFixed(1)} (${perf.frameTimeMs.toFixed(2)} ms)`],
    ['sim step', `${perf.simTimeMs.toFixed(2)} ms`],
    ['scale / dpr', `${perf.renderScale.toFixed(2)} / ${perf.pixelRatio.toFixed(2)}`],
    ['draws / tris', `${perf.drawCalls} / ${perf.triangles.toLocaleString('en-US')}`],
    ['geometries', String(perf.geometries)],
    ['traffic / police', `${perf.activeTraffic} / ${perf.activePolice}`],
    ['particles', String(perf.activeParticles)],
    ['profile', `${perf.profile} (auto step ${perf.qualityStep})`],
    ['heap', perf.heapMb === null ? 'n/a' : `${perf.heapMb.toFixed(1)} MB`],
  ];

  return (
    <div className="pointer-events-none absolute bottom-2 left-2 z-50 rounded border border-ui-border bg-ui-bg/90 px-3 py-2 font-mono text-[11px] leading-4 text-ui-text shadow-lg">
      <div className="mb-1 text-[10px] tracking-[0.18em] text-accent uppercase">Perf</div>
      {rows.map(([label, value]) => (
        <div key={label} className="flex gap-3 whitespace-nowrap">
          <span className="w-28 text-ui-muted">{label}</span>
          <span className="hp-tabular">{value}</span>
        </div>
      ))}
    </div>
  );
}

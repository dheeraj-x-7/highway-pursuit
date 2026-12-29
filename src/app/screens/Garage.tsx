import type { SaveDataV1 } from '../../shared/saveTypes';
import type { GameBridge } from '../../shared/types';
import { ArrowLeftIcon } from '../components/icons';
import { Button, Panel, SectionLabel, StatBar } from '../components/ui';
import { formatScore } from '../format';

interface GarageProps {
  bridge: GameBridge;
  save: SaveDataV1;
  onBack: () => void;
}

const CAR_STATS = [
  { label: 'Top Speed', value: 8 },
  { label: 'Acceleration', value: 8 },
  { label: 'Handling', value: 8 },
  { label: 'Durability', value: 7 },
  { label: 'Nitro', value: 7 },
];

export default function Garage({ bridge, save, onBack }: GarageProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between gap-3 p-3 sm:flex-row sm:items-center sm:p-8">
      <Panel className="hp-panel-in hp-garage-panel pointer-events-auto max-h-full w-full max-w-xs overflow-y-auto p-4 sm:p-5">
        <SectionLabel>Garage</SectionLabel>
        <h2 className="mt-1 font-display text-2xl leading-none font-bold tracking-[0.06em] uppercase sm:text-3xl">
          Pursuit GT
        </h2>
        <p className="mt-1 text-[11px] font-semibold tracking-[0.22em] text-accent uppercase">
          Sports Coupe
        </p>
        <p className="mt-3 text-sm leading-6 text-ui-muted">
          A balanced pursuit coupe. Quick off the line, steady at the limit, and tough enough to
          trade paint with the interceptor.
        </p>
        <div className="mt-4 flex items-center justify-between border-t border-ui-border pt-3">
          <span className="text-[10px] font-semibold tracking-[0.2em] text-ui-muted uppercase">
            Pursuit Points
          </span>
          <span className="hp-tabular font-display text-lg font-bold text-accent">
            {formatScore(save.wallet.pursuitPoints)}
          </span>
        </div>
      </Panel>

      <Panel className="hp-panel-in hp-garage-panel pointer-events-auto max-h-full w-full max-w-xs overflow-y-auto p-4 sm:p-5">
        <SectionLabel>Performance</SectionLabel>
        <div className="hp-stat-list mt-3 flex flex-col gap-3">
          {CAR_STATS.map((stat) => (
            <StatBar key={stat.label} label={stat.label} value={stat.value} max={10} />
          ))}
        </div>
        <p className="mt-4 text-xs leading-5 text-ui-muted">More cars coming in a future update.</p>
        <Button
          className="mt-4"
          fullWidth
          onClick={() => {
            bridge.uiClick();
            onBack();
          }}
        >
          <ArrowLeftIcon />
          Back
        </Button>
      </Panel>
    </div>
  );
}

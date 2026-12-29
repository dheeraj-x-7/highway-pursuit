import type { SaveDataV1 } from '../../shared/saveTypes';
import type { GameBridge, RunSummary } from '../../shared/types';
import { Button, Panel } from '../components/ui';
import { formatCombo, formatDistance, formatScore } from '../format';

interface GameOverScreenProps {
  bridge: GameBridge;
  summary: RunSummary;
  save: SaveDataV1;
}

export default function GameOverScreen({ bridge, summary, save }: GameOverScreenProps) {
  return (
    <div className="absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-ui-bg/70 p-3 backdrop-blur-[2px]">
      <Panel className="hp-panel-in hp-gameover-panel my-auto w-full max-w-md p-5 sm:p-6">
        <p className="text-[11px] font-semibold tracking-[0.3em] text-danger uppercase">
          Vehicle disabled
        </p>
        <h2 className="mt-1 font-display text-4xl leading-none font-bold tracking-[0.08em] text-accent uppercase sm:text-5xl">
          Busted
        </h2>

        <dl className="hp-gameover-stats mt-5 grid grid-cols-2 gap-x-6 gap-y-2 border-y border-ui-border py-4 text-sm">
          <dt className="text-ui-muted">Distance</dt>
          <dd className="hp-tabular text-right font-medium">{formatDistance(summary.distanceM)}</dd>
          <dt className="text-ui-muted">Score</dt>
          <dd className="hp-tabular text-right font-medium">{formatScore(summary.score)}</dd>
          <dt className="text-ui-muted">Best Score</dt>
          <dd className="hp-tabular flex items-center justify-end gap-2 text-right font-medium">
            {formatScore(summary.bestScore)}
            {summary.newBest && (
              <span className="bg-accent px-1.5 py-0.5 font-display text-[10px] font-bold tracking-[0.1em] text-ui-bg uppercase">
                New Best!
              </span>
            )}
          </dd>
          <dt className="text-ui-muted">Max Combo</dt>
          <dd className="hp-tabular text-right font-medium">{formatCombo(summary.maxCombo)}</dd>
          <dt className="text-ui-muted">Near Misses</dt>
          <dd className="hp-tabular text-right font-medium">{summary.nearMisses}</dd>
          <dt className="text-ui-muted">Takedowns</dt>
          <dd className="hp-tabular text-right font-medium">{summary.takedowns}</dd>
        </dl>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-xs font-bold tracking-[0.14em] text-accent uppercase sm:text-sm">
            Pursuit Points Earned +{summary.pursuitPointsEarned}
          </p>
          <p className="hp-tabular text-[10px] tracking-[0.14em] text-ui-muted uppercase">
            Total PP {formatScore(save.wallet.pursuitPoints)}
          </p>
        </div>

        <div className="hp-gameover-actions mt-5 flex gap-2.5">
          <Button
            variant="primary"
            size="lg"
            className="flex-1"
            onClick={() => {
              bridge.uiClick();
              bridge.restartRun();
            }}
          >
            Retry
          </Button>
          <Button
            size="lg"
            className="flex-1"
            onClick={() => {
              bridge.uiClick();
              bridge.returnToMenu();
            }}
          >
            Main Menu
          </Button>
        </div>
      </Panel>
    </div>
  );
}

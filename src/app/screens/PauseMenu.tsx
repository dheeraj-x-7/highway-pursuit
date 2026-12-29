import { useState } from 'react';
import type { SaveDataV1 } from '../../shared/saveTypes';
import type { GameBridge, HudSnapshot } from '../../shared/types';
import { Button, Panel, SectionLabel } from '../components/ui';
import { formatDistance, formatScore } from '../format';
import SettingsScreen from './SettingsScreen';

interface PauseMenuProps {
  bridge: GameBridge;
  hud: HudSnapshot | null;
  save: SaveDataV1;
  notice: string | null;
}

export default function PauseMenu({ bridge, hud, save, notice }: PauseMenuProps) {
  const [showSettings, setShowSettings] = useState(false);

  if (showSettings) {
    return (
      <div className="absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-ui-bg/80 p-3 backdrop-blur-sm">
        <SettingsScreen
          bridge={bridge}
          save={save}
          notice={notice}
          embedded
          onBack={() => setShowSettings(false)}
        />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-ui-bg/70 p-3 backdrop-blur-[2px]">
      <Panel className="hp-panel-in hp-pause-panel my-auto w-full max-w-sm p-5 sm:p-6">
        <SectionLabel>Run on hold</SectionLabel>
        <h2 className="mt-1 font-display text-3xl leading-none font-bold tracking-[0.1em] uppercase">
          Paused
        </h2>

        {hud && (
          <div className="hp-pause-stats mt-5 grid grid-cols-3 gap-2 border-y border-ui-border py-3 text-center">
            <div>
              <p className="text-[9px] font-semibold tracking-[0.18em] text-ui-muted uppercase">
                Distance
              </p>
              <p className="hp-tabular mt-1 font-display text-base font-bold">
                {formatDistance(hud.distanceM)}
              </p>
            </div>
            <div>
              <p className="text-[9px] font-semibold tracking-[0.18em] text-ui-muted uppercase">
                Score
              </p>
              <p className="hp-tabular mt-1 font-display text-base font-bold text-accent">
                {formatScore(hud.score)}
              </p>
            </div>
            <div>
              <p className="text-[9px] font-semibold tracking-[0.18em] text-ui-muted uppercase">
                Damage
              </p>
              <p className="hp-tabular mt-1 font-display text-base font-bold">
                {Math.max(0, Math.round(hud.damage))}%
              </p>
            </div>
          </div>
        )}

        <div className="hp-pause-actions mt-5 flex flex-col gap-2.5">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => {
              bridge.uiClick();
              bridge.resume();
            }}
          >
            Resume
          </Button>
          <Button
            fullWidth
            onClick={() => {
              bridge.uiClick();
              bridge.restartRun();
            }}
          >
            Restart
          </Button>
          <Button
            fullWidth
            onClick={() => {
              bridge.uiClick();
              setShowSettings(true);
            }}
          >
            Settings
          </Button>
          <Button
            variant="danger"
            fullWidth
            onClick={() => {
              bridge.uiClick();
              bridge.returnToMenu();
            }}
          >
            Quit to Main Menu
          </Button>
        </div>

        <p className="hp-pause-hint mt-4 text-center text-[10px] tracking-[0.14em] text-ui-muted/70 uppercase">
          Esc or P to resume
        </p>
      </Panel>
    </div>
  );
}

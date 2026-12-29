import type { SaveDataV1 } from '../../shared/saveTypes';
import type { GameBridge } from '../../shared/types';
import { GAME_VERSION } from '../../shared/version';
import { PlayIcon } from '../components/icons';
import { Button, Logo, Panel } from '../components/ui';
import { formatDistance, formatScore } from '../format';

export type MenuScreen = 'main' | 'garage' | 'settings' | 'howto';

interface MainMenuProps {
  bridge: GameBridge;
  save: SaveDataV1;
  notice: string | null;
  onNavigate: (screen: MenuScreen) => void;
}

export default function MainMenu({ bridge, save, notice, onNavigate }: MainMenuProps) {
  const go = (screen: MenuScreen) => {
    bridge.uiClick();
    onNavigate(screen);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center p-3 sm:p-8">
      <Panel className="hp-panel-in hp-menu-panel pointer-events-auto max-h-full w-full max-w-[22rem] overflow-y-auto p-5 sm:ml-2 sm:p-6 lg:ml-8">
        <Logo compact />

        <nav className="hp-menu-nav mt-6 flex flex-col gap-2.5" aria-label="Main menu">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => {
              bridge.uiClick();
              bridge.startRun();
            }}
            className="justify-between"
          >
            <span>Play</span>
            <PlayIcon className="h-4 w-4" />
          </Button>
          <Button fullWidth onClick={() => go('garage')}>
            Garage
          </Button>
          <Button fullWidth onClick={() => go('settings')}>
            Settings
          </Button>
          <Button fullWidth onClick={() => go('howto')}>
            How to Play
          </Button>
        </nav>

        {notice && (
          <p className="mt-4 border border-accent/40 bg-accent/10 px-3 py-2 text-xs leading-5 text-accent">
            {notice}
          </p>
        )}

        <div className="hp-stats mt-5 grid grid-cols-3 gap-2 border-t border-ui-border pt-4 text-center">
          <div>
            <p className="text-[9px] font-semibold tracking-[0.16em] text-ui-muted uppercase">
              Best Distance
            </p>
            <p className="hp-tabular mt-1 font-display text-base font-bold text-ui-text">
              {formatDistance(save.stats.bestDistanceM)}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-semibold tracking-[0.16em] text-ui-muted uppercase">
              Best Score
            </p>
            <p className="hp-tabular mt-1 font-display text-base font-bold text-ui-text">
              {formatScore(save.stats.bestScore)}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-semibold tracking-[0.16em] text-ui-muted uppercase">PP</p>
            <p className="hp-tabular mt-1 font-display text-base font-bold text-accent">
              {formatScore(save.wallet.pursuitPoints)}
            </p>
          </div>
        </div>

        <p className="hp-version mt-4 text-center text-[10px] tracking-[0.2em] text-ui-muted/70 uppercase">
          v{GAME_VERSION}
        </p>
      </Panel>
    </div>
  );
}

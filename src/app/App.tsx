import { useEffect, useState } from 'react';
import type { GameBridge } from '../shared/types';
import GameCanvas from './components/GameCanvas';
import PerfOverlay from './components/PerfOverlay';
import SpeedLines from './components/SpeedLines';
import TouchControls from './components/TouchControls';
import GameOverScreen from './screens/GameOverScreen';
import Garage from './screens/Garage';
import HowToPlay from './screens/HowToPlay';
import Hud from './screens/Hud';
import LoadingScreen from './screens/LoadingScreen';
import MainMenu, { type MenuScreen } from './screens/MainMenu';
import PauseMenu from './screens/PauseMenu';
import RotateOverlay from './screens/RotateOverlay';
import SettingsScreen from './screens/SettingsScreen';
import { useGameSnapshot } from './store/useGame';

function GameUI({ bridge }: { bridge: GameBridge }) {
  const snapshot = useGameSnapshot(bridge);
  const [menuScreen, setMenuScreen] = useState<MenuScreen>('main');
  const [isTouch] = useState(
    () => window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0,
  );
  const [portrait, setPortrait] = useState(() => window.matchMedia('(orientation: portrait)').matches);

  useEffect(() => {
    const query = window.matchMedia('(orientation: portrait)');
    const onChange = () => setPortrait(query.matches);
    query.addEventListener('change', onChange);
    window.addEventListener('resize', onChange);
    window.addEventListener('orientationchange', onChange);
    return () => {
      query.removeEventListener('change', onChange);
      window.removeEventListener('resize', onChange);
      window.removeEventListener('orientationchange', onChange);
    };
  }, []);

  useEffect(() => {
    // Unlock audio on the first user gesture (browser autoplay rules).
    const unlock = () => bridge.unlockAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchend', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchend', unlock);
    };
  }, [bridge]);

  useEffect(() => {
    if (isTouch && portrait && snapshot.phase === 'playing') {
      bridge.setOrientationPaused(true);
    }
  }, [isTouch, portrait, snapshot.phase, bridge]);

  const phase = snapshot.phase;
  const loading = phase === 'boot' || phase === 'loading';
  const hud = snapshot.hud;
  const inRun = phase === 'countdown' || phase === 'playing';
  const speedIntensity =
    phase === 'playing' && hud
      ? hud.nitroActive
        ? 1
        : Math.min(1, Math.max(0, (hud.speedKmh - 215) / 30))
      : 0;
  const showRotate =
    isTouch &&
    portrait &&
    (phase === 'countdown' || phase === 'playing' || phase === 'paused' || phase === 'gameover');

  return (
    <>
      {speedIntensity > 0.02 && <SpeedLines intensity={speedIntensity} />}
      {loading && <LoadingScreen progress={snapshot.loading.progress} label={snapshot.loading.label} />}

      {phase === 'menu' && menuScreen === 'main' && (
        <MainMenu
          bridge={bridge}
          save={snapshot.save}
          notice={snapshot.notice}
          onNavigate={setMenuScreen}
        />
      )}
      {phase === 'menu' && menuScreen === 'garage' && (
        <Garage bridge={bridge} save={snapshot.save} onBack={() => setMenuScreen('main')} />
      )}
      {phase === 'menu' && menuScreen === 'settings' && (
        <SettingsScreen
          bridge={bridge}
          save={snapshot.save}
          notice={snapshot.notice}
          onBack={() => setMenuScreen('main')}
        />
      )}
      {phase === 'menu' && menuScreen === 'howto' && (
        <HowToPlay bridge={bridge} onBack={() => setMenuScreen('main')} />
      )}

      {inRun && hud && <Hud hud={hud} bridge={bridge} touch={isTouch} />}
      {isTouch && inRun && <TouchControls bridge={bridge} />}

      {phase === 'paused' && (
        <PauseMenu bridge={bridge} hud={hud} save={snapshot.save} notice={snapshot.notice} />
      )}

      {phase === 'gameover' && snapshot.runSummary && (
        <GameOverScreen bridge={bridge} summary={snapshot.runSummary} save={snapshot.save} />
      )}

      {showRotate && <RotateOverlay />}

      {snapshot.contextLost && (
        <div className="absolute inset-0 z-50 grid place-items-center bg-ui-bg/90 p-6">
          <div className="hp-cut max-w-md border border-ui-border bg-ui-panel p-6 text-center">
            <h2 className="font-display text-2xl font-bold tracking-wide text-accent uppercase">
              Graphics context lost
            </h2>
            <p className="mt-2 text-sm text-ui-muted">
              The browser stopped the 3D renderer. Reload the page to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="hp-cut mt-5 bg-accent px-6 py-2.5 font-display text-sm font-bold tracking-[0.12em] text-ui-bg uppercase"
            >
              Reload
            </button>
          </div>
        </div>
      )}

      {snapshot.perf && <PerfOverlay perf={snapshot.perf} />}
    </>
  );
}

function FatalScreen({ message }: { message: string }) {
  return (
    <div className="absolute inset-0 z-60 grid place-items-center bg-ui-bg p-6">
      <div className="hp-cut max-w-lg border border-danger/50 bg-ui-panel p-7 text-center">
        <p className="text-[11px] font-semibold tracking-[0.3em] text-danger uppercase">
          Engine unavailable
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-wide uppercase">Highway Pursuit</h1>
        <p className="mt-4 text-sm leading-6 text-ui-muted">{message}</p>
      </div>
    </div>
  );
}

export default function App() {
  const [bridge, setBridge] = useState<GameBridge | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);

  return (
    <main className="hp-game-surface relative h-[100dvh] w-full overflow-hidden bg-ui-bg text-ui-text select-none">
      <GameCanvas onEngine={setBridge} onFatal={setFatal} />
      {fatal ? (
        <FatalScreen message={fatal} />
      ) : bridge ? (
        <GameUI bridge={bridge} />
      ) : (
        <LoadingScreen progress={0.04} label="Starting engine..." />
      )}
    </main>
  );
}

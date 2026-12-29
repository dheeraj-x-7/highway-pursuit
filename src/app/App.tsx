import { useState } from 'react';
import type { GameBridge } from '../shared/types';
import GameCanvas from './components/GameCanvas';
import PerfOverlay from './components/PerfOverlay';
import LoadingScreen from './screens/LoadingScreen';
import SpeedLines from './components/SpeedLines';
import { useGameSnapshot } from './store/useGame';

function GameUI({ bridge }: { bridge: GameBridge }) {
  const snapshot = useGameSnapshot(bridge);
  const loading = snapshot.phase === 'boot' || snapshot.phase === 'loading';
  const hud = snapshot.hud;
  const speedIntensity =
    snapshot.phase === 'playing' && hud
      ? hud.nitroActive
        ? 1
        : Math.min(1, Math.max(0, (hud.speedKmh - 215) / 30))
      : 0;

  return (
    <>
      {speedIntensity > 0.02 && <SpeedLines intensity={speedIntensity} />}
      {loading && <LoadingScreen progress={snapshot.loading.progress} label={snapshot.loading.label} />}

      {snapshot.phase === 'menu' && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center p-5 sm:justify-start sm:p-8">
          <div className="rounded border border-ui-border bg-ui-panel/80 px-5 py-4 backdrop-blur-sm">
            <p className="text-[10px] font-semibold tracking-[0.32em] text-accent uppercase">
              Endless Pursuit
            </p>
            <h1 className="mt-1 font-display text-3xl leading-none font-bold tracking-[0.04em] uppercase sm:text-4xl">
              <span className="text-ui-text">Highway</span> <span className="text-accent">Pursuit</span>
            </h1>
            <p className="mt-2 text-xs text-ui-muted">
              Press ENTER to drive. W / S accelerate and brake, A / D steer, Shift for nitro.
            </p>
          </div>
        </div>
      )}

      {snapshot.phase === 'playing' && snapshot.hud && (
        <div className="pointer-events-none absolute top-4 left-4 z-10 rounded border border-ui-border bg-ui-panel/80 px-4 py-3 font-mono text-xs text-ui-text backdrop-blur-sm">
          <div className="text-2xl font-bold tabular-nums">
            {snapshot.hud.speedKmh} <span className="text-xs text-ui-muted">km/h</span>
          </div>
          <div>Nitro {Math.round(snapshot.hud.nitro)}%{snapshot.hud.nitroActive ? ' (BOOST)' : ''}</div>
          <div>Distance {Math.round(snapshot.hud.distanceM)} m</div>
          <div>Damage {Math.round(snapshot.hud.damage)}%</div>
          <div>Score {snapshot.hud.score}</div>
          <div>
            Combo x{snapshot.hud.combo.toFixed(2)} · Stage {snapshot.hud.pursuitStage} · Police{' '}
            {snapshot.hud.activePolice}
          </div>
          {snapshot.hud.popups.map((popup) => (
            <div key={popup.id} className="mt-1 text-accent">
              {popup.text}
            </div>
          ))}
        </div>
      )}

      {snapshot.phase === 'gameover' && snapshot.runSummary && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-ui-bg/70 p-6">
          <div className="hp-cut w-full max-w-md border border-ui-border bg-ui-panel p-6 text-center">
            <p className="text-[11px] font-semibold tracking-[0.3em] text-danger uppercase">
              Vehicle disabled
            </p>
            <h2 className="mt-1 font-display text-4xl font-bold tracking-wide uppercase">Busted</h2>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-1 text-left text-sm">
              <dt className="text-ui-muted">Distance</dt>
              <dd className="text-right tabular-nums">{snapshot.runSummary.distanceM} m</dd>
              <dt className="text-ui-muted">Score</dt>
              <dd className="text-right tabular-nums">{snapshot.runSummary.score}</dd>
              <dt className="text-ui-muted">Best Score</dt>
              <dd className="text-right tabular-nums">
                {snapshot.runSummary.bestScore}
                {snapshot.runSummary.newBest && <span className="ml-1 text-accent">New Best!</span>}
              </dd>
              <dt className="text-ui-muted">Max Combo</dt>
              <dd className="text-right tabular-nums">x{snapshot.runSummary.maxCombo.toFixed(2)}</dd>
              <dt className="text-ui-muted">Near Misses</dt>
              <dd className="text-right tabular-nums">{snapshot.runSummary.nearMisses}</dd>
              <dt className="text-ui-muted">Takedowns</dt>
              <dd className="text-right tabular-nums">{snapshot.runSummary.takedowns}</dd>
              <dt className="text-ui-muted">Pursuit Points</dt>
              <dd className="text-right tabular-nums">{snapshot.runSummary.pursuitPointsEarned}</dd>
            </dl>
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => bridge.restartRun()}
                className="bg-accent px-6 py-2.5 font-display text-sm font-bold tracking-[0.12em] text-ui-bg uppercase"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => bridge.returnToMenu()}
                className="border border-ui-border px-6 py-2.5 font-display text-sm font-bold tracking-[0.12em] uppercase"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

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
              className="mt-5 bg-accent px-6 py-2.5 font-display text-sm font-bold tracking-[0.12em] text-ui-bg uppercase"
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

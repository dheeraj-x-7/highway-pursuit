import type { HudSnapshot, GameBridge } from '../../shared/types';
import { PauseIcon } from '../components/icons';
import { formatDistance, formatScore } from '../format';

interface HudProps {
  hud: HudSnapshot;
  bridge: GameBridge;
  touch: boolean;
}

const GAUGE_ARC_LENGTH = 48 * Math.PI * 1.5;
const GAUGE_PATH = 'M 26.06 93.94 A 48 48 0 1 1 93.94 93.94';
const NITRO_SEGMENTS = 10;

function nitroSegmentOn(index: number, nitro: number): boolean {
  return index < Math.ceil(Math.min(100, Math.max(0, nitro)) / 10);
}

const STAGE_LABELS: Record<string, string> = {
  none: 'Clean',
  light: 'Light damage',
  moderate: 'Moderate damage',
  severe: 'Severe damage',
  critical: 'Critical damage',
};

function damageColor(damage: number): string {
  if (damage > 70) return 'bg-health';
  if (damage > 45) return 'bg-accent';
  return 'bg-danger';
}

function popupColor(kind: string): string {
  if (kind === 'takedown') return 'text-accent';
  if (kind === 'nitro') return 'text-nitro';
  if (kind === 'damage') return 'text-danger';
  return 'text-ui-text';
}

export default function Hud({ hud, bridge, touch }: HudProps) {
  const speedRatio = Math.max(0, Math.min(1, hud.speedKmh / 300));
  const nitroFull = hud.nitro >= 99.5;
  const nitroDim = hud.nitro < 10 && !hud.nitroActive;
  const gaugeStroke = hud.nitroActive ? 'var(--hp-nitro)' : 'var(--hp-accent)';
  const damagePulse = hud.damage <= 45 ? 'hp-danger-pulse' : '';
  const stageLabel = STAGE_LABELS[hud.damageStage] ?? hud.damageStage;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between"
      style={{
        padding:
          'max(0.65rem, env(safe-area-inset-top)) max(0.65rem, env(safe-area-inset-right)) max(0.65rem, env(safe-area-inset-bottom)) max(0.65rem, env(safe-area-inset-left))',
      }}
    >
      {/* Top row */}
      <div className="flex items-start justify-between gap-2">
        <div className="hp-cut border border-ui-border bg-ui-panel/80 px-3 py-2 backdrop-blur-sm sm:px-4 sm:py-2.5">
          <p className="text-[9px] font-semibold tracking-[0.24em] text-accent uppercase">Score</p>
          <p className="hp-tabular font-display text-xl leading-tight font-bold text-ui-text sm:text-3xl">
            {formatScore(hud.score)}
          </p>
          <p className="hp-tabular text-[10px] font-medium tracking-[0.1em] text-ui-muted uppercase sm:text-xs">
            Dist {formatDistance(hud.distanceM)}
          </p>
        </div>

        <div className="flex flex-1 justify-center pt-1">
          {hud.combo > 1.005 && (
            <div className="hp-cut border border-accent/40 bg-ui-panel/80 px-3 py-1.5 backdrop-blur-sm sm:px-4">
              <p className="hp-tabular font-display text-sm leading-none font-bold tracking-[0.08em] text-accent sm:text-lg">
                COMBO x{hud.combo.toFixed(2)}
              </p>
              <div className="mt-1.5 h-1 w-20 overflow-hidden bg-ui-border sm:w-28">
                <div
                  className="h-full bg-accent transition-[width] duration-100 ease-linear"
                  style={{ width: `${Math.round(hud.comboTimeRatio * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="hp-cut border border-ui-border bg-ui-panel/80 px-3 py-2 backdrop-blur-sm sm:px-4 sm:py-2.5">
          <div className="flex items-center justify-between gap-3 sm:justify-end sm:gap-4">
            <div>
              <p
                className={`text-[9px] font-semibold tracking-[0.24em] uppercase ${
                  hud.nitroActive ? 'text-nitro' : 'text-ui-muted'
                }`}
              >
                Nitro{hud.nitroActive ? ' Boost' : ''}
              </p>
              <div className="mt-1.5 flex gap-[3px]" aria-hidden="true">
                {Array.from({ length: NITRO_SEGMENTS }, (_, i) => (
                  <span
                    key={i}
                    className={`h-2 w-2 -skew-x-[22deg] sm:w-2.5 ${
                      nitroSegmentOn(i, hud.nitro)
                        ? `bg-nitro ${nitroFull ? 'shadow-[0_0_8px_rgba(34,211,238,0.75)]' : ''} ${nitroDim ? 'opacity-55' : ''}`
                        : 'bg-ui-border'
                    }`}
                  />
                ))}
              </div>
            </div>
            <button
              type="button"
              aria-label="Pause"
              onClick={() => {
                bridge.uiClick();
                bridge.pause();
              }}
              className="pointer-events-auto grid h-9 w-9 place-items-center border border-ui-border bg-ui-surface/90 text-ui-text transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:h-10 sm:w-10"
            >
              <PauseIcon />
            </button>
          </div>
          <p className="hp-tabular mt-1.5 text-right text-[9px] font-medium tracking-[0.14em] text-ui-muted uppercase sm:text-[10px]">
            Best {formatScore(hud.bestScore)}
          </p>
        </div>
      </div>

      {/* Near-miss and takedown popups */}
      <div className="pointer-events-none absolute top-[30%] left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
        {hud.popups.map((popup) => (
          <span
            key={popup.id}
            className={`hp-popup font-display text-sm font-bold tracking-[0.1em] whitespace-nowrap uppercase drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)] sm:text-lg ${popupColor(popup.kind)}`}
          >
            {popup.text}
          </span>
        ))}
      </div>

      {/* Barrier scraping / impact warning */}
      {hud.scraping && (
        <div className="pointer-events-none absolute bottom-[22%] left-1/2 -translate-x-1/2">
          <span className="hp-cut border border-danger/70 bg-danger/20 px-3 py-1 font-display text-xs font-bold tracking-[0.16em] text-danger uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] sm:text-sm">
            Barrier contact
          </span>
        </div>
      )}

      {/* Countdown caption */}
      {hud.countdown && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span
            key={hud.countdown}
            className={`hp-countdown font-display text-[clamp(4.5rem,18vw,9rem)] leading-none font-bold drop-shadow-[0_6px_28px_rgba(0,0,0,0.7)] ${
              hud.countdown === 'GO' ? 'text-accent' : 'text-ui-text'
            }`}
          >
            {hud.countdown}
          </span>
        </div>
      )}

      {/* Bottom row */}
      <div className={`flex items-end justify-between gap-2 ${touch ? 'pb-20 sm:pb-24' : ''}`}>
        <div className="hp-cut border border-ui-border bg-ui-panel/80 px-3 py-2 backdrop-blur-sm sm:px-4 sm:py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-semibold tracking-[0.22em] text-ui-muted uppercase">
              Damage
            </span>
            <span
              className={`text-[9px] font-semibold tracking-[0.1em] uppercase sm:text-[10px] ${
                hud.damage <= 20
                  ? 'text-danger'
                  : hud.damage <= 45
                    ? 'text-accent'
                    : 'text-ui-muted'
              }`}
            >
              {stageLabel}
            </span>
            <div className="h-2 w-28 overflow-hidden bg-ui-surface sm:w-44">
              <div
                className={`h-full transition-[width] duration-150 ease-out ${damageColor(hud.damage)} ${damagePulse}`}
                style={{ width: `${Math.max(0, Math.min(100, hud.damage))}%` }}
              />
            </div>
            <span
              className={`hp-tabular font-display text-xs font-bold sm:text-sm ${
                hud.damage <= 45 ? 'text-danger' : 'text-ui-text'
              }`}
            >
              {Math.max(0, Math.round(hud.damage))}%
            </span>
          </div>
          <p className="hp-tabular mt-1.5 text-[10px] font-medium tracking-[0.14em] text-ui-muted uppercase sm:text-[11px]">
            Stage {hud.pursuitStage} <span className="mx-1 text-ui-border">|</span> Police{' '}
            {hud.activePolice}
            {hud.nearestPoliceM !== null && (
              <>
                <span className="mx-1 text-ui-border">|</span>
                <span className={hud.nearestPoliceM <= 25 ? 'text-danger' : 'text-ui-text'}>
                  Nearest {Math.round(hud.nearestPoliceM)} m
                </span>
              </>
            )}
          </p>
        </div>

        <div className="hp-cut border border-ui-border bg-ui-panel/80 p-1.5 backdrop-blur-sm sm:p-2.5">
          <svg
            viewBox="0 0 120 120"
            className="h-24 w-24 sm:h-32 sm:w-32 md:h-36 md:w-36"
            role="img"
            aria-label={`Speed ${hud.speedKmh} kilometers per hour`}
          >
            <path
              d={GAUGE_PATH}
              fill="none"
              stroke="var(--hp-ui-border)"
              strokeWidth="9"
              strokeLinecap="round"
            />
            <path
              d={GAUGE_PATH}
              fill="none"
              stroke={gaugeStroke}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={`${speedRatio * GAUGE_ARC_LENGTH} ${GAUGE_ARC_LENGTH}`}
              style={{ transition: 'stroke-dasharray 90ms linear' }}
            />
            <text
              x="60"
              y="63"
              textAnchor="middle"
              fill="var(--hp-ui-text)"
              fontFamily="'Chakra Petch', ui-sans-serif, system-ui, sans-serif"
              fontSize="30"
              fontWeight="700"
            >
              {hud.speedKmh}
            </text>
            <text
              x="60"
              y="80"
              textAnchor="middle"
              fill="var(--hp-ui-muted)"
              fontFamily="'Inter', ui-sans-serif, system-ui, sans-serif"
              fontSize="9.5"
              letterSpacing="1.2"
            >
              km/h
            </text>
          </svg>
        </div>
      </div>
    </div>
  );
}

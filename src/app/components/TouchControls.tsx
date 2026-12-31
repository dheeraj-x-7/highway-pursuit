import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { GameBridge } from '../../shared/types';

interface TouchControlsProps {
  bridge: GameBridge;
}

interface TouchButtonProps {
  label: string;
  className: string;
  disabled?: boolean;
  onPress: (active: boolean) => void;
  children: ReactNode;
}

/**
 * One button that tracks the pointer that pressed it, so steering while holding nitro with
 * the second thumb works (TECHNICAL_ARCHITECTURE.md §17).
 */
function TouchButton({ label, className, disabled = false, onPress, children }: TouchButtonProps) {
  const pointerId = useRef<number | null>(null);

  const press = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || pointerId.current !== null) return;
    event.preventDefault();
    pointerId.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail if the pointer is already gone.
    }
    onPress(true);
  };

  const release = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (pointerId.current !== event.pointerId) return;
    pointerId.current = null;
    onPress(false);
  };

  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(event) => event.preventDefault()}
      className={`pointer-events-auto touch-none rounded-full border border-ui-text/25 bg-ui-panel/55 font-display font-bold tracking-[0.08em] text-ui-text/90 uppercase backdrop-blur-sm transition-[background-color,border-color,transform,opacity] duration-75 select-none active:scale-95 active:border-accent/70 active:bg-accent/25 disabled:opacity-35 ${className}`}
    >
      {children}
    </button>
  );
}

export default function TouchControls({ bridge }: TouchControlsProps) {
  useEffect(() => {
    return () => {
      bridge.getTouchController().clearAll();
    };
  }, [bridge]);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between"
      style={{
        padding:
          '0 max(1rem, env(safe-area-inset-right)) max(0.9rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left))',
      }}
    >
      <div className="flex gap-3">
        <TouchButton
          label="Steer left"
          className="h-[76px] w-[76px] text-2xl"
          onPress={(active) => bridge.getTouchController().setSteerLeft(active)}
        >
          &lsaquo;
        </TouchButton>
        <TouchButton
          label="Steer right"
          className="h-[76px] w-[76px] text-2xl"
          onPress={(active) => bridge.getTouchController().setSteerRight(active)}
        >
          &rsaquo;
        </TouchButton>
      </div>
      <div className="flex items-end gap-3">
        <TouchButton
          label="Drift"
          className="h-[64px] w-[64px] text-[10px]"
          onPress={(active) => bridge.getTouchController().setHandbrake(active)}
        >
          Drift
        </TouchButton>
        <TouchButton
          label="Brake"
          className="h-[76px] w-[76px] text-xs"
          onPress={(active) => bridge.getTouchController().setBrake(active)}
        >
          Brake
        </TouchButton>
        <TouchButton
          label="Nitro"
          className="h-[84px] w-[84px] border-nitro/40 text-xs text-nitro"
          onPress={(active) => bridge.getTouchController().setNitro(active)}
        >
          Nitro
        </TouchButton>
      </div>
    </div>
  );
}

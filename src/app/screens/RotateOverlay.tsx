import { RotateIcon } from '../components/icons';

/** Shown on touch devices when the screen is portrait during a run (VISUAL_DESIGN.md §8.4). */
export default function RotateOverlay() {
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-ui-bg/95 px-8 text-center">
      <RotateIcon className="h-14 w-14 text-accent" />
      <div>
        <p className="font-display text-xl font-bold tracking-[0.08em] uppercase">
          Rotate your device to play
        </p>
        <p className="mt-2 text-sm text-ui-muted">Highway Pursuit plays in landscape.</p>
      </div>
    </div>
  );
}

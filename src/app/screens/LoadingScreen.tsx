interface LoadingScreenProps {
  progress: number;
  label: string;
}

export default function LoadingScreen({ progress, label }: LoadingScreenProps) {
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-ui-bg px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 118%, rgba(255,158,109,0.24), transparent 56%), radial-gradient(ellipse at 80% 0%, rgba(34,49,92,0.7), transparent 58%)',
        }}
      />
      <div className="relative flex w-full max-w-md flex-col items-center text-center">
        <p className="mb-2 text-[11px] font-semibold tracking-[0.34em] text-accent uppercase">
          Endless Pursuit
        </p>
        <h1 className="font-display text-[clamp(2.4rem,8vw,4.4rem)] leading-[0.92] font-bold tracking-[0.04em] uppercase">
          <span className="block text-ui-text">Highway</span>
          <span className="block text-accent">Pursuit</span>
        </h1>
        <div className="mt-6 h-[3px] w-36 -skew-x-[35deg] bg-gradient-to-r from-accent via-accent to-transparent" />

        <div className="mt-10 w-full">
          <div className="flex items-center justify-between text-[11px] font-medium tracking-[0.12em] text-ui-muted uppercase">
            <span>{label}</span>
            <span className="hp-tabular text-ui-text">{percent}%</span>
          </div>
          <div className="mt-2 h-[3px] w-full overflow-hidden bg-ui-border">
            <div
              className="h-full bg-accent transition-[width] duration-150 ease-out"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        <p className="mt-8 text-sm text-ui-muted">
          Nitro outruns police. Save it for when you need it.
        </p>
      </div>
    </div>
  );
}

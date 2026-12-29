import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent font-bold text-ui-bg hover:bg-[#ffc24d] active:bg-[#e09a12] shadow-[0_0_24px_rgba(255,176,32,0.18)]',
  secondary:
    'border border-ui-border bg-ui-surface/90 font-semibold text-ui-text hover:border-ui-muted hover:bg-ui-surface active:bg-ui-panel',
  danger:
    'border border-danger/70 bg-transparent font-semibold text-danger hover:bg-danger/15 active:bg-danger/25',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-4 py-2 text-xs',
  md: 'px-5 py-2.5 text-sm',
  lg: 'px-6 py-3 text-base',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`hp-cut inline-flex items-center justify-center gap-2 font-display tracking-[0.12em] uppercase transition-[background-color,border-color,color,transform] duration-150 hover:scale-[1.015] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-45 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

interface PanelProps {
  className?: string;
  children: ReactNode;
}

export function Panel({ className = '', children }: PanelProps) {
  return (
    <div
      className={`hp-cut border border-ui-border bg-ui-panel/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-md ${className}`}
    >
      {children}
    </div>
  );
}

interface StatBarProps {
  label: string;
  value: number;
  max: number;
  colorClass?: string;
}

export function StatBar({ label, value, max, colorClass = 'bg-accent' }: StatBarProps) {
  const ratio = Math.max(0, Math.min(1, value / max));
  return (
    <div>
      <div className="flex items-baseline justify-between text-[11px] font-medium tracking-[0.14em] uppercase">
        <span className="text-ui-muted">{label}</span>
        <span className="hp-tabular font-display text-sm text-ui-text">{value}</span>
      </div>
      <div className="mt-1.5 flex gap-1" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 -skew-x-[24deg] ${i < Math.round(ratio * max) ? colorClass : 'bg-ui-border'}`}
          />
        ))}
      </div>
    </div>
  );
}

interface ToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function Toggle({ label, description, checked, disabled = false, onChange }: ToggleProps) {
  const id = useId();
  return (
    <div className={`flex items-center justify-between gap-4 ${disabled ? 'opacity-55' : ''}`}>
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-ui-text">
          {label}
        </label>
        {description && <p className="mt-0.5 text-xs leading-5 text-ui-muted">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          checked ? 'border-accent/70 bg-accent/85' : 'border-ui-border bg-ui-surface'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-[18px] w-[18px] rounded-full bg-ui-text shadow transition-transform duration-150 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

interface SliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

export function Slider({ label, value, onChange }: SliderProps) {
  const id = useId();
  const percent = Math.round(value * 100);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium text-ui-text">
          {label}
        </label>
        <span className="hp-tabular font-display text-xs text-ui-muted">{percent}%</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="hp-slider mt-2 w-full"
        style={{ ['--hp-slider-fill' as string]: `${percent}%` }}
      />
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="text-[10px] font-semibold tracking-[0.26em] text-ui-muted uppercase">{children}</p>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div>
      <p className="text-[11px] font-semibold tracking-[0.34em] text-accent uppercase">
        Endless Pursuit
      </p>
      <h1
        className={`mt-1 font-display leading-[0.92] font-bold tracking-[0.04em] uppercase ${
          compact ? 'text-3xl' : 'text-[clamp(2.4rem,7vw,3.8rem)]'
        }`}
      >
        <span className="block text-ui-text">Highway</span>
        <span className="block text-accent">Pursuit</span>
      </h1>
      <div className="mt-3 h-[3px] w-28 -skew-x-[35deg] bg-gradient-to-r from-accent via-accent to-transparent" />
    </div>
  );
}

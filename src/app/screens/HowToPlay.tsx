import type { GameBridge } from '../../shared/types';
import { ArrowLeftIcon } from '../components/icons';
import { Button, Panel, SectionLabel } from '../components/ui';

interface HowToPlayProps {
  bridge: GameBridge;
  onBack: () => void;
}

const KEYBOARD_CONTROLS: [string, string][] = [
  ['W / Up', 'Accelerate'],
  ['S / Down', 'Brake / reverse'],
  ['A D / Left Right', 'Steer'],
  ['Shift', 'Nitro'],
  ['Space', 'Handbrake / drift'],
  ['Esc / P', 'Pause'],
  ['Enter', 'Confirm'],
];

const TIPS = [
  'Pass close to traffic for a NEAR MISS. It builds your combo and score.',
  'Use nitro to ram a police car and take it down. Not every ram is a clean takedown.',
  'Each pursuit stage lasts longer and brings more police.',
  'When damage reaches zero, the run ends. Protect your car.',
  'Pursuit Points are earned at the end of every run and saved on this device.',
];

export default function HowToPlay({ bridge, onBack }: HowToPlayProps) {
  return (
    <div className="absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-ui-bg/70 p-3 backdrop-blur-sm">
      <Panel className="hp-panel-in max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto p-4 sm:p-6">
        <SectionLabel>Driver briefing</SectionLabel>
        <h2 className="mt-1 font-display text-2xl leading-none font-bold tracking-[0.08em] uppercase sm:text-3xl">
          How to Play
        </h2>
        <p className="mt-3 text-sm leading-6 text-ui-muted">
          Outrun the police on an endless sunset highway. Dodge traffic, chain near misses and
          survive each pursuit stage for as long as you can.
        </p>

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <section>
            <SectionLabel>Keyboard</SectionLabel>
            <dl className="mt-2 divide-y divide-ui-border/70 text-sm">
              {KEYBOARD_CONTROLS.map(([keys, action]) => (
                <div key={keys} className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-display text-xs font-semibold tracking-[0.08em] text-ui-text">
                    {keys}
                  </dt>
                  <dd className="text-xs text-ui-muted">{action}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="flex flex-col gap-4">
            <div>
              <SectionLabel>Touch</SectionLabel>
              <p className="mt-2 text-sm leading-6 text-ui-muted">
                Hold the steer buttons to steer, BRAKE to slow down, DRIFT for a handbrake slide
                and NITRO to boost. The car accelerates automatically.
              </p>
            </div>
            <div>
              <SectionLabel>Pursuit tips</SectionLabel>
              <ul className="mt-2 flex flex-col gap-2 text-sm leading-6 text-ui-muted">
                {TIPS.map((tip) => (
                  <li key={tip} className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 -skew-x-[24deg] bg-accent" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>

        <Button
          variant="primary"
          className="mt-6"
          fullWidth
          onClick={() => {
            bridge.uiClick();
            bridge.markHowToPlaySeen();
            onBack();
          }}
        >
          <ArrowLeftIcon />
          Back to menu
        </Button>
      </Panel>
    </div>
  );
}

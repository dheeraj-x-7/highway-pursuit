import { useEffect, useRef, useState } from 'react';
import type { SaveDataV1 } from '../../shared/saveTypes';
import type { GameBridge, GraphicsProfileSetting, TimeOfDaySetting } from '../../shared/types';
import { ArrowLeftIcon } from '../components/icons';
import { Button, Panel, SectionLabel, Slider, Toggle } from '../components/ui';

interface SettingsScreenProps {
  bridge: GameBridge;
  save: SaveDataV1;
  notice: string | null;
  onBack: () => void;
  embedded?: boolean;
}

const PROFILES: { id: GraphicsProfileSetting; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'auto', label: 'Auto' },
];

const TIMES: { id: TimeOfDaySetting; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'night', label: 'Night' },
  { id: 'dynamic', label: 'Dynamic' },
];

export default function SettingsScreen({
  bridge,
  save,
  notice,
  onBack,
  embedded = false,
}: SettingsScreenProps) {
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const flashSaved = () => {
    setSaved(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setSaved(false), 1400);
  };

  const content = (
    <Panel className="hp-panel-in max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <SectionLabel>Options</SectionLabel>
          <h2 className="mt-1 font-display text-2xl leading-none font-bold tracking-[0.08em] uppercase sm:text-3xl">
            Settings
          </h2>
        </div>
        <span
          aria-live="polite"
          className={`text-xs font-semibold tracking-[0.16em] text-success uppercase transition-opacity duration-200 ${
            saved ? 'opacity-100' : 'opacity-0'
          }`}
        >
          Saved
        </span>
      </div>

      <div className="mt-5 flex flex-col gap-5">
        <section>
          <SectionLabel>Graphics</SectionLabel>
          <div className="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label="Graphics profile">
            {PROFILES.map((profile) => {
              const selected = save.settings.graphicsProfile === profile.id;
              return (
                <Button
                  key={profile.id}
                  size="sm"
                  variant={selected ? 'primary' : 'secondary'}
                  aria-pressed={selected}
                  onClick={() => {
                    bridge.uiClick();
                    bridge.setGraphicsProfile(profile.id);
                    flashSaved();
                  }}
                >
                  {profile.label}
                </Button>
              );
            })}
          </div>
        </section>

        <section>
          <SectionLabel>Time of day</SectionLabel>
          <div className="mt-2 grid grid-cols-3 gap-1.5" role="group" aria-label="Time of day">
            {TIMES.map((time) => {
              const selected = save.settings.timeOfDay === time.id;
              return (
                <Button
                  key={time.id}
                  size="sm"
                  variant={selected ? 'primary' : 'secondary'}
                  aria-pressed={selected}
                  onClick={() => {
                    bridge.uiClick();
                    bridge.setTimeOfDay(time.id);
                    flashSaved();
                  }}
                >
                  {time.label}
                </Button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] leading-4 text-ui-muted">
            Dynamic cycles from day to sunset, night and dawn.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <SectionLabel>Audio</SectionLabel>
          <Slider
            label="Master"
            value={save.settings.volumes.master}
            onChange={(value) => {
              bridge.setVolumes({ master: value });
              flashSaved();
            }}
          />
          <Slider
            label="Music"
            value={save.settings.volumes.music}
            onChange={(value) => {
              bridge.setVolumes({ music: value });
              flashSaved();
            }}
          />
          <Slider
            label="SFX"
            value={save.settings.volumes.sfx}
            onChange={(value) => {
              bridge.setVolumes({ sfx: value });
              flashSaved();
            }}
          />
        </section>

        <section>
          <SectionLabel>Controls</SectionLabel>
          <div className="mt-2">
            <Toggle
              label="Auto-accelerate"
              description="Touch controls accelerate automatically in V1."
              checked={save.settings.autoAccelerate}
              disabled
              onChange={() => {}}
            />
          </div>
        </section>

        <section>
          <SectionLabel>Accessibility</SectionLabel>
          <div className="mt-2">
            <Toggle
              label="Reduced flash effects"
              description="Slows the police siren flash and lowers bright flashes."
              checked={save.settings.reducedFlash}
              onChange={(checked) => {
                bridge.uiClick();
                bridge.setReducedFlash(checked);
                flashSaved();
              }}
            />
          </div>
        </section>

        <section>
          <SectionLabel>Data</SectionLabel>
          {confirmReset ? (
            <div className="mt-2 border border-danger/40 bg-danger/10 p-3">
              <p className="text-xs leading-5 text-ui-text">
                Reset all best scores, Pursuit Points and settings?
              </p>
              <div className="mt-3 flex gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    bridge.uiClick();
                    bridge.resetSaveData();
                    setConfirmReset(false);
                    flashSaved();
                  }}
                >
                  Confirm reset
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    bridge.uiClick();
                    setConfirmReset(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="danger"
              size="sm"
              className="mt-2"
              onClick={() => {
                bridge.uiClick();
                setConfirmReset(true);
              }}
            >
              Reset save
            </Button>
          )}
          {notice && <p className="mt-2 text-xs leading-5 text-accent">{notice}</p>}
        </section>
      </div>

      <Button
        className="mt-6"
        fullWidth
        onClick={() => {
          bridge.uiClick();
          onBack();
        }}
      >
        <ArrowLeftIcon />
        Back
      </Button>
    </Panel>
  );

  if (embedded) return content;

  return (
    <div className="absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-ui-bg/70 p-3 backdrop-blur-sm">
      {content}
    </div>
  );
}

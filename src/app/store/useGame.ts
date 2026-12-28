import { useSyncExternalStore } from 'react';
import type { GameBridge, GameSnapshot } from '../../shared/types';

/** Subscribe to the engine snapshot. Only components that call this re-render on publishes. */
export function useGameSnapshot(bridge: GameBridge): GameSnapshot {
  return useSyncExternalStore(bridge.subscribe, bridge.getSnapshot, bridge.getSnapshot);
}

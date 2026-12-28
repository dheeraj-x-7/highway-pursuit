import { useEffect, useRef } from 'react';
import { createGame, type GameEngine } from '../../game/GameEngine';

interface GameCanvasProps {
  onEngine: (engine: GameEngine | null) => void;
  onFatal: (message: string | null) => void;
}

/**
 * Hosts the 3D canvas. The engine creates and owns the canvas element inside this container.
 */
export default function GameCanvas({ onEngine, onFatal }: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let engine: GameEngine | null = null;
    try {
      engine = createGame(container);
      onFatal(null);
      onEngine(engine);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      if (import.meta.env.DEV) console.error('[Highway Pursuit] Engine start failed', error);
      onEngine(null);
      onFatal(
        detail.toLowerCase().includes('webgl')
          ? 'WebGL 2 is required to play Highway Pursuit. Use a current browser with hardware acceleration enabled.'
          : `The 3D engine could not start: ${detail}`,
      );
    }
    return () => {
      if (engine) {
        engine.dispose();
        engine = null;
      }
      onEngine(null);
    };
  }, [onEngine, onFatal]);

  return <div ref={containerRef} className="absolute inset-0 overflow-hidden" />;
}

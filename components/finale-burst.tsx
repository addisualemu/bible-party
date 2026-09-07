'use client';

import { useEffect, useRef } from 'react';
import { useShowEffects } from '@/components/show-settings';

export function FinaleBurst() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { effects } = useShowEffects();
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !effects) return;
    let stopped = false;
    let reset: (() => void) | undefined;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const stop = () => {
      stopped = true;
      timers.forEach(clearTimeout);
      reset?.();
    };
    void import('canvas-confetti')
      .then(({ default: confetti }) => {
        if (stopped) return;
        const cannon = confetti.create(canvas, {
          resize: true,
          // The user-controlled effects setting already honors reduced motion.
          disableForReducedMotion: false,
        });
        reset = () => cannon.reset();
        const compact = matchMedia('(max-width: 760px)').matches;
        const fire = () => {
          for (const left of [true, false]) {
            void cannon({
              particleCount: compact ? 28 : 65,
              angle: left ? 60 : 120,
              spread: 62,
              startVelocity: compact ? 38 : 58,
              gravity: 0.85,
              decay: 0.945,
              ticks: 260,
              scalar: compact ? 1 : 1.3,
              origin: { x: left ? 0.03 : 0.97, y: 0.82 },
              colors: ['#ffd17d', '#fff0c5', '#74b9ff', '#53dbc3'],
            });
          }
        };
        fire();
        timers.push(setTimeout(fire, 750), setTimeout(fire, 1550));
      })
      .catch(() => {
        /* The 3D finale still runs if this optional effect fails. */
      });
    return () => {
      stop();
    };
  }, [effects]);
  return (
    <canvas className="finale-confetti" ref={canvasRef} aria-hidden="true" />
  );
}

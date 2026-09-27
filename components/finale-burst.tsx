'use client';

import { useEffect, useRef } from 'react';
import { useShowEffects } from '@/components/show-settings';

export type FinaleBurstLevel = 'champion' | 'medal' | 'light' | 'none';

export function FinaleBurst({ level }: { level: FinaleBurstLevel }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { effects } = useShowEffects();
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !effects || level === 'none') return;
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
        const burst =
          level === 'champion'
            ? { count: compact ? 48 : 96, scalar: compact ? 1.15 : 1.45 }
            : level === 'medal'
              ? { count: compact ? 18 : 40, scalar: compact ? 0.95 : 1.15 }
              : { count: compact ? 10 : 22, scalar: compact ? 0.85 : 1 };
        const colors =
          level === 'champion'
            ? ['#ffe08a', '#fff6d4', '#ffd17d', '#fffdf4', '#f6c453']
            : ['#ffd17d', '#fff0c5', '#74b9ff', '#53dbc3'];
        const fire = () => {
          for (const left of [true, false]) {
            void cannon({
              particleCount: burst.count,
              angle: left ? 60 : 120,
              spread: level === 'champion' ? 72 : 62,
              startVelocity:
                level === 'champion'
                  ? compact
                    ? 46
                    : 68
                  : compact
                    ? 34
                    : 52,
              gravity: 0.85,
              decay: 0.945,
              ticks: level === 'light' ? 180 : 260,
              scalar: burst.scalar,
              origin: { x: left ? 0.03 : 0.97, y: 0.82 },
              colors,
            });
          }
          if (level === 'champion') {
            void cannon({
              particleCount: compact ? 36 : 70,
              angle: 90,
              spread: 100,
              startVelocity: compact ? 32 : 48,
              gravity: 0.9,
              decay: 0.94,
              ticks: 240,
              scalar: burst.scalar,
              origin: { x: 0.5, y: 0.42 },
              colors,
            });
          }
        };
        fire();
        if (level === 'champion') {
          timers.push(
            setTimeout(fire, 420),
            setTimeout(fire, 980),
            setTimeout(fire, 1650),
          );
        } else if (level === 'medal') {
          timers.push(setTimeout(fire, 850));
        }
      })
      .catch(() => {
        /* The 3D finale still runs if this optional effect fails. */
      });
    return () => {
      stop();
    };
  }, [effects, level]);
  if (level === 'none') return null;
  return (
    <canvas className="finale-confetti" ref={canvasRef} aria-hidden="true" />
  );
}

'use client';

import { memo, useEffect, useRef } from 'react';
import { useShowEffects } from '@/components/show-settings';

export type StudioMood =
  | 'lobby'
  | 'question'
  | 'reveal'
  | 'finished'
  | 'closed';

/** The game remains fully playable while the optional desktop scenery loads. */
export const StudioStage = memo(function StudioStage({
  mood = 'lobby',
  urgent = false,
  celebrate = true,
}: {
  mood?: StudioMood;
  urgent?: boolean;
  celebrate?: boolean;
}) {
  const mount = useRef<HTMLDivElement>(null);
  const { effects } = useShowEffects();
  const moodRef = useRef({ mood, urgent, motion: effects, celebrate });
  moodRef.current = { mood, urgent, motion: effects, celebrate };
  useEffect(() => {
    const element = mount.current;
    if (!element) return;
    const desktop = matchMedia('(min-width: 760px)');
    let disposed = false;
    let cleanup: (() => void) | undefined;
    async function start() {
      if (!desktop.matches || cleanup) return;
      try {
        const { createStudio } = await import('@/lib/studio-scene');
        if (disposed || !desktop.matches || cleanup) return;
        cleanup = createStudio(element!, () => moodRef.current);
      } catch {
        // Older TVs and blocked WebGL keep the illuminated CSS backdrop.
      }
    }
    const resize = () => {
      if (desktop.matches) void start();
      else {
        cleanup?.();
        cleanup = undefined;
      }
    };
    void start();
    desktop.addEventListener('change', resize);
    return () => {
      disposed = true;
      desktop.removeEventListener('change', resize);
      cleanup?.();
    };
  }, []);
  return (
    <div
      ref={mount}
      className={`studio-backdrop mood-${mood} ${urgent ? 'studio-urgent' : ''}`}
      aria-hidden="true"
    />
  );
});

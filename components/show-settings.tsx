'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { MotionConfig } from 'motion/react';
import { Sparkles } from 'lucide-react';

const Settings = createContext({ effects: false, toggle: () => {} });
export function ShowSettings({ children }: { children: ReactNode }) {
  const [effects, setEffects] = useState(false);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem('bible-party-effects');
      } catch {}
      setEffects(saved ? saved === 'full' : !media.matches);
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const toggle = () =>
    setEffects((value) => {
      try {
        localStorage.setItem('bible-party-effects', value ? 'calm' : 'full');
      } catch {}
      return !value;
    });
  return (
    <Settings.Provider value={{ effects, toggle }}>
      <MotionConfig reducedMotion={effects ? 'never' : 'always'}>
        <div className={effects ? 'effects-full' : 'effects-calm'}>
          {children}
        </div>
      </MotionConfig>
    </Settings.Provider>
  );
}
export const useShowEffects = () => useContext(Settings);
export function EffectsToggle() {
  const { effects, toggle } = useShowEffects();
  return (
    <button
      className={`sound-button effects-toggle ${effects ? 'enabled' : ''}`}
      onClick={toggle}
      aria-pressed={effects}
      aria-label={
        effects ? 'Switch to calm effects' : 'Turn on full show effects'
      }
      title={effects ? 'Switch to calm effects' : 'Turn on full show effects'}
    >
      <Sparkles size={18} />
      <span>{effects ? 'Full effects' : 'Calm effects'}</span>
    </button>
  );
}

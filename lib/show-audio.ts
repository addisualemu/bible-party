export type ShowCue = 'reveal' | 'miss' | 'tick' | 'finale' | 'lock';

export const TV_MUSIC = {
  question: '/voices/loop_question.mp3',
  menu: '/voices/upbeat_menu.mp3',
} as const;

const QUESTION_BED_PHASES = new Set(['reading', 'question', 'closing', 'reveal']);
export const MUSIC_VOLUME_KEY = 'bible-party-music-volume';

/** Background-music level from 0 to 1. Missing or invalid values stay at full. */
export function clampMusicVolume(value: unknown) {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.round(Math.min(1, Math.max(0, numeric)) * 100) / 100;
}

export function loadMusicVolume() {
  try {
    const raw = localStorage.getItem(MUSIC_VOLUME_KEY);
    if (raw == null || raw === '') return 1;
    return clampMusicVolume(raw);
  } catch {
    return 1;
  }
}

export function saveMusicVolume(volume: number) {
  const next = clampMusicVolume(volume);
  try {
    localStorage.setItem(MUSIC_VOLUME_KEY, String(next));
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
  return next;
}

/** Looping bed for the big screen. The question bed lasts through the reveal. */
export function tvMusicBed(phase: string | undefined) {
  return phase && QUESTION_BED_PHASES.has(phase)
    ? TV_MUSIC.question
    : TV_MUSIC.menu;
}

/** Short original synth cues; audio starts only after the sound toggle is used. */
export function playShowCue(ctx: AudioContext, cue: ShowCue) {
  if (ctx.state === 'closed') return;
  const now = ctx.currentTime;
  const melody =
    cue === 'finale'
      ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5]
      : cue === 'reveal'
        ? [523.25, 659.25, 783.99, 1046.5]
        : cue === 'miss'
          ? [293.66, 220]
          : cue === 'lock'
            ? [880, 1174.66]
            : [660];
  melody.forEach((frequency, i) => {
    const start = now + i * (cue === 'finale' ? 0.15 : 0.085);
    const duration = cue === 'tick' ? 0.075 : cue === 'finale' ? 0.45 : 0.23;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = cue === 'tick' ? 'sine' : 'triangle';
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(
      cue === 'tick' ? 0.045 : 0.07,
      start + 0.008,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  });
}

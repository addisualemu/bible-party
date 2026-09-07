export type ShowCue = 'reveal' | 'miss' | 'tick' | 'finale' | 'lock';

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

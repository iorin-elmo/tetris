export type SoundKind =
  | 'move'
  | 'rotate'
  | 'spinRotate'
  | 'softDrop'
  | 'touch'
  | 'hardDrop'
  | 'lock'
  | 'hold'
  | 'single'
  | 'double'
  | 'triple'
  | 'tetris'
  | 'tSpin'
  | 'tSpinMini'
  | 'ren'
  | 'b2b'
  | 'perfectClear'
  | 'end';
interface Tone {
  wave: OscillatorType;
  from: number;
  to: number;
  duration: number;
  gain: number;
  delay?: number;
}
const tone = (
  from: number,
  to: number,
  duration: number,
  gain: number,
  delay = 0,
  wave: OscillatorType = 'triangle',
): Tone => ({ from, to, duration, gain, delay, wave });
// Original synthesized effects. Timing/timbre are PROJECT_DEFAULT, not a claim
// to reproduce the original game's waveforms or unpublished audio timings.
const effects: Record<SoundKind, readonly Tone[]> = {
  move: [tone(850, 420, 0.018, 0.28)],
  rotate: [tone(620, 1050, 0.035, 0.3)],
  spinRotate: [tone(880, 1760, 0.06, 0.28), tone(1320, 1980, 0.08, 0.16, 0.025, 'sine')],
  softDrop: [tone(260, 180, 0.018, 0.12)],
  touch: [tone(240, 95, 0.045, 0.3, 0, 'sine')],
  hardDrop: [tone(380, 70, 0.045, 0.3), tone(110, 42, 0.11, 0.65, 0.012, 'sine')],
  lock: [tone(155, 60, 0.07, 0.5, 0, 'sine'), tone(520, 180, 0.022, 0.2)],
  hold: [tone(420, 700, 0.045, 0.25), tone(700, 420, 0.05, 0.2, 0.04)],
  single: [tone(660, 880, 0.09, 0.32, 0, 'sine')],
  double: [tone(660, 660, 0.09, 0.27, 0, 'sine'), tone(990, 1100, 0.11, 0.26, 0.055, 'sine')],
  triple: [
    tone(660, 660, 0.1, 0.25, 0, 'sine'),
    tone(880, 880, 0.1, 0.24, 0.05, 'sine'),
    tone(1320, 1480, 0.13, 0.25, 0.1, 'sine'),
  ],
  tetris: [
    tone(440, 440, 0.14, 0.3),
    tone(660, 660, 0.14, 0.26, 0.045),
    tone(880, 1320, 0.2, 0.32, 0.09, 'sine'),
  ],
  tSpin: [
    tone(740, 1480, 0.075, 0.3),
    tone(1110, 1110, 0.13, 0.25, 0.055, 'sine'),
    tone(1480, 1760, 0.2, 0.3, 0.11, 'sine'),
  ],
  tSpinMini: [tone(740, 1110, 0.065, 0.25), tone(1110, 1320, 0.12, 0.25, 0.06, 'sine')],
  ren: [tone(880, 990, 0.09, 0.2, 0.075, 'sine')],
  b2b: [tone(1760, 2200, 0.095, 0.14, 0.035, 'sine')],
  perfectClear: [
    tone(660, 660, 0.14, 0.26, 0, 'sine'),
    tone(880, 880, 0.14, 0.26, 0.065, 'sine'),
    tone(1320, 1320, 0.15, 0.26, 0.13, 'sine'),
    tone(1760, 1760, 0.22, 0.3, 0.195, 'sine'),
  ],
  end: [tone(440, 330, 0.15, 0.23, 0, 'sine'), tone(330, 220, 0.22, 0.25, 0.15, 'sine')],
};
export function scheduleSound(
  ctx: BaseAudioContext,
  destination: AudioNode,
  kind: SoundKind,
  at: number,
  ren = 0,
  onEnded?: (node: OscillatorNode) => void,
): OscillatorNode[] {
  const pitch = kind === 'ren' ? Math.pow(2, Math.min(12, Math.max(0, ren - 1)) / 12) : 1;
  return effects[kind].map((t) => {
    const start = at + (t.delay ?? 0),
      end = start + t.duration;
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain();
    oscillator.type = t.wave;
    oscillator.frequency.setValueAtTime(t.from * pitch, start);
    oscillator.frequency.exponentialRampToValueAtTime(t.to * pitch, end);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(t.gain, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.gain.setValueAtTime(0, end + 0.003);
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
      onEnded?.(oscillator);
    };
    oscillator.start(start);
    oscillator.stop(end + 0.004);
    return oscillator;
  });
}

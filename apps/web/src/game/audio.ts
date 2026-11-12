import { scheduleSound, type SoundKind } from './sound-design';
let context: AudioContext | undefined;
let master: GainNode | undefined;
const voices = new Set<OscillatorNode>();
const lastPlayed = new Map<SoundKind, number>();
const intervals: Partial<Record<SoundKind, number>> = {
  move: 0.03,
  softDrop: 0.05,
  rotate: 0.025,
  spinRotate: 0.025,
  touch: 0.05,
};
export async function unlockAudio(): Promise<void> {
  try {
    if (!context || context.state === 'closed') {
      context = new AudioContext({ latencyHint: 'interactive' });
      master = context.createGain();
      master.gain.value = 0;
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.ratio.value = 6;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.08;
      master.connect(limiter);
      limiter.connect(context.destination);
      voices.clear();
      lastPlayed.clear();
    }
    if (context.state === 'suspended') await context.resume();
  } catch {
    /* Audio availability must never interrupt gameplay. */
  }
}
export function attachAudioUnlock() {
  const unlock = () => {
    void unlockAudio();
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  return () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };
}
export function setAudioVolume(volume: number) {
  if (context && master)
    master.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * 0.55, context.currentTime, 0.005);
}
function play(kind: SoundKind, at: number, ren = 0) {
  if (!context || !master) return;
  for (const node of scheduleSound(context, master, kind, at, ren, (node) => voices.delete(node)))
    voices.add(node);
  while (voices.size > 48) {
    const node = voices.values().next().value!;
    voices.delete(node);
    node.stop();
  }
}
export function sound(kind: SoundKind, volume: number, ren = 0) {
  setAudioVolume(volume);
  if (!volume || !context || !master || context.state !== 'running') return;
  const now = context.currentTime;
  if (now - (lastPlayed.get(kind) ?? -Infinity) < (intervals[kind] ?? 0)) return;
  lastPlayed.set(kind, now);
  play(kind, now, ren);
}
export async function previewAudio(volume: number) {
  await unlockAudio();
  if (!context || !master || context.state !== 'running' || !volume) return;
  setAudioVolume(volume);
  const at = context.currentTime;
  for (const [i, kind] of (['move', 'rotate', 'hardDrop', 'tSpin'] as const).entries())
    play(kind, at + i * 0.2);
}

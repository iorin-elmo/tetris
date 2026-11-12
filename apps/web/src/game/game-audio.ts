import type { GameEvent, LockEvent } from '../../../../packages/engine/src/index';
import { sound } from './audio';
import type { SoundKind } from './sound-design';
export function operationCues(events: readonly GameEvent[]): SoundKind[] {
  const cues: SoundKind[] = [];
  const hard = events.some((e) => e.type === 'hardDrop'),
    lock = events.some((e) => e.type === 'lock');
  for (const e of events) {
    if (e.type === 'move') cues.push('move');
    if (e.type === 'rotate') cues.push(e.spin && e.spin !== 'none' ? 'spinRotate' : 'rotate');
    if (e.type === 'hold') cues.push('hold');
    if (e.type === 'softDrop' && !hard && !lock) cues.push('softDrop');
    if (e.type === 'touch' && !hard && !lock) cues.push('touch');
  }
  if (hard) cues.push('hardDrop');
  else if (lock) cues.push('lock');
  return cues;
}
export function clearCues(event: LockEvent): SoundKind[] {
  const cues: SoundKind[] = [];
  if (event.spin === 'full') cues.push('tSpin');
  else if (event.spin === 'mini') cues.push('tSpinMini');
  else if (event.lines && !event.perfectClear)
    cues.push((['single', 'double', 'triple', 'tetris'] as const)[event.lines - 1]);
  if (event.perfectClear) cues.push('perfectClear');
  if (event.b2b) cues.push('b2b');
  if (event.ren > 0) cues.push('ren');
  return cues;
}
export class GameAudio {
  private operationTick = -1;
  private clears = new Set<number>();
  private ended = false;
  constructor(private play: typeof sound = sound) {}
  operations(tick: number, events: readonly GameEvent[], volume: number) {
    if (tick <= this.operationTick) return;
    this.operationTick = tick;
    for (const cue of operationCues(events)) this.play(cue, volume);
  }
  clear(tick: number, event: LockEvent, volume: number) {
    if (this.clears.has(tick)) return;
    this.clears.add(tick);
    if (this.clears.size > 256) this.clears.delete(this.clears.values().next().value!);
    for (const cue of clearCues(event)) this.play(cue, volume, event.ren);
  }
  end(volume: number) {
    if (this.ended) return;
    this.ended = true;
    this.play('end', volume);
  }
}

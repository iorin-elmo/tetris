import { expect, it, vi } from 'vitest';
import { GameAudio, operationCues, clearCues } from './game-audio';
import type { LockEvent } from '../../../../packages/engine/src/index';
const lock: LockEvent = {
  type: 'lock',
  piece: 'T',
  lines: 2,
  spin: 'full',
  perfectClear: false,
  ren: 2,
  b2b: true,
  generated: 6,
  attack: 6,
  cancelled: 0,
  inserted: 0,
};
it('does not double the landing impact when a hard drop also locks', () => {
  expect(operationCues([{ type: 'hardDrop' }, { type: 'touch' }, lock])).toEqual(['hardDrop']);
  expect(operationCues([{ type: 'touch' }])).toEqual(['touch']);
  expect(operationCues([lock])).toEqual(['lock']);
});
it('distinguishes T-spin/mini, Tetris, B2B, REN and perfect clear', () => {
  expect(clearCues(lock)).toEqual(['tSpin', 'b2b', 'ren']);
  expect(clearCues({ ...lock, spin: 'mini', ren: 0, b2b: false })).toEqual(['tSpinMini']);
  expect(clearCues({ ...lock, spin: 'none', lines: 4, ren: 0, b2b: false })).toEqual(['tetris']);
  expect(clearCues({ ...lock, perfectClear: true })).toContain('perfectClear');
});
it('keeps replayed operations, duplicate clear events and repeated match-end messages silent', () => {
  const play = vi.fn(),
    audio = new GameAudio(play);
  audio.operations(1, [{ type: 'move' }], 0.25);
  audio.operations(1, [{ type: 'move' }], 0.25);
  audio.operations(0, [{ type: 'move' }], 0.25);
  audio.clear(10, lock, 0.25);
  audio.clear(10, lock, 0.25);
  audio.end(0.25);
  audio.end(0.25);
  expect(play.mock.calls.map((c) => c[0])).toEqual(['move', 'tSpin', 'b2b', 'ren', 'end']);
});

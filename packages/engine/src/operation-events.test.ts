import { expect, it } from 'vitest';
import { createGame, step } from './index';
import { PROJECT_DEFAULT as rules } from '../../rulesets/src/index';

it('emits one move for successful instant ARR and stays quiet against a wall', () => {
  const r = { ...rules, dasMs: 0, arrMs: 0 };
  const moved = step(createGame(1), { left: true }, r);
  expect(moved.events.filter((e) => e.type === 'move')).toHaveLength(1);
  expect(step(moved.state, { left: true }, r).events).not.toContainEqual({ type: 'move' });
});
it('separates first ground contact from locking and does not repeat contact every tick', () => {
  const state = createGame(1);
  state.active = { kind: 'O', rotation: 0, x: 3, y: 37 };
  const r = { ...rules, gravityTicks: 1, lockDelayTicks: 3 };
  const landing = step(state, {}, r);
  expect(landing.events).toContainEqual({ type: 'touch' });
  expect(landing.events.some((e) => e.type === 'lock')).toBe(false);
  const grounded = step(landing.state, {}, r);
  expect(grounded.events).not.toContainEqual({ type: 'touch' });
  expect(step(grounded.state, {}, r).events.some((e) => e.type === 'lock')).toBe(true);
});
it('emits drop feedback only when a soft drop moves, and hard drop even at zero distance', () => {
  const state = createGame(1);
  state.active = { kind: 'O', rotation: 0, x: 3, y: 37 };
  const r = { ...rules, gravityTicks: 1 };
  const soft = step(state, { soft: true }, r);
  expect(soft.events).toContainEqual({ type: 'softDrop' });
  expect(step(soft.state, { soft: true }, r).events).not.toContainEqual({ type: 'softDrop' });
  expect(step(soft.state, { hard: true }, r).events).toContainEqual({ type: 'hardDrop' });
});
it('marks a successful T-spin rotation distinctly from an ordinary turn', () => {
  const state = createGame(1);
  state.active = { kind: 'T', x: 3, y: 37, rotation: 3 };
  for (const [x, y] of [
    [3, 37],
    [5, 37],
    [3, 39],
  ])
    state.board[y * 10 + x] = 8;
  expect(step(state, { cw: true }, rules).events).toContainEqual({ type: 'rotate', spin: 'full' });
});

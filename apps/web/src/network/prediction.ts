import { step, type GameState, type GameEvent, type Input } from '../../../../packages/engine/src/index';
import type { MatchFrame, InputFrame } from '../../../../packages/protocol/src/index';

// Keep the prediction inside the server's allowed future-input window, even
// after a suspended tab or a clock correction. Input delay is included in this.
export const MAX_PREDICTION_TICKS = 24;
export interface PredictedEffects {
  tick: number;
  events: GameEvent[];
}

export class Prediction {
  inputs: InputFrame[] = [];
  outbound: InputFrame[] = [];
  nextSeq = 0;
  frame: MatchFrame | null = null;
  state: GameState | null = null;
  private koTick: number | null = null;
  private predictedDead = false;
  private effectTick = -1;
  private emittedInputs = new Map<number, Set<GameEvent['type']>>();
  private emittedLocks = new Set<number>();

  get alive() {
    return !!this.frame?.self?.alive && this.koTick === null;
  }

  clear() {
    this.inputs = [];
    this.outbound = [];
  }

  reconcile(frame: MatchFrame, targetTick: number, reset = false, effects?: PredictedEffects[]): boolean {
    const differentMatch = this.frame?.matchId !== frame.matchId;
    if (!differentMatch && !reset && this.frame && frame.tick < this.frame.tick) return false;
    if (differentMatch || reset) {
      this.clear();
      this.nextSeq = (frame.receivedSeq ?? frame.ackSeq) + 1;
      if (differentMatch) this.koTick = null;
      this.effectTick = targetTick;
      this.emittedInputs.clear();
      this.emittedLocks.clear();
    }
    // A snapshot may acknowledge an input between display frames. Recover
    // its operation from the old schedule before replacing that state.
    if (
      !reset &&
      !differentMatch &&
      effects &&
      this.frame &&
      frame.ackSeq > this.frame.ackSeq &&
      frame.tick > this.effectTick &&
      frame.tick - this.frame.tick <= MAX_PREDICTION_TICKS
    ) {
      this.predict(frame.tick, effects, frame.ackSeq);
    }
    this.effectTick = Math.max(this.effectTick, frame.tick);
    this.frame = frame;
    this.inputs = this.inputs.filter((f) => f.seq > frame.ackSeq);
    if (!frame.self?.alive) this.clear();
    this.predict(targetTick);
    return true;
  }

  queue(tick: number, input: Input): PredictedEffects[] {
    if (!this.alive || !this.frame) return [];
    if (tick <= this.frame.tick || tick > this.frame.tick + MAX_PREDICTION_TICKS) return [];
    // A speculative top-out must not show KO, resurrect, or keep issuing drops.
    // Neutral frames still reach the authority while its result is pending.
    const frame = { tick, seq: this.nextSeq++, input: this.predictedDead ? {} : input };
    this.inputs.push(frame);
    this.outbound.push(frame);
    const effects: PredictedEffects[] = [];
    this.predict(tick, effects);
    this.effectTick = Math.max(this.effectTick, tick);
    return effects;
  }

  confirmKO(tick: number) {
    this.koTick = tick;
    this.clear();
    if (this.state) this.state = { ...this.state, alive: false, active: null };
  }

  private predict(targetTick: number, effects?: PredictedEffects[], acknowledgedThrough?: number) {
    const frame = this.frame;
    if (!frame?.self) {
      this.state = null;
      return;
    }
    if (!frame.self.alive || this.koTick !== null) {
      this.state = { ...frame.self, alive: false };
      return;
    }
    const received = frame.receivedSeq ?? frame.ackSeq;
    const scheduled = (frame.pendingInputs ?? []).map((f) => ({ ...f }));
    let lastTick = scheduled.at(-1)?.tick ?? frame.tick;
    for (const f of this.inputs) {
      if (f.seq <= received) continue;
      lastTick = Math.max(lastTick + 1, f.tick, frame.tick + 1);
      scheduled.push({ ...f, tick: lastTick });
    }
    let state = frame.self;
    let lastAlive = state;
    let held: Input = frame.heldInput ?? { left: state.horizontal.left, right: state.horizontal.right };
    let index = 0;
    const end = Math.min(Math.max(frame.tick, targetTick), frame.tick + MAX_PREDICTION_TICKS);
    const rules = frame.selfRules ?? frame.rules;
    this.predictedDead = false;
    // Run every tick, including gaps without input. Garbage arrival is measured
    // in these ticks, not in the number of unacknowledged input frames.
    for (let tick = frame.tick + 1; tick <= end; tick++) {
      const next = scheduled[index]?.tick <= tick ? scheduled[index++] : undefined;
      const input = next?.input ?? held;
      if (next) held = { left: input.left, right: input.right, soft: input.soft };
      const output = step(state, input, rules),
        result = output.state;
      if (
        effects &&
        tick > this.effectTick &&
        output.events.length &&
        (acknowledgedThrough === undefined || (next && next.seq <= acknowledgedThrough))
      ) {
        const seen = next ? (this.emittedInputs.get(next.seq) ?? new Set<GameEvent['type']>()) : null;
        const events = output.events.filter((event) => {
          if (event.type === 'lock') {
            if (this.emittedLocks.has(result.stats.placements)) return false;
            this.emittedLocks.add(result.stats.placements);
          }
          if (seen && ['move', 'rotate', 'hold', 'hardDrop', 'softDrop'].includes(event.type)) {
            if (seen.has(event.type)) return false;
            seen.add(event.type);
          }
          return true;
        });
        if (next && seen) this.emittedInputs.set(next.seq, seen);
        if (this.emittedInputs.size > 256) this.emittedInputs.delete(this.emittedInputs.keys().next().value!);
        if (this.emittedLocks.size > 256) this.emittedLocks.delete(this.emittedLocks.values().next().value!);
        if (events.length) effects.push({ tick, events });
      }
      if (!result.alive) {
        this.predictedDead = true;
        break;
      }
      lastAlive = state = result;
    }
    this.state = lastAlive;
  }
}

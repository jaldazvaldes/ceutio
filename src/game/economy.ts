import { MAX_REPAIR_QUEUE } from './config';
import { getDistrictBonusMultiplier } from './districts';
import { deterministicId } from './rng';
import type {
  Business,
  GameEvent,
  GameState,
  RepairFailureReason,
  RepairJob,
  RepairResult,
} from './types';

const REPAIR_CHUNK = 25;
const REPAIR_COST_PER_POINT = 2.4;
const REPAIR_BASE_DURATION = 2;
const REPAIR_SECONDS_PER_POINT = 0.12;

export function calculateUrbanIntegrity(businesses: readonly Business[]): number {
  if (businesses.length === 0) {
    return 0;
  }
  const condition = businesses.reduce((total, business) => total + business.condition, 0);
  return Math.max(0, Math.min(100, condition / businesses.length));
}

export function calculateIncomePerSecond(businesses: readonly Business[]): number {
  const baseIncome = businesses.reduce(
    (total, business) => total + business.baseIncomePerSecond * (business.condition / 100),
    0,
  );
  return baseIncome * getDistrictBonusMultiplier(businesses, 'income');
}

function repairFailure(state: GameState, reason: RepairFailureReason): RepairResult {
  const event: GameEvent = { type: 'command-rejected', command: 'queue-repair', reason };
  return { ok: false, state, reason, events: [event] };
}

export function queueRepair(state: GameState, businessId: string): RepairResult {
  if (state.status === 'lost') {
    return repairFailure(state, 'game-over');
  }
  const business = state.businesses.find((candidate) => candidate.id === businessId);
  if (business === undefined) {
    return repairFailure(state, 'business-not-found');
  }
  if (business.condition >= 100) {
    return repairFailure(state, 'business-undamaged');
  }
  if (state.repairQueue.some((job) => job.businessId === businessId)) {
    return repairFailure(state, 'already-queued');
  }
  if (state.repairQueue.length >= MAX_REPAIR_QUEUE) {
    return repairFailure(state, 'repair-queue-full');
  }

  const conditionToRestore = Math.min(REPAIR_CHUNK, 100 - business.condition);
  const cost = Math.ceil(conditionToRestore * REPAIR_COST_PER_POINT);
  if (state.credits < cost) {
    return repairFailure(state, 'insufficient-credits');
  }
  const totalDuration = REPAIR_BASE_DURATION + conditionToRestore * REPAIR_SECONDS_PER_POINT;
  const job: RepairJob = {
    id: deterministicId('repair', state.seed, state.nextEntityId),
    businessId,
    conditionToRestore,
    totalDuration,
    remainingDuration: totalDuration,
    cost,
  };
  const nextState: GameState = {
    ...state,
    nextEntityId: state.nextEntityId + 1,
    credits: state.credits - cost,
    repairQueue: [...state.repairQueue, job],
  };
  const event: GameEvent = { type: 'repair-queued', job };
  return { ok: true, state: nextState, job, events: [event] };
}

export interface EconomyStep {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

export function advanceEconomy(state: GameState, delta: number): EconomyStep {
  const income = calculateIncomePerSecond(state.businesses) * delta;
  let businesses = state.businesses;
  let queue = [...state.repairQueue];
  const events: GameEvent[] = [];
  let timeRemaining = delta;

  while (queue.length > 0 && timeRemaining > 0) {
    const active = queue[0];
    if (active === undefined) {
      break;
    }
    if (timeRemaining + Number.EPSILON < active.remainingDuration) {
      queue[0] = { ...active, remainingDuration: active.remainingDuration - timeRemaining };
      break;
    }

    timeRemaining -= active.remainingDuration;
    const business = businesses.find((candidate) => candidate.id === active.businessId);
    let restored = 0;
    if (business !== undefined) {
      restored = Math.min(active.conditionToRestore, 100 - business.condition);
      businesses = businesses.map((candidate) =>
        candidate.id === business.id
          ? { ...candidate, condition: Math.min(100, candidate.condition + restored) }
          : candidate,
      );
    }
    queue = queue.slice(1);
    events.push({
      type: 'repair-completed',
      jobId: active.id,
      businessId: active.businessId,
      amount: restored,
    });
  }

  return {
    state: {
      ...state,
      credits: state.credits + income,
      businesses,
      repairQueue: queue,
      urbanIntegrity: calculateUrbanIntegrity(businesses),
    },
    events,
  };
}

import { DEFENSE_CONFIG } from './config';
import { previewNextWave, type WavePreview } from './waves';
import type { DefenseType, GameEvent, GameState } from './types';

export type DefenseRole = 'rapid-response' | 'anti-armour' | 'area-denial' | 'control';

export const DEFENSE_ROLES: Readonly<Record<DefenseType, DefenseRole>> = {
  vigia: 'rapid-response',
  bastion: 'anti-armour',
  alboran: 'area-denial',
  nexo: 'control',
};

export interface DefenseTelemetry {
  readonly type: DefenseType;
  readonly role: DefenseRole;
  readonly count: number;
  readonly damagePerSecond: number;
  readonly armorPierce: number;
  readonly splashRadius: number;
  readonly slowDuration: number;
}

export interface StepTelemetry {
  readonly shots: number;
  readonly targetedEnemies: number;
  readonly defeated: number;
  readonly rewards: number;
  readonly infiltrations: number;
  readonly businessDamage: number;
  readonly abilitiesUsed: number;
  readonly rejectedCommands: number;
}

export interface CombatTelemetry {
  readonly wave: number;
  readonly activeEnemies: number;
  readonly urbanIntegrity: number;
  readonly credits: number;
  readonly defenses: readonly DefenseTelemetry[];
  readonly nextWave: WavePreview;
  readonly latestStep: StepTelemetry;
}

export interface MatchTelemetry {
  readonly steps: number;
  readonly shots: number;
  readonly defeated: number;
  readonly rewards: number;
  readonly infiltrations: number;
  readonly businessDamage: number;
  readonly abilitiesUsed: number;
  readonly rejectedCommands: number;
}

const EMPTY_STEP: StepTelemetry = {
  shots: 0,
  targetedEnemies: 0,
  defeated: 0,
  rewards: 0,
  infiltrations: 0,
  businessDamage: 0,
  abilitiesUsed: 0,
  rejectedCommands: 0,
};

export function summarizeStepEvents(events: readonly GameEvent[]): StepTelemetry {
  return events.reduce<StepTelemetry>((summary, event) => {
    if (event.type === 'defense-fired') {
      return {
        ...summary,
        shots: summary.shots + 1,
        targetedEnemies: summary.targetedEnemies + event.targetEnemyIds.length,
      };
    }
    if (event.type === 'enemy-defeated') {
      return { ...summary, defeated: summary.defeated + 1, rewards: summary.rewards + event.reward };
    }
    if (event.type === 'enemy-infiltrated') {
      return {
        ...summary,
        infiltrations: summary.infiltrations + 1,
        businessDamage: summary.businessDamage + event.damage,
      };
    }
    if (event.type === 'ability-activated') {
      return { ...summary, abilitiesUsed: summary.abilitiesUsed + 1 };
    }
    if (event.type === 'command-rejected') {
      return { ...summary, rejectedCommands: summary.rejectedCommands + 1 };
    }
    return summary;
  }, EMPTY_STEP);
}

/** Pure, serializable state/event reading for a local HUD, debug panel or export. */
export function deriveCombatTelemetry(
  state: GameState,
  events: readonly GameEvent[] = [],
): CombatTelemetry {
  const defenses = (Object.keys(DEFENSE_CONFIG) as DefenseType[]).map((type) => {
    const placed = state.defenses.filter((defense) => defense.type === type);
    const aggregate = placed.reduce(
      (value, defense) => {
        const stats = DEFENSE_CONFIG[type].levels[defense.level];
        return {
          damagePerSecond: value.damagePerSecond + stats.damage / stats.cooldown,
          armorPierce: Math.max(value.armorPierce, stats.armorPierce),
          splashRadius: Math.max(value.splashRadius, stats.splashRadius),
          slowDuration: Math.max(value.slowDuration, stats.slowDuration),
        };
      },
      { damagePerSecond: 0, armorPierce: 0, splashRadius: 0, slowDuration: 0 },
    );
    return { type, role: DEFENSE_ROLES[type], count: placed.length, ...aggregate };
  });
  return {
    wave: state.wave.number,
    activeEnemies: state.enemies.length,
    urbanIntegrity: state.urbanIntegrity,
    credits: state.credits,
    defenses,
    nextWave: previewNextWave(state),
    latestStep: summarizeStepEvents(events),
  };
}

export function createMatchTelemetry(): MatchTelemetry {
  return { steps: 0, shots: 0, defeated: 0, rewards: 0, infiltrations: 0, businessDamage: 0, abilitiesUsed: 0, rejectedCommands: 0 };
}

/** Immutable reducer: callers choose whether and where to persist the result. */
export function recordMatchTelemetry(
  telemetry: MatchTelemetry,
  events: readonly GameEvent[],
): MatchTelemetry {
  const step = summarizeStepEvents(events);
  return {
    steps: telemetry.steps + 1,
    shots: telemetry.shots + step.shots,
    defeated: telemetry.defeated + step.defeated,
    rewards: telemetry.rewards + step.rewards,
    infiltrations: telemetry.infiltrations + step.infiltrations,
    businessDamage: telemetry.businessDamage + step.businessDamage,
    abilitiesUsed: telemetry.abilitiesUsed + step.abilitiesUsed,
    rejectedCommands: telemetry.rejectedCommands + step.rejectedCommands,
  };
}

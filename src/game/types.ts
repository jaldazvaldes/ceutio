export const GRID_WIDTH = 32;
export const GRID_HEIGHT = 20;

export type LaneId = 'poniente' | 'norte' | 'sur';
export type DefenseType = 'vigia' | 'bastion' | 'alboran' | 'nexo';
export type DefenseLevel = 1 | 2 | 3;
export type EnemyArchetype =
  | 'explorador'
  | 'asalto'
  | 'blindado'
  | 'saboteador'
  | 'dron'
  | 'ingeniero'
  | 'comandante';
export type AbilitySlot = 'Q' | 'W' | 'E';
export type GameStatus = 'running' | 'lost';
export type WavePhase = 'rest' | 'wave';
export type DistrictStatus = 'active' | 'degraded' | 'fallen';
export type DistrictBonusKind = 'income' | 'ability-cooldown' | 'defense-damage';

export interface Cell {
  readonly x: number;
  readonly y: number;
}

export interface WorldPoint {
  readonly x: number;
  readonly y: number;
}

export interface LaneDefinition {
  readonly id: LaneId;
  readonly spawn: Cell;
  readonly goal: Cell;
  readonly businessIds: readonly string[];
  readonly active: boolean;
}

export type LaneRoutes = Readonly<Record<LaneId, readonly Cell[]>>;

export interface RouteCache {
  readonly revision: number;
  readonly routes: LaneRoutes;
}

export interface Defense {
  readonly id: string;
  readonly type: DefenseType;
  readonly cell: Cell;
  readonly level: DefenseLevel;
  readonly cooldownRemaining: number;
}

export interface Enemy {
  readonly id: string;
  readonly archetype: EnemyArchetype;
  readonly laneId: LaneId;
  readonly wave: number;
  readonly health: number;
  readonly maxHealth: number;
  readonly speed: number;
  readonly businessDamage: number;
  readonly reward: number;
  readonly routeIndex: number;
  readonly routeProgress: number;
  readonly position: WorldPoint;
  readonly stunRemaining: number;
  readonly slowRemaining: number;
}

export interface Business {
  readonly id: string;
  readonly name: string;
  readonly cell: Cell;
  readonly laneId: LaneId;
  readonly condition: number;
  readonly baseIncomePerSecond: number;
}

export interface DistrictState {
  readonly laneId: LaneId;
  readonly name: string;
  readonly condition: number;
  readonly status: DistrictStatus;
  readonly bonusKind: DistrictBonusKind;
  readonly multiplier: number;
}

export interface RepairJob {
  readonly id: string;
  readonly businessId: string;
  readonly conditionToRestore: number;
  readonly totalDuration: number;
  readonly remainingDuration: number;
  readonly cost: number;
}

export interface WaveState {
  readonly phase: WavePhase;
  /** Current wave, or the most recently completed wave during rest. */
  readonly number: number;
  readonly restRemaining: number;
  readonly spawnRemaining: number;
  readonly spawnCooldown: number;
  readonly spawnedCount: number;
}

export interface AbilityCooldowns {
  readonly Q: number;
  readonly W: number;
  readonly E: number;
}

export interface LaneBarriers {
  readonly poniente: number;
  readonly norte: number;
  readonly sur: number;
}

export interface GameState {
  readonly version: 1;
  readonly seed: number;
  readonly rngState: number;
  readonly nextEntityId: number;
  readonly tick: number;
  readonly elapsed: number;
  readonly status: GameStatus;
  readonly grid: {
    readonly width: typeof GRID_WIDTH;
    readonly height: typeof GRID_HEIGHT;
  };
  readonly lanes: readonly LaneDefinition[];
  readonly routeCache: RouteCache;
  readonly defenses: readonly Defense[];
  readonly enemies: readonly Enemy[];
  readonly businesses: readonly Business[];
  readonly repairQueue: readonly RepairJob[];
  readonly wave: WaveState;
  readonly abilityCooldowns: AbilityCooldowns;
  readonly barriers: LaneBarriers;
  readonly credits: number;
  readonly score: number;
  /** Aggregate condition across all six businesses, normalized to 0-100. */
  readonly urbanIntegrity: number;
}

export type GameCommand =
  | {
      readonly type: 'place-defense';
      readonly cell: Cell;
      readonly defenseType: DefenseType;
    }
  | { readonly type: 'upgrade-defense'; readonly defenseId: string }
  | { readonly type: 'sell-defense'; readonly defenseId: string }
  | { readonly type: 'queue-repair'; readonly businessId: string }
  | {
      readonly type: 'activate-ability';
      readonly slot: 'Q';
      readonly target: Cell;
    }
  | {
      readonly type: 'activate-ability';
      readonly slot: 'W';
      readonly laneId: LaneId;
    }
  | {
      readonly type: 'activate-ability';
      readonly slot: 'E';
      readonly businessId: string;
    };

export interface GameInput {
  readonly commands: readonly GameCommand[];
}

export type PlacementFailureReason =
  | 'game-over'
  | 'invalid-cell'
  | 'reserved-cell'
  | 'occupied'
  | 'enemy-occupies-cell'
  | 'insufficient-credits'
  | 'blocks-route';

export type UpgradeFailureReason =
  | 'game-over'
  | 'defense-not-found'
  | 'maximum-level'
  | 'insufficient-credits';

export type SellFailureReason = 'game-over' | 'defense-not-found';

export type RepairFailureReason =
  | 'game-over'
  | 'business-not-found'
  | 'business-undamaged'
  | 'already-queued'
  | 'repair-queue-full'
  | 'insufficient-credits';

export type AbilityFailureReason =
  | 'game-over'
  | 'ability-on-cooldown'
  | 'invalid-target'
  | 'business-not-found'
  | 'business-undamaged';

export interface PlacementSuccess {
  readonly ok: true;
  readonly state: GameState;
  readonly defense: Defense;
  readonly events: readonly GameEvent[];
}

export interface PlacementFailure {
  readonly ok: false;
  readonly state: GameState;
  readonly reason: PlacementFailureReason;
  readonly events: readonly GameEvent[];
}

export type PlacementResult = PlacementSuccess | PlacementFailure;

export interface UpgradeSuccess {
  readonly ok: true;
  readonly state: GameState;
  readonly defense: Defense;
  readonly events: readonly GameEvent[];
}

export interface UpgradeFailure {
  readonly ok: false;
  readonly state: GameState;
  readonly reason: UpgradeFailureReason;
  readonly events: readonly GameEvent[];
}

export type UpgradeResult = UpgradeSuccess | UpgradeFailure;

export interface SellSuccess {
  readonly ok: true;
  readonly state: GameState;
  readonly soldDefenseId: string;
  readonly refund: number;
  readonly events: readonly GameEvent[];
}

export interface SellFailure {
  readonly ok: false;
  readonly state: GameState;
  readonly reason: SellFailureReason;
  readonly events: readonly GameEvent[];
}

export type SellResult = SellSuccess | SellFailure;

export interface RepairSuccess {
  readonly ok: true;
  readonly state: GameState;
  readonly job: RepairJob;
  readonly events: readonly GameEvent[];
}

export interface RepairFailure {
  readonly ok: false;
  readonly state: GameState;
  readonly reason: RepairFailureReason;
  readonly events: readonly GameEvent[];
}

export type RepairResult = RepairSuccess | RepairFailure;

export type CommandFailureReason =
  | PlacementFailureReason
  | UpgradeFailureReason
  | SellFailureReason
  | RepairFailureReason
  | AbilityFailureReason;

export type GameEvent =
  | {
      readonly type: 'command-rejected';
      readonly command: GameCommand['type'];
      readonly reason: CommandFailureReason;
    }
  | { readonly type: 'defense-placed'; readonly defense: Defense }
  | { readonly type: 'defense-upgraded'; readonly defense: Defense; readonly cost: number }
  | {
      readonly type: 'defense-sold';
      readonly defenseId: string;
      readonly cell: Cell;
      readonly refund: number;
    }
  | {
      readonly type: 'defense-fired';
      readonly defenseId: string;
      readonly targetEnemyIds: readonly string[];
      readonly damage: number;
    }
  | {
      readonly type: 'enemy-spawned';
      readonly enemyId: string;
      readonly archetype: EnemyArchetype;
      readonly laneId: LaneId;
    }
  | {
      readonly type: 'enemy-defeated';
      readonly enemyId: string;
      readonly reward: number;
      readonly score: number;
    }
  | {
      readonly type: 'enemy-infiltrated';
      readonly enemyId: string;
      readonly laneId: LaneId;
      readonly businessId: string;
      readonly damage: number;
    }
  | {
      readonly type: 'barrier-intercepted';
      readonly enemyId: string;
      readonly laneId: LaneId;
    }
  | { readonly type: 'wave-started'; readonly wave: number; readonly enemyCount: number }
  | { readonly type: 'wave-completed'; readonly wave: number }
  | { readonly type: 'repair-queued'; readonly job: RepairJob }
  | {
      readonly type: 'repair-completed';
      readonly jobId: string;
      readonly businessId: string;
      readonly amount: number;
    }
  | {
      readonly type: 'business-damaged';
      readonly businessId: string;
      readonly amount: number;
      readonly condition: number;
    }
  | {
      readonly type: 'ability-activated';
      readonly slot: AbilitySlot;
      readonly affectedIds: readonly string[];
    }
  | { readonly type: 'game-lost'; readonly wave: number; readonly score: number };

export interface StepResult {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

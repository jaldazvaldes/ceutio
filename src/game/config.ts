import type {
  Business,
  DefenseLevel,
  DefenseType,
  EnemyArchetype,
  LaneDefinition,
  LaneId,
} from './types';

export const INITIAL_CREDITS = 500;
export const REST_DURATION = 7;
export const MAX_ENEMIES_PER_WAVE = 120;
export const MAX_REPAIR_QUEUE = 3;
export const SELL_REFUND_RATIO = 0.7;

export const LANES: readonly LaneDefinition[] = [
  {
    id: 'poniente',
    spawn: { x: 0, y: 5 },
    goal: { x: 29, y: 5 },
    businessIds: ['business-poniente-1', 'business-poniente-2'],
    active: true,
  },
  {
    id: 'norte',
    spawn: { x: 11, y: 0 },
    goal: { x: 25, y: 10 },
    businessIds: ['business-norte-1', 'business-norte-2'],
    active: true,
  },
  {
    id: 'sur',
    spawn: { x: 11, y: 19 },
    goal: { x: 25, y: 15 },
    businessIds: ['business-sur-1', 'business-sur-2'],
    active: true,
  },
] as const;

export const LANE_IDS: readonly LaneId[] = ['poniente', 'norte', 'sur'];

export const INITIAL_BUSINESSES: readonly Business[] = [
  {
    id: 'business-poniente-1',
    name: 'Mercado del Estrecho',
    cell: { x: 30, y: 3 },
    laneId: 'poniente',
    condition: 100,
    baseIncomePerSecond: 5,
  },
  {
    id: 'business-poniente-2',
    name: 'Taller Bahía',
    cell: { x: 30, y: 7 },
    laneId: 'poniente',
    condition: 100,
    baseIncomePerSecond: 6,
  },
  {
    id: 'business-norte-1',
    name: 'Cooperativa Miramar',
    cell: { x: 27, y: 9 },
    laneId: 'norte',
    condition: 100,
    baseIncomePerSecond: 4,
  },
  {
    id: 'business-norte-2',
    name: 'Laboratorio Levante',
    cell: { x: 28, y: 11 },
    laneId: 'norte',
    condition: 100,
    baseIncomePerSecond: 7,
  },
  {
    id: 'business-sur-1',
    name: 'Astillero Hércules',
    cell: { x: 27, y: 14 },
    laneId: 'sur',
    condition: 100,
    baseIncomePerSecond: 8,
  },
  {
    id: 'business-sur-2',
    name: 'Vivero del Foso',
    cell: { x: 28, y: 17 },
    laneId: 'sur',
    condition: 100,
    baseIncomePerSecond: 5,
  },
] as const;

export interface DefenseLevelStats {
  readonly damage: number;
  readonly range: number;
  readonly cooldown: number;
  readonly splashRadius: number;
  readonly slowDuration: number;
  /** Reduces target armour before damage is applied; BastiÃ³n is the anti-armour role. */
  readonly armorPierce: number;
  readonly upgradeCost: number | null;
}

export interface DefenseConfig {
  readonly placementCost: number;
  readonly levels: Readonly<Record<DefenseLevel, DefenseLevelStats>>;
}

export const DEFENSE_CONFIG: Readonly<Record<DefenseType, DefenseConfig>> = {
  vigia: {
    placementCost: 70,
    levels: {
      1: { damage: 11, range: 4.75, cooldown: 0.42, splashRadius: 0, slowDuration: 0, armorPierce: 0, upgradeCost: 65 },
      2: { damage: 16, range: 5.25, cooldown: 0.36, splashRadius: 0, slowDuration: 0, armorPierce: 0, upgradeCost: 95 },
      3: { damage: 23, range: 5.75, cooldown: 0.3, splashRadius: 0, slowDuration: 0, armorPierce: 0, upgradeCost: null },
    },
  },
  bastion: {
    placementCost: 110,
    levels: {
      1: { damage: 46, range: 4.1, cooldown: 1.5, splashRadius: 0, slowDuration: 0, armorPierce: 0.35, upgradeCost: 90 },
      2: { damage: 72, range: 4.5, cooldown: 1.32, splashRadius: 0, slowDuration: 0, armorPierce: 0.4, upgradeCost: 135 },
      3: { damage: 108, range: 4.9, cooldown: 1.12, splashRadius: 0, slowDuration: 0, armorPierce: 0.45, upgradeCost: null },
    },
  },
  alboran: {
    placementCost: 140,
    levels: {
      1: { damage: 23, range: 3.9, cooldown: 1.1, splashRadius: 1.45, slowDuration: 0, armorPierce: 0, upgradeCost: 115 },
      2: { damage: 35, range: 4.3, cooldown: 0.96, splashRadius: 1.75, slowDuration: 0, armorPierce: 0, upgradeCost: 155 },
      3: { damage: 52, range: 4.7, cooldown: 0.82, splashRadius: 2.15, slowDuration: 0, armorPierce: 0, upgradeCost: null },
    },
  },
  nexo: {
    placementCost: 125,
    levels: {
      1: { damage: 7, range: 4.5, cooldown: 0.72, splashRadius: 0, slowDuration: 1.5, armorPierce: 0, upgradeCost: 100 },
      2: { damage: 11, range: 5.05, cooldown: 0.62, splashRadius: 0, slowDuration: 2, armorPierce: 0, upgradeCost: 140 },
      3: { damage: 17, range: 5.5, cooldown: 0.52, splashRadius: 0, slowDuration: 2.6, armorPierce: 0, upgradeCost: null },
    },
  },
};

export interface EnemyConfig {
  readonly health: number;
  readonly speed: number;
  readonly businessDamage: number;
  readonly reward: number;
  readonly armor: number;
  readonly regenerationPerSecond: number;
  readonly score: number;
}

export const ENEMY_CONFIG: Readonly<Record<EnemyArchetype, EnemyConfig>> = {
  explorador: {
    health: 42,
    speed: 2.2,
    businessDamage: 7,
    reward: 10,
    armor: 0,
    regenerationPerSecond: 0,
    score: 12,
  },
  asalto: {
    health: 78,
    speed: 1.35,
    businessDamage: 10,
    reward: 14,
    armor: 0.05,
    regenerationPerSecond: 0,
    score: 18,
  },
  blindado: {
    health: 175,
    speed: 0.78,
    businessDamage: 16,
    reward: 24,
    armor: 0.32,
    regenerationPerSecond: 0,
    score: 34,
  },
  saboteador: {
    health: 82,
    speed: 1.55,
    businessDamage: 24,
    reward: 22,
    armor: 0,
    regenerationPerSecond: 0,
    score: 30,
  },
  dron: {
    health: 58,
    speed: 2.65,
    businessDamage: 8,
    reward: 18,
    armor: 0.12,
    regenerationPerSecond: 0,
    score: 25,
  },
  ingeniero: {
    health: 120,
    speed: 1.05,
    businessDamage: 12,
    reward: 25,
    armor: 0.08,
    regenerationPerSecond: 3.5,
    score: 32,
  },
  comandante: {
    health: 620,
    speed: 0.72,
    businessDamage: 38,
    reward: 100,
    armor: 0.24,
    regenerationPerSecond: 2,
    score: 180,
  },
};

export const ABILITY_COOLDOWN = {
  Q: 12,
  W: 16,
  E: 20,
} as const;

export const EMP_RADIUS = 6;
export const EMP_DAMAGE = 28;
export const EMP_STUN_DURATION = 2.25;
export const BARRIER_DURATION = 8;
export const EMERGENCY_REPAIR_AMOUNT = 30;

export function getLane(laneId: LaneId): LaneDefinition {
  const lane = LANES.find((candidate) => candidate.id === laneId);
  if (lane === undefined) {
    throw new Error(`Unknown lane: ${String(laneId)}`);
  }
  return lane;
}

export function getDefenseInvestedCost(type: DefenseType, level: DefenseLevel): number {
  const config = DEFENSE_CONFIG[type];
  let total = config.placementCost;
  if (level >= 2) {
    total += config.levels[1].upgradeCost ?? 0;
  }
  if (level >= 3) {
    total += config.levels[2].upgradeCost ?? 0;
  }
  return total;
}

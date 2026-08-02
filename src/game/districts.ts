import type { Business, DistrictBonusKind, DistrictState, LaneId } from './types';

const ACTIVE_CONDITION_THRESHOLD = 70;

interface DistrictDefinition {
  readonly laneId: LaneId;
  readonly name: string;
  readonly bonusKind: DistrictBonusKind;
  readonly activeMultiplier: number;
  readonly degradedMultiplier: number;
}

export const DISTRICT_DEFINITIONS: Readonly<Record<LaneId, DistrictDefinition>> = {
  poniente: {
    laneId: 'poniente',
    name: 'Distrito Poniente',
    bonusKind: 'income',
    activeMultiplier: 1.2,
    degradedMultiplier: 1.1,
  },
  norte: {
    laneId: 'norte',
    name: 'Distrito Miramar',
    bonusKind: 'ability-cooldown',
    activeMultiplier: 1.2,
    degradedMultiplier: 1.1,
  },
  sur: {
    laneId: 'sur',
    name: 'Distrito del Foso',
    bonusKind: 'defense-damage',
    activeMultiplier: 1.15,
    degradedMultiplier: 1.075,
  },
};

const LANE_ORDER: readonly LaneId[] = ['poniente', 'norte', 'sur'];

function aggregateCondition(businesses: readonly Business[], laneId: LaneId): number {
  const districtBusinesses = businesses.filter((business) => business.laneId === laneId);
  if (districtBusinesses.length === 0) {
    return 0;
  }
  return districtBusinesses.reduce((total, business) => total + business.condition, 0) /
    districtBusinesses.length;
}

export function getDistrictState(
  businesses: readonly Business[],
  laneId: LaneId,
): DistrictState {
  const definition = DISTRICT_DEFINITIONS[laneId];
  const condition = aggregateCondition(businesses, laneId);
  const status = condition <= 0
    ? 'fallen'
    : condition < ACTIVE_CONDITION_THRESHOLD
      ? 'degraded'
      : 'active';
  const multiplier = status === 'active'
    ? definition.activeMultiplier
    : status === 'degraded'
      ? definition.degradedMultiplier
      : 1;

  return {
    laneId,
    name: definition.name,
    condition,
    status,
    bonusKind: definition.bonusKind,
    multiplier,
  };
}

export function getDistrictStates(businesses: readonly Business[]): readonly DistrictState[] {
  return LANE_ORDER.map((laneId) => getDistrictState(businesses, laneId));
}

export function getDistrictBonusMultiplier(
  businesses: readonly Business[],
  bonusKind: DistrictBonusKind,
): number {
  const district = getDistrictStates(businesses).find((candidate) => candidate.bonusKind === bonusKind);
  return district?.multiplier ?? 1;
}

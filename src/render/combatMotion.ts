import type { DefenseType, EnemyArchetype } from '../game';
import type { Point2D } from './iso';
import type { ProjectileVisualType } from './drawPrimitives';

export interface ProjectileSample {
  readonly point: Point2D;
  readonly angle: number;
  readonly progress: number;
}

export interface EnemyMotionSample {
  readonly bob: number;
  readonly sway: number;
  readonly rotorPhase: number;
}

const PROJECTILE_BY_DEFENSE: Readonly<Record<DefenseType, ProjectileVisualType>> = {
  vigia: 'tracer',
  bastion: 'shell',
  alboran: 'plasma',
  nexo: 'arc',
};

const PROJECTILE_SPEED: Readonly<Record<ProjectileVisualType, number>> = {
  tracer: 1_050,
  shell: 470,
  plasma: 360,
  arc: 760,
};

const MOTION_BY_ENEMY: Readonly<Record<EnemyArchetype, { bob: number; sway: number }>> = {
  explorador: { bob: 1.8, sway: 0.055 },
  asalto: { bob: 1.2, sway: 0.035 },
  blindado: { bob: 0.35, sway: 0.012 },
  saboteador: { bob: 1.5, sway: 0.07 },
  dron: { bob: 3.4, sway: 0.025 },
  ingeniero: { bob: 0.8, sway: 0.025 },
  comandante: { bob: 0.65, sway: 0.015 },
};

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function projectileTypeForDefense(type: DefenseType): ProjectileVisualType {
  return PROJECTILE_BY_DEFENSE[type];
}

export function projectileDurationMs(
  type: ProjectileVisualType,
  from: Point2D,
  to: Point2D,
  reducedMotion = false,
): number {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const naturalDuration = (distance / PROJECTILE_SPEED[type]) * 1_000;
  const minimum = reducedMotion ? 55 : 90;
  const maximum = reducedMotion ? 110 : type === 'plasma' ? 460 : 340;
  return Math.min(maximum, Math.max(minimum, naturalDuration));
}

/** Samples a projectile without retaining renderer state or touching simulation time. */
export function sampleProjectile(
  from: Point2D,
  to: Point2D,
  progress: number,
  type: ProjectileVisualType,
  reducedMotion = false,
): ProjectileSample {
  const safeProgress = clamp01(progress);
  const eased = type === 'shell'
    ? 1 - (1 - safeProgress) ** 2
    : safeProgress;
  const baseX = from.x + (to.x - from.x) * eased;
  const baseY = from.y + (to.y - from.y) * eased;
  const arcHeight = type === 'shell' && !reducedMotion
    ? Math.min(34, Math.hypot(to.x - from.x, to.y - from.y) * 0.12)
    : 0;
  const lift = Math.sin(safeProgress * Math.PI) * arcHeight;
  const derivativeX = to.x - from.x;
  const derivativeY = to.y - from.y - Math.cos(safeProgress * Math.PI) * arcHeight * Math.PI;

  return {
    point: { x: baseX, y: baseY - lift },
    angle: Math.atan2(derivativeY, derivativeX),
    progress: safeProgress,
  };
}

/** Stable per-entity offset prevents a convoy from animating in lockstep. */
export function phaseOffsetFromId(id: string): number {
  let hash = 2_166_136_261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0) / 4_294_967_296;
}

export function sampleEnemyMotion(
  archetype: EnemyArchetype,
  phase: number,
  reducedMotion = false,
): EnemyMotionSample {
  const normalized = ((phase % 1) + 1) % 1;
  if (reducedMotion) {
    return { bob: 0, sway: 0, rotorPhase: 0 };
  }
  const profile = MOTION_BY_ENEMY[archetype];
  const cycle = normalized * Math.PI * 2;
  return {
    bob: -Math.abs(Math.sin(cycle)) * profile.bob,
    sway: Math.sin(cycle) * profile.sway,
    rotorPhase: normalized,
  };
}

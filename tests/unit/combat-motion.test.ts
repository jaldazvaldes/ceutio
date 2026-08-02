import { describe, expect, it } from 'vitest';

import {
  phaseOffsetFromId,
  projectileDurationMs,
  projectileTypeForDefense,
  sampleEnemyMotion,
  sampleProjectile,
} from '../../src/render/combatMotion';

describe('combat motion primitives', () => {
  it('maps each defense to a distinct projectile language', () => {
    expect([
      projectileTypeForDefense('vigia'),
      projectileTypeForDefense('bastion'),
      projectileTypeForDefense('alboran'),
      projectileTypeForDefense('nexo'),
    ]).toEqual(['tracer', 'shell', 'plasma', 'arc']);
  });

  it('clamps projectile samples and preserves exact endpoints', () => {
    const from = { x: 10, y: 20 };
    const to = { x: 110, y: 60 };
    expect(sampleProjectile(from, to, -1, 'shell').point).toEqual(from);
    expect(sampleProjectile(from, to, 2, 'shell').point).toEqual(to);
    expect(sampleProjectile(from, to, 0.5, 'shell').point.y).toBeLessThan(60);
    expect(sampleProjectile(from, to, 0.5, 'shell', true).point.y).toBeGreaterThanOrEqual(40);
  });

  it('shortens reduced-motion travel and gives entities stable, independent phases', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 300, y: 100 };
    expect(projectileDurationMs('plasma', from, to, true)).toBeLessThan(
      projectileDurationMs('plasma', from, to),
    );
    expect(phaseOffsetFromId('enemy-17')).toBe(phaseOffsetFromId('enemy-17'));
    expect(phaseOffsetFromId('enemy-17')).not.toBe(phaseOffsetFromId('enemy-18'));
    expect(sampleEnemyMotion('dron', 0.25, true)).toEqual({
      bob: 0,
      sway: 0,
      rotorPhase: 0,
    });
  });
});

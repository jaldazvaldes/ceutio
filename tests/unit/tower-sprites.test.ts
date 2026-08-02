import { describe, expect, it } from 'vitest';

import type { DefenseType } from '../../src/game';
import {
  TOWER_RASTER_ASSETS,
  getTowerSpritePose,
} from '../../src/render/towerSprites';

const DEFENSE_TYPES: readonly DefenseType[] = ['vigia', 'bastion', 'alboran', 'nexo'];

describe('tower raster renderer', () => {
  it('assigns every defense a unique, stable transparent asset', () => {
    const assets = DEFENSE_TYPES.map((type) => TOWER_RASTER_ASSETS[type]);
    expect(new Set(assets.map((asset) => asset.key)).size).toBe(4);
    expect(new Set(assets.map((asset) => asset.path)).size).toBe(4);
    expect(assets.map((asset) => asset.path)).toEqual([
      './assets/towers/ceutio-vigia-v2.png',
      './assets/towers/ceutio-bastion-v2.png',
      './assets/towers/ceutio-alboran-v2.png',
      './assets/towers/ceutio-nexo-v2.png',
    ]);
  });

  it('scales upgrades consistently while preserving each silhouette profile', () => {
    for (const type of DEFENSE_TYPES) {
      const level1 = getTowerSpritePose(type, { level: 1 });
      const level2 = getTowerSpritePose(type, { level: 2 });
      const level3 = getTowerSpritePose(type, { level: 3 });
      expect(level2.displaySize).toBeGreaterThan(level1.displaySize);
      expect(level3.displaySize).toBeGreaterThan(level2.displaySize);
      expect(level3.displaySize / level1.displaySize).toBeCloseTo(1.15, 5);
    }
  });

  it('faces the firing side and applies deterministic recoil', () => {
    const right = getTowerSpritePose('bastion', { aimAngle: 0, activity: 1 });
    const left = getTowerSpritePose('bastion', { aimAngle: Math.PI, activity: 1 });
    expect(right.flipX).toBe(false);
    expect(left.flipX).toBe(true);
    expect(right.offsetX).toBeLessThan(0);
    expect(left.offsetX).toBeGreaterThan(0);
    expect(getTowerSpritePose('bastion', { aimAngle: 0, activity: 1 })).toEqual(right);
  });

  it('removes recoil and lean under reduced motion without removing facing', () => {
    const staticPose = getTowerSpritePose('alboran', {
      aimAngle: Math.PI,
      activity: 1,
      reducedMotion: true,
    });
    expect(staticPose.flipX).toBe(true);
    expect(staticPose.offsetX).toBe(0);
    expect(staticPose.rotation).toBe(0);
    expect(staticPose.offsetY).toBe(TOWER_RASTER_ASSETS.alboran.baseOffsetY);
  });
});

import type Phaser from 'phaser';

import type { DefenseLevel, DefenseType } from '../game';
import type { Point2D } from './iso';
import {
  CEUTIO_COLORS,
  CEUTIO_SEMANTIC_COLORS,
  CEUTIO_TOWER_COLORS,
} from './theme';

type Graphics = Phaser.GameObjects.Graphics;

export interface TowerRasterAsset {
  readonly key: string;
  readonly path: string;
  /** Maximum rendered side in logical pixels before the level multiplier. */
  readonly displaySize: number;
  /** Aligns differently cropped sources to the center of an isometric cell. */
  readonly baseOffsetY: number;
}

export const TOWER_RASTER_ASSETS: Readonly<Record<DefenseType, TowerRasterAsset>> = {
  vigia: {
    key: 'ceutio-tower-vigia-v2',
    path: './assets/towers/ceutio-vigia-v2.png',
    displaySize: 57,
    baseOffsetY: 3,
  },
  bastion: {
    key: 'ceutio-tower-bastion-v2',
    path: './assets/towers/ceutio-bastion-v2.png',
    displaySize: 66,
    baseOffsetY: 4,
  },
  alboran: {
    key: 'ceutio-tower-alboran-v2',
    path: './assets/towers/ceutio-alboran-v2.png',
    displaySize: 62,
    baseOffsetY: 4,
  },
  nexo: {
    key: 'ceutio-tower-nexo-v2',
    path: './assets/towers/ceutio-nexo-v2.png',
    displaySize: 61,
    baseOffsetY: 3,
  },
};

export interface TowerSpritePoseOptions {
  readonly level?: DefenseLevel;
  readonly aimAngle?: number;
  /** Brief normalized 0-1 firing impulse. */
  readonly activity?: number;
  readonly reducedMotion?: boolean;
  readonly alpha?: number;
}

export interface TowerSpritePose {
  readonly displaySize: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly rotation: number;
  readonly flipX: boolean;
  readonly alpha: number;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

/**
 * Produces a renderer-only pose. It never touches simulation state or wall-clock
 * time, so a scene can reproduce the same pose from the same visual inputs.
 */
export function getTowerSpritePose(
  type: DefenseType,
  options: TowerSpritePoseOptions = {},
): TowerSpritePose {
  const asset = TOWER_RASTER_ASSETS[type];
  const level = clamp(options.level ?? 1, 1, 3);
  const activity = clamp(options.activity ?? 0, 0, 1);
  const heading = Number.isFinite(options.aimAngle) ? (options.aimAngle ?? 0) : 0;
  const hasHeading = options.aimAngle !== undefined && Number.isFinite(options.aimAngle);
  const kick = options.reducedMotion ? 0 : activity;
  const recoil = type === 'bastion' ? 3.2 : type === 'alboran' ? 2.4 : 1.8;
  const levelScale = 1 + (level - 1) * 0.075;

  return {
    displaySize: asset.displaySize * levelScale,
    offsetX: hasHeading ? -Math.cos(heading) * recoil * kick : 0,
    offsetY: asset.baseOffsetY + (hasHeading ? -Math.sin(heading) * recoil * kick * 0.55 : 0),
    // The art keeps its authored isometric projection. A restrained lean and
    // horizontal facing communicate target direction without rotating the base.
    rotation: options.reducedMotion || !hasHeading
      ? 0
      : clamp(Math.sin(heading) * 0.025, -0.025, 0.025),
    flipX: hasHeading && Math.cos(heading) < 0,
    alpha: clamp(options.alpha ?? 1, 0, 1),
  };
}

export interface TowerGroundingOptions {
  readonly level: DefenseLevel;
  readonly selected?: boolean;
  readonly alpha?: number;
  readonly pulse?: number;
  readonly reducedMotion?: boolean;
}

/** Soft contact shadow and placement ring rendered below the raster cutout. */
export function drawTowerShadow(
  graphics: Graphics,
  type: DefenseType,
  center: Point2D,
  options: TowerGroundingOptions,
): void {
  const alpha = clamp(options.alpha ?? 1, 0, 1);
  const accent = CEUTIO_TOWER_COLORS[type];

  graphics.fillStyle(CEUTIO_COLORS.shadow, alpha * 0.42);
  graphics.fillEllipse(center.x, center.y + 5, 32, 11);
  graphics.lineStyle(1, accent, alpha * 0.6);
  graphics.strokeEllipse(center.x, center.y + 1, 27, 13);
}

/** Team-color level pips and selection bracket rendered above the cutout. */
export function drawTowerMarker(
  graphics: Graphics,
  type: DefenseType,
  center: Point2D,
  options: TowerGroundingOptions,
): void {
  const alpha = clamp(options.alpha ?? 1, 0, 1);
  const accent = CEUTIO_TOWER_COLORS[type];
  const pulse = options.reducedMotion
    ? 0.5
    : ((options.pulse ?? 0) % 1 + 1) % 1;

  const safeLevel = Math.round(clamp(options.level, 1, 3));
  const gap = 5;
  const firstX = center.x - ((safeLevel - 1) * gap) / 2;
  graphics.fillStyle(accent, alpha);
  for (let index = 0; index < safeLevel; index += 1) {
    graphics.fillCircle(firstX + index * gap, center.y + 11, 1.45);
  }

  if (!options.selected) return;
  const selectionAlpha = alpha * (0.7 + pulse * 0.25);
  graphics.lineStyle(2, CEUTIO_SEMANTIC_COLORS.selection, selectionAlpha);
  graphics.strokeEllipse(center.x, center.y, 43, 22);
  graphics.lineStyle(1, CEUTIO_COLORS.chalk, selectionAlpha * 0.85);
  const corner = 6;
  const halfWidth = 24;
  const halfHeight = 15;
  graphics.lineBetween(center.x - halfWidth, center.y - halfHeight, center.x - halfWidth + corner, center.y - halfHeight);
  graphics.lineBetween(center.x - halfWidth, center.y - halfHeight, center.x - halfWidth, center.y - halfHeight + corner);
  graphics.lineBetween(center.x + halfWidth, center.y - halfHeight, center.x + halfWidth - corner, center.y - halfHeight);
  graphics.lineBetween(center.x + halfWidth, center.y - halfHeight, center.x + halfWidth, center.y - halfHeight + corner);
}

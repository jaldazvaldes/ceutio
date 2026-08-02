import type Phaser from 'phaser';

import type { Point2D } from './iso';
import {
  CEUTIO_COLORS,
  CEUTIO_SEMANTIC_COLORS,
  CEUTIO_TOWER_COLORS,
  mixColors,
} from './theme';

type Graphics = Phaser.GameObjects.Graphics;

export type TerrainKind =
  | 'street'
  | 'buildable'
  | 'business'
  | 'entry'
  | 'blocked'
  | 'damaged';

export type TowerVisualType = keyof typeof CEUTIO_TOWER_COLORS;

/** Mirrors the public vocabulary without importing simulation types. */
export type EnemyVisualType =
  | 'explorador'
  | 'asalto'
  | 'blindado'
  | 'saboteador'
  | 'dron'
  | 'ingeniero'
  | 'comandante';

export type RouteIndicatorKind = 'preview' | 'active' | 'blocked' | 'entry' | 'repair';
export type ProjectileVisualType = 'tracer' | 'shell' | 'plasma' | 'arc';
export type EffectVisualType =
  | 'muzzle'
  | 'hit'
  | 'infiltration'
  | 'repair'
  | 'emp'
  | 'barrier'
  | 'explosion';

interface TerrainStyle {
  readonly top: number;
  readonly left: number;
  readonly right: number;
  readonly line: number;
}

const TERRAIN_STYLES: Readonly<Record<TerrainKind, TerrainStyle>> = {
  street: {
    top: CEUTIO_COLORS.nightHarbor,
    left: CEUTIO_COLORS.abyss,
    right: CEUTIO_COLORS.slate,
    line: CEUTIO_COLORS.steel,
  },
  buildable: {
    top: CEUTIO_COLORS.slate,
    left: CEUTIO_COLORS.nightHarbor,
    right: CEUTIO_COLORS.steel,
    line: CEUTIO_COLORS.seaLight,
  },
  business: {
    top: CEUTIO_COLORS.limestone,
    left: mixColors(CEUTIO_COLORS.limestone, CEUTIO_COLORS.shadow, 0.36),
    right: mixColors(CEUTIO_COLORS.limestone, CEUTIO_COLORS.shadow, 0.2),
    line: CEUTIO_COLORS.chalk,
  },
  entry: {
    top: CEUTIO_COLORS.sea,
    left: CEUTIO_COLORS.nightHarbor,
    right: CEUTIO_COLORS.seaLight,
    line: CEUTIO_COLORS.beacon,
  },
  blocked: {
    top: CEUTIO_COLORS.abyss,
    left: CEUTIO_COLORS.shadow,
    right: CEUTIO_COLORS.nightHarbor,
    line: CEUTIO_COLORS.disabled,
  },
  damaged: {
    top: mixColors(CEUTIO_COLORS.nightHarbor, CEUTIO_COLORS.coral, 0.38),
    left: CEUTIO_COLORS.shadow,
    right: mixColors(CEUTIO_COLORS.abyss, CEUTIO_COLORS.coral, 0.25),
    line: CEUTIO_COLORS.coral,
  },
};

const ENEMY_COLORS: Readonly<Record<EnemyVisualType, number>> = {
  explorador: CEUTIO_COLORS.coral,
  asalto: CEUTIO_COLORS.danger,
  blindado: CEUTIO_COLORS.steel,
  saboteador: CEUTIO_COLORS.bougainvillea,
  dron: CEUTIO_COLORS.sun,
  ingeniero: CEUTIO_COLORS.olive,
  comandante: CEUTIO_COLORS.limestone,
};

const ROUTE_COLORS: Readonly<Record<RouteIndicatorKind, number>> = {
  preview: CEUTIO_COLORS.limestone,
  active: CEUTIO_SEMANTIC_COLORS.route,
  blocked: CEUTIO_SEMANTIC_COLORS.routeBlocked,
  entry: CEUTIO_COLORS.sun,
  repair: CEUTIO_COLORS.beacon,
};

const TAU = Math.PI * 2;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function polygon(
  graphics: Graphics,
  points: readonly Point2D[],
  fill: number,
  alpha: number,
  line = fill,
  lineWidth = 1,
): void {
  const mutablePoints = points.map((point) => ({ x: point.x, y: point.y }));
  graphics.fillStyle(fill, alpha);
  graphics.fillPoints(mutablePoints, true, true);
  if (lineWidth > 0) {
    graphics.lineStyle(lineWidth, line, alpha);
    graphics.strokePoints(mutablePoints, true, true);
  }
}

function rotatedPoint(
  center: Point2D,
  localX: number,
  localY: number,
  angle: number,
  scale: number,
): Point2D {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return {
    x: center.x + (localX * cosine - localY * sine) * scale,
    y: center.y + (localX * sine + localY * cosine) * scale,
  };
}

function localPolygon(
  graphics: Graphics,
  center: Point2D,
  coordinates: readonly Point2D[],
  angle: number,
  scale: number,
  fill: number,
  alpha: number,
  line: number,
  lineWidth = 1,
): void {
  const points = coordinates.map((point) =>
    rotatedPoint(center, point.x, point.y, angle, scale),
  );
  polygon(graphics, points, fill, alpha, line, lineWidth);
}

function drawDiamond(
  graphics: Graphics,
  center: Point2D,
  width: number,
  height: number,
  fill: number,
  alpha: number,
  line: number,
  lineWidth = 1,
): void {
  polygon(
    graphics,
    [
      { x: center.x, y: center.y - height / 2 },
      { x: center.x + width / 2, y: center.y },
      { x: center.x, y: center.y + height / 2 },
      { x: center.x - width / 2, y: center.y },
    ],
    fill,
    alpha,
    line,
    lineWidth,
  );
}

function drawHealthBar(
  graphics: Graphics,
  center: Point2D,
  ratio: number,
  width: number,
  alpha: number,
): void {
  const health = clamp01(ratio);
  graphics.fillStyle(CEUTIO_COLORS.shadow, alpha * 0.82);
  graphics.fillRoundedRect(center.x - width / 2 - 1, center.y - 1, width + 2, 5, 2);
  graphics.fillStyle(
    health > 0.55
      ? CEUTIO_COLORS.beacon
      : health > 0.25
        ? CEUTIO_COLORS.sun
        : CEUTIO_COLORS.danger,
    alpha,
  );
  graphics.fillRoundedRect(center.x - width / 2, center.y, width * health, 3, 1);
}

export interface TerrainDiamondOptions {
  readonly kind?: TerrainKind;
  readonly width?: number;
  readonly height?: number;
  /** Raises the top face while retaining the original cell footprint. */
  readonly elevation?: number;
  readonly alpha?: number;
  readonly selected?: boolean;
  readonly hovered?: boolean;
}

/** Draws one tile without clearing the Graphics object. */
export function drawTerrainDiamond(
  graphics: Graphics,
  center: Point2D,
  options: TerrainDiamondOptions = {},
): void {
  const kind = options.kind ?? 'street';
  const width = Math.max(2, options.width ?? 32);
  const height = Math.max(2, options.height ?? 16);
  const elevation = Math.max(0, options.elevation ?? 0);
  const alpha = clamp01(options.alpha ?? 1);
  const style = TERRAIN_STYLES[kind];
  const top = { x: center.x, y: center.y - elevation };

  if (elevation > 0) {
    polygon(
      graphics,
      [
        { x: top.x - width / 2, y: top.y },
        { x: top.x, y: top.y + height / 2 },
        { x: center.x, y: center.y + height / 2 },
        { x: center.x - width / 2, y: center.y },
      ],
      style.left,
      alpha,
      style.line,
    );
    polygon(
      graphics,
      [
        { x: top.x, y: top.y + height / 2 },
        { x: top.x + width / 2, y: top.y },
        { x: center.x + width / 2, y: center.y },
        { x: center.x, y: center.y + height / 2 },
      ],
      style.right,
      alpha,
      style.line,
    );
  }

  drawDiamond(graphics, top, width, height, style.top, alpha, style.line);

  if (kind === 'entry') {
    graphics.lineStyle(2, CEUTIO_COLORS.beacon, alpha * 0.78);
    graphics.lineBetween(top.x - width * 0.2, top.y, top.x, top.y - height * 0.2);
    graphics.lineBetween(top.x, top.y - height * 0.2, top.x + width * 0.2, top.y);
  } else if (kind === 'damaged') {
    graphics.lineStyle(1, CEUTIO_COLORS.coral, alpha * 0.82);
    graphics.lineBetween(top.x - width * 0.23, top.y - 1, top.x - 2, top.y + 2);
    graphics.lineBetween(top.x - 2, top.y + 2, top.x + width * 0.08, top.y - 3);
    graphics.lineBetween(top.x + width * 0.08, top.y - 3, top.x + width * 0.27, top.y + 1);
  }

  if (options.hovered || options.selected) {
    graphics.lineStyle(
      options.selected ? 2 : 1,
      options.selected ? CEUTIO_SEMANTIC_COLORS.selection : CEUTIO_COLORS.chalk,
      alpha,
    );
    graphics.strokePoints(
      [
        { x: top.x, y: top.y - height / 2 },
        { x: top.x + width / 2, y: top.y },
        { x: top.x, y: top.y + height / 2 },
        { x: top.x - width / 2, y: top.y },
      ],
      true,
      true,
    );
  }
}

export interface UrbanBuildingOptions {
  readonly condition?: number;
  readonly accent?: number;
  readonly variant?: number;
  readonly pulse?: number;
  readonly reducedMotion?: boolean;
}

/** Compact Mediterranean storefront with three immediately readable damage bands. */
export function drawUrbanBuilding(
  graphics: Graphics,
  center: Point2D,
  options: UrbanBuildingOptions = {},
): void {
  const condition = clamp(options.condition ?? 100, 0, 100);
  const damage = 1 - condition / 100;
  const accent = options.accent ?? CEUTIO_COLORS.beacon;
  const variant = Math.abs(Math.round(options.variant ?? 0)) % 3;
  const pulse = options.reducedMotion ? 0.5 : ((options.pulse ?? 0) % 1 + 1) % 1;
  const width = 15 + variant * 2;
  const height = 20 + (variant === 1 ? 4 : 0);
  const roofY = center.y - height;

  graphics.fillStyle(CEUTIO_COLORS.shadow, 0.34);
  graphics.fillEllipse(center.x + 2, center.y + 4, width + 10, 8);
  graphics.fillStyle(mixColors(CEUTIO_COLORS.limestone, CEUTIO_COLORS.abyss, damage * 0.72), 0.98);
  graphics.fillRect(center.x - width / 2, roofY, width, height);
  graphics.lineStyle(1, condition > 20 ? CEUTIO_COLORS.chalk : CEUTIO_COLORS.danger, 0.82);
  graphics.strokeRect(center.x - width / 2, roofY, width, height);

  polygon(
    graphics,
    [
      { x: center.x - width / 2 - 2, y: roofY },
      { x: center.x, y: roofY - 6 - variant },
      { x: center.x + width / 2 + 2, y: roofY },
      { x: center.x, y: roofY + 4 },
    ],
    mixColors(accent, CEUTIO_COLORS.abyss, damage * 0.55),
    0.94,
    CEUTIO_COLORS.chalk,
  );

  graphics.fillStyle(CEUTIO_COLORS.abyss, 0.9);
  graphics.fillRect(center.x - 3, center.y - 8, 6, 8);
  graphics.fillStyle(condition > 50 ? accent : condition > 20 ? CEUTIO_COLORS.sun : CEUTIO_COLORS.danger, 0.88);
  graphics.fillRect(center.x - width / 2 + 2, roofY + 5, 3, 4);
  graphics.fillRect(center.x + width / 2 - 5, roofY + 5, 3, 4);

  if (damage > 0.08) {
    graphics.lineStyle(1.2, CEUTIO_COLORS.coral, 0.55 + damage * 0.4);
    graphics.lineBetween(center.x - 2, roofY + 1, center.x + 2, roofY + 7);
    graphics.lineBetween(center.x + 2, roofY + 7, center.x - 1, roofY + 12);
  }
  if (damage > 0.42) {
    const smokeLift = options.reducedMotion ? 0 : pulse * 7;
    graphics.fillStyle(CEUTIO_COLORS.shadow, 0.28 + damage * 0.28);
    graphics.fillCircle(center.x + 3, roofY - 7 - smokeLift, 3 + damage * 2);
    graphics.fillCircle(center.x - 1, roofY - 12 - smokeLift * 0.7, 2 + damage * 2);
    graphics.fillStyle(CEUTIO_COLORS.coral, damage * 0.82);
    graphics.fillTriangle(
      center.x - 3,
      center.y - 1,
      center.x + 3,
      center.y - 1,
      center.x + Math.sin(pulse * TAU) * 2,
      center.y - 10,
    );
  }
  if (condition <= 0) {
    graphics.fillStyle(CEUTIO_COLORS.abyss, 0.8);
    graphics.fillRect(center.x - width / 2 - 1, roofY + 3, width + 2, 8);
    graphics.lineStyle(2, CEUTIO_COLORS.danger, 0.9);
    graphics.lineBetween(center.x - width / 2, roofY + 3, center.x + width / 2, roofY + 11);
    graphics.lineBetween(center.x + width / 2, roofY + 3, center.x - width / 2, roofY + 11);
  }
}

export interface TowerOptions {
  readonly level?: number;
  readonly aimAngle?: number;
  readonly scale?: number;
  readonly alpha?: number;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly healthRatio?: number;
  /** Normalized animation phase; caller owns time. */
  readonly pulse?: number;
  /** Brief 0-1 firing kick supplied by the scene. */
  readonly activity?: number;
  readonly reducedMotion?: boolean;
}

function drawTowerBase(
  graphics: Graphics,
  center: Point2D,
  accent: number,
  scale: number,
  alpha: number,
): void {
  graphics.fillStyle(CEUTIO_COLORS.shadow, alpha * 0.38);
  graphics.fillEllipse(center.x, center.y + 6 * scale, 30 * scale, 11 * scale);

  polygon(
    graphics,
    [
      { x: center.x - 13 * scale, y: center.y },
      { x: center.x, y: center.y + 7 * scale },
      { x: center.x, y: center.y + 11 * scale },
      { x: center.x - 13 * scale, y: center.y + 4 * scale },
    ],
    CEUTIO_COLORS.abyss,
    alpha,
    CEUTIO_COLORS.steel,
  );
  polygon(
    graphics,
    [
      { x: center.x, y: center.y + 7 * scale },
      { x: center.x + 13 * scale, y: center.y },
      { x: center.x + 13 * scale, y: center.y + 4 * scale },
      { x: center.x, y: center.y + 11 * scale },
    ],
    CEUTIO_COLORS.nightHarbor,
    alpha,
    CEUTIO_COLORS.steel,
  );
  drawDiamond(
    graphics,
    { x: center.x, y: center.y },
    26 * scale,
    14 * scale,
    CEUTIO_COLORS.slate,
    alpha,
    accent,
    1.5,
  );
}

function drawLevelPips(
  graphics: Graphics,
  center: Point2D,
  level: number,
  accent: number,
  scale: number,
  alpha: number,
): void {
  const safeLevel = Math.round(clamp(level, 1, 3));
  const gap = 5 * scale;
  const firstX = center.x - ((safeLevel - 1) * gap) / 2;
  graphics.fillStyle(accent, alpha);
  for (let index = 0; index < safeLevel; index += 1) {
    graphics.fillCircle(firstX + index * gap, center.y + 15 * scale, 1.3 * scale);
  }
}

/** Original geometric silhouettes for the four CEUTIO defenses. */
export function drawTower(
  graphics: Graphics,
  type: TowerVisualType,
  center: Point2D,
  options: TowerOptions = {},
): void {
  const scale = Math.max(0.25, options.scale ?? 1);
  const alpha = clamp01(options.alpha ?? 1);
  const aimAngle = options.aimAngle ?? -Math.PI / 2;
  const pulse = ((options.pulse ?? 0) % 1 + 1) % 1;
  const activity = clamp01(options.activity ?? 0);
  const animatedPulse = options.reducedMotion ? 0.35 : pulse;
  const baseAccent = CEUTIO_TOWER_COLORS[type];
  const accent = options.disabled
    ? mixColors(baseAccent, CEUTIO_COLORS.disabled, 0.72)
    : baseAccent;

  if (options.selected) {
    graphics.lineStyle(2, CEUTIO_SEMANTIC_COLORS.selection, alpha * (0.62 + pulse * 0.28));
    graphics.strokeEllipse(
      center.x,
      center.y,
      40 * scale,
      20 * scale,
    );
  }

  drawTowerBase(graphics, center, accent, scale, alpha);

  switch (type) {
    case 'vigia': {
      graphics.lineStyle(3 * scale, CEUTIO_COLORS.limestone, alpha);
      graphics.lineBetween(
        center.x,
        center.y - 3 * scale,
        center.x,
        center.y - 27 * scale,
      );
      graphics.lineStyle(1, accent, alpha);
      graphics.lineBetween(
        center.x - 7 * scale,
        center.y - 10 * scale,
        center.x + 7 * scale,
        center.y - 10 * scale,
      );
      drawDiamond(
        graphics,
        { x: center.x, y: center.y - 28 * scale },
        12 * scale,
        8 * scale,
        accent,
        alpha,
        CEUTIO_COLORS.chalk,
      );
      const barrelEnd = rotatedPoint(
        { x: center.x, y: center.y - 22 * scale },
        14 - activity * 2.5,
        0,
        aimAngle,
        scale,
      );
      graphics.lineStyle(2 * scale, accent, alpha);
      graphics.lineBetween(center.x, center.y - 22 * scale, barrelEnd.x, barrelEnd.y);
      graphics.fillStyle(accent, alpha * 0.8);
      graphics.fillCircle(center.x - 5 * scale, center.y - 17 * scale, 1.5 * scale);
      break;
    }
    case 'bastion': {
      const bodyCenter = { x: center.x, y: center.y - 10 * scale };
      polygon(
        graphics,
        [
          { x: bodyCenter.x - 10 * scale, y: bodyCenter.y - 5 * scale },
          { x: bodyCenter.x + 8 * scale, y: bodyCenter.y - 5 * scale },
          { x: bodyCenter.x + 11 * scale, y: bodyCenter.y + 5 * scale },
          { x: bodyCenter.x - 11 * scale, y: bodyCenter.y + 5 * scale },
        ],
        CEUTIO_COLORS.steel,
        alpha,
        accent,
        2,
      );
      graphics.fillStyle(accent, alpha);
      graphics.fillEllipse(bodyCenter.x, bodyCenter.y - 3 * scale, 15 * scale, 9 * scale);
      const recoil = activity * 3;
      const barrelStart = rotatedPoint(bodyCenter, 4 - recoil, -3, aimAngle, scale);
      const barrelEnd = rotatedPoint(bodyCenter, 20 - recoil, -3, aimAngle, scale);
      graphics.lineStyle(5 * scale, CEUTIO_COLORS.abyss, alpha);
      graphics.lineBetween(barrelStart.x, barrelStart.y, barrelEnd.x, barrelEnd.y);
      graphics.lineStyle(2 * scale, accent, alpha);
      graphics.lineBetween(barrelStart.x, barrelStart.y, barrelEnd.x, barrelEnd.y);
      break;
    }
    case 'alboran': {
      const dishCenter = { x: center.x, y: center.y - 14 * scale };
      graphics.fillStyle(CEUTIO_COLORS.limestone, alpha);
      graphics.fillEllipse(dishCenter.x, dishCenter.y, 22 * scale, 10 * scale);
      graphics.lineStyle(2, accent, alpha);
      graphics.strokeEllipse(
        dishCenter.x,
        dishCenter.y,
        22 * scale,
        10 * scale,
      );
      graphics.fillStyle(accent, alpha);
      graphics.fillCircle(dishCenter.x, dishCenter.y - 2 * scale, 3.5 * scale);
      const ringRadius = (7 + animatedPulse * 6 + activity * 4) * scale;
      graphics.lineStyle(1.5, accent, alpha * (1 - animatedPulse * 0.75));
      graphics.strokeCircle(dishCenter.x, dishCenter.y - 2 * scale, ringRadius);
      break;
    }
    case 'nexo': {
      const nodeCenter = { x: center.x, y: center.y - 12 * scale };
      graphics.lineStyle(2 * scale, accent, alpha);
      for (let index = 0; index < 4; index += 1) {
        const angle = Math.PI / 4 + (index * TAU) / 4;
        const inner = rotatedPoint(nodeCenter, 5, 0, angle, scale);
        const outer = rotatedPoint(nodeCenter, 13, 0, angle, scale);
        graphics.lineBetween(inner.x, inner.y, outer.x, outer.y);
        graphics.fillStyle(CEUTIO_COLORS.limestone, alpha);
        graphics.fillCircle(outer.x, outer.y, 2.2 * scale);
      }
      graphics.fillStyle(accent, alpha * 0.24);
      graphics.fillCircle(nodeCenter.x, nodeCenter.y, (9 + animatedPulse * 3 + activity * 2) * scale);
      graphics.fillStyle(accent, alpha);
      graphics.fillCircle(nodeCenter.x, nodeCenter.y, 5 * scale);
      graphics.lineStyle(1, CEUTIO_COLORS.chalk, alpha);
      graphics.strokeCircle(nodeCenter.x, nodeCenter.y, 5 * scale);
      break;
    }
  }

  drawLevelPips(graphics, center, options.level ?? 1, accent, scale, alpha);
  if (options.healthRatio !== undefined && options.healthRatio < 0.999) {
    drawHealthBar(
      graphics,
      { x: center.x, y: center.y - 39 * scale },
      options.healthRatio,
      28 * scale,
      alpha,
    );
  }
}

export interface EnemyOptions {
  readonly heading?: number;
  readonly scale?: number;
  readonly alpha?: number;
  readonly healthRatio?: number;
  readonly damageFlash?: number;
  readonly stunned?: boolean;
  readonly slowed?: boolean;
  readonly selected?: boolean;
  /** Normalized walk/rotor cycle. */
  readonly motionPhase?: number;
  readonly reducedMotion?: boolean;
}

function drawEnemyStatus(
  graphics: Graphics,
  center: Point2D,
  options: EnemyOptions,
  scale: number,
  alpha: number,
): void {
  if (options.slowed) {
    graphics.lineStyle(1.5, CEUTIO_COLORS.seaLight, alpha * 0.8);
    graphics.strokeEllipse(
      center.x,
      center.y,
      24 * scale,
      10 * scale,
    );
  }
  if (options.stunned) {
    graphics.fillStyle(CEUTIO_COLORS.sun, alpha);
    for (let index = 0; index < 3; index += 1) {
      const angle = -Math.PI + index * 0.7;
      graphics.fillCircle(
        center.x + Math.cos(angle) * 8 * scale,
        center.y - 14 * scale + Math.sin(angle) * 3 * scale,
        1.4 * scale,
      );
    }
  }
  if (options.selected) {
    graphics.lineStyle(1.5, CEUTIO_COLORS.chalk, alpha);
    graphics.strokeCircle(center.x, center.y, 14 * scale);
  }
  if (options.healthRatio !== undefined && options.healthRatio < 0.999) {
    drawHealthBar(
      graphics,
      { x: center.x, y: center.y - 20 * scale },
      options.healthRatio,
      24 * scale,
      alpha,
    );
  }
}

/** Seven readable enemy silhouettes; heading is a screen-space angle in radians. */
export function drawEnemy(
  graphics: Graphics,
  type: EnemyVisualType,
  center: Point2D,
  options: EnemyOptions = {},
): void {
  const scale = Math.max(0.25, options.scale ?? 1);
  const alpha = clamp01(options.alpha ?? 1);
  const angle = options.heading ?? 0;
  const motionPhase = options.reducedMotion ? 0 : ((options.motionPhase ?? 0) % 1 + 1) % 1;
  const baseColor = ENEMY_COLORS[type];
  const color = mixColors(baseColor, CEUTIO_COLORS.chalk, clamp01(options.damageFlash ?? 0));

  graphics.fillStyle(CEUTIO_COLORS.shadow, alpha * 0.35);
  graphics.fillEllipse(center.x, center.y + 5 * scale, 22 * scale, 8 * scale);

  switch (type) {
    case 'explorador': {
      localPolygon(
        graphics,
        center,
        [
          { x: 11, y: 0 },
          { x: -8, y: -6 },
          { x: -4, y: 0 },
          { x: -8, y: 6 },
        ],
        angle,
        scale,
        color,
        alpha,
        CEUTIO_COLORS.chalk,
      );
      graphics.lineStyle(1.5, CEUTIO_COLORS.sun, alpha);
      const scoutAntenna = rotatedPoint(center, -5, -7, angle, scale);
      const scoutTip = rotatedPoint(center, -8, -11, angle, scale);
      graphics.lineBetween(scoutAntenna.x, scoutAntenna.y, scoutTip.x, scoutTip.y);
      break;
    }
    case 'asalto':
      localPolygon(
        graphics,
        center,
        [
          { x: 10, y: 0 },
          { x: 3, y: -8 },
          { x: -9, y: -6 },
          { x: -11, y: 5 },
          { x: 2, y: 8 },
        ],
        angle,
        scale,
        color,
        alpha,
        CEUTIO_COLORS.abyss,
        2,
      );
      graphics.fillStyle(CEUTIO_COLORS.chalk, alpha);
      graphics.fillCircle(center.x, center.y, 2.4 * scale);
      graphics.lineStyle(2, color, alpha * 0.75);
      for (const side of [-1, 1]) {
        const finStart = rotatedPoint(center, -3, side * 7, angle, scale);
        const finEnd = rotatedPoint(center, -9, side * 10, angle, scale);
        graphics.lineBetween(finStart.x, finStart.y, finEnd.x, finEnd.y);
      }
      break;
    case 'blindado':
      localPolygon(
        graphics,
        center,
        [
          { x: 12, y: -5 },
          { x: 12, y: 5 },
          { x: 4, y: 10 },
          { x: -11, y: 7 },
          { x: -13, y: 0 },
          { x: -11, y: -7 },
          { x: 4, y: -10 },
        ],
        angle,
        scale,
        CEUTIO_COLORS.nightHarbor,
        alpha,
        color,
        3,
      );
      localPolygon(
        graphics,
        center,
        [
          { x: 8, y: 0 },
          { x: 1, y: -5 },
          { x: -7, y: -3 },
          { x: -7, y: 3 },
          { x: 1, y: 5 },
        ],
        angle,
        scale,
        color,
        alpha,
        CEUTIO_COLORS.steel,
      );
      graphics.lineStyle(2.5, CEUTIO_COLORS.steel, alpha);
      for (const side of [-1, 1]) {
        const treadStart = rotatedPoint(center, -8, side * 8, angle, scale);
        const treadEnd = rotatedPoint(center, 8, side * 8, angle, scale);
        graphics.lineBetween(treadStart.x, treadStart.y, treadEnd.x, treadEnd.y);
      }
      break;
    case 'saboteador': {
      localPolygon(
        graphics,
        center,
        [
          { x: 13, y: 0 },
          { x: 0, y: -5 },
          { x: -10, y: -3 },
          { x: -5, y: 0 },
          { x: -10, y: 3 },
          { x: 0, y: 5 },
        ],
        angle,
        scale,
        color,
        alpha,
        CEUTIO_COLORS.abyss,
      );
      graphics.lineStyle(2, CEUTIO_COLORS.sun, alpha);
      graphics.lineBetween(center.x - 2 * scale, center.y - 5 * scale, center.x + 2 * scale, center.y + 5 * scale);
      graphics.lineStyle(1, CEUTIO_COLORS.bougainvillea, alpha * 0.9);
      const signalRadius = (9 + motionPhase * 4) * scale;
      graphics.strokeCircle(center.x, center.y, signalRadius);
      break;
    }
    case 'dron': {
      graphics.fillStyle(color, alpha);
      graphics.fillCircle(center.x, center.y, 5 * scale);
      graphics.lineStyle(2 * scale, color, alpha);
      for (let index = 0; index < 4; index += 1) {
        const armAngle = angle + Math.PI / 4 + (index * TAU) / 4;
        const rotor = rotatedPoint(center, 11, 0, armAngle, scale);
        graphics.lineBetween(center.x, center.y, rotor.x, rotor.y);
        graphics.lineStyle(1, CEUTIO_COLORS.chalk, alpha);
        graphics.strokeCircle(rotor.x, rotor.y, 4 * scale);
        const bladeAngle = angle + motionPhase * TAU + index * 0.7;
        graphics.lineBetween(
          rotor.x - Math.cos(bladeAngle) * 3.5 * scale,
          rotor.y - Math.sin(bladeAngle) * 3.5 * scale,
          rotor.x + Math.cos(bladeAngle) * 3.5 * scale,
          rotor.y + Math.sin(bladeAngle) * 3.5 * scale,
        );
        graphics.lineStyle(2 * scale, color, alpha);
      }
      break;
    }
    case 'ingeniero': {
      localPolygon(
        graphics,
        center,
        [
          { x: 9, y: -7 },
          { x: 11, y: 6 },
          { x: 2, y: 9 },
          { x: -9, y: 5 },
          { x: -9, y: -5 },
          { x: 2, y: -9 },
        ],
        angle,
        scale,
        color,
        alpha,
        CEUTIO_COLORS.limestone,
        2,
      );
      graphics.lineStyle(2, CEUTIO_COLORS.abyss, alpha);
      graphics.lineBetween(center.x - 5 * scale, center.y, center.x + 5 * scale, center.y);
      graphics.lineBetween(center.x, center.y - 5 * scale, center.x, center.y + 5 * scale);
      graphics.lineStyle(1.5, CEUTIO_COLORS.sun, alpha);
      const toolStart = rotatedPoint(center, -6, 7, angle, scale);
      const toolEnd = rotatedPoint(center, 5, 12, angle, scale);
      graphics.lineBetween(toolStart.x, toolStart.y, toolEnd.x, toolEnd.y);
      break;
    }
    case 'comandante':
      localPolygon(
        graphics,
        center,
        [
          { x: 15, y: 0 },
          { x: 8, y: -11 },
          { x: -7, y: -12 },
          { x: -14, y: 0 },
          { x: -7, y: 12 },
          { x: 8, y: 11 },
        ],
        angle,
        scale,
        CEUTIO_COLORS.abyss,
        alpha,
        color,
        3,
      );
      drawDiamond(
        graphics,
        center,
        16 * scale,
        12 * scale,
        CEUTIO_COLORS.danger,
        alpha,
        CEUTIO_COLORS.chalk,
      );
      graphics.fillStyle(CEUTIO_COLORS.sun, alpha);
      graphics.fillCircle(center.x, center.y, 2.8 * scale);
      graphics.lineStyle(1.5, CEUTIO_COLORS.sun, alpha * 0.78);
      graphics.strokeEllipse(
        center.x,
        center.y,
        (36 + motionPhase * 5) * scale,
        (23 + motionPhase * 3) * scale,
      );
      for (let index = 0; index < 3; index += 1) {
        const chevron = rotatedPoint(center, -11 + index * 4, -15, angle, scale);
        graphics.fillStyle(CEUTIO_COLORS.chalk, alpha);
        graphics.fillCircle(chevron.x, chevron.y, 1.4 * scale);
      }
      break;
  }

  drawEnemyStatus(graphics, center, options, scale, alpha);
}

export interface RouteIndicatorOptions {
  readonly kind?: RouteIndicatorKind;
  readonly color?: number;
  readonly alpha?: number;
  readonly thickness?: number;
  readonly dashLength?: number;
  readonly gap?: number;
  readonly arrowSpacing?: number;
  /** Normalized animation phase, kept deterministic by the scene. */
  readonly phase?: number;
  readonly showEndpoints?: boolean;
}

function drawDashedLine(
  graphics: Graphics,
  start: Point2D,
  end: Point2D,
  dashLength: number,
  gap: number,
  phase: number,
): number {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const length = Math.hypot(deltaX, deltaY);
  if (length <= Number.EPSILON) {
    return 0;
  }
  const unitX = deltaX / length;
  const unitY = deltaY / length;
  const cycle = dashLength + gap;
  const offset = (((phase % 1) + 1) % 1) * cycle;
  for (let distance = -offset; distance < length; distance += cycle) {
    const from = clamp(distance, 0, length);
    const to = clamp(distance + dashLength, 0, length);
    if (to > from) {
      graphics.lineBetween(
        start.x + unitX * from,
        start.y + unitY * from,
        start.x + unitX * to,
        start.y + unitY * to,
      );
    }
  }
  return length;
}

function pointAlongRoute(points: readonly Point2D[], distance: number): { point: Point2D; angle: number } | null {
  let remaining = distance;
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (start === undefined || end === undefined) {
      continue;
    }
    const deltaX = end.x - start.x;
    const deltaY = end.y - start.y;
    const length = Math.hypot(deltaX, deltaY);
    if (length <= Number.EPSILON) {
      continue;
    }
    if (remaining <= length) {
      const fraction = clamp01(remaining / length);
      return {
        point: {
          x: start.x + deltaX * fraction,
          y: start.y + deltaY * fraction,
        },
        angle: Math.atan2(deltaY, deltaX),
      };
    }
    remaining -= length;
  }
  return null;
}

/** Draws an animated dashed route and returns its screen-space length. */
export function drawRouteIndicator(
  graphics: Graphics,
  points: readonly Point2D[],
  options: RouteIndicatorOptions = {},
): number {
  const kind = options.kind ?? 'active';
  const color = options.color ?? ROUTE_COLORS[kind];
  const alpha = clamp01(options.alpha ?? 0.9);
  const thickness = Math.max(0.5, options.thickness ?? 2);
  const dashLength = Math.max(1, options.dashLength ?? 8);
  const gap = Math.max(1, options.gap ?? 6);
  const spacing = Math.max(12, options.arrowSpacing ?? 44);
  const phase = options.phase ?? 0;
  let routeLength = 0;

  graphics.lineStyle(thickness, color, alpha);
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (start !== undefined && end !== undefined) {
      routeLength += drawDashedLine(graphics, start, end, dashLength, gap, phase);
    }
  }

  const arrowOffset = (((phase % 1) + 1) % 1) * spacing;
  for (let distance = arrowOffset + spacing * 0.5; distance < routeLength; distance += spacing) {
    const sample = pointAlongRoute(points, distance);
    if (sample === null) {
      continue;
    }
    const left = rotatedPoint(sample.point, -6, -4, sample.angle, 1);
    const right = rotatedPoint(sample.point, -6, 4, sample.angle, 1);
    graphics.lineBetween(left.x, left.y, sample.point.x, sample.point.y);
    graphics.lineBetween(right.x, right.y, sample.point.x, sample.point.y);
  }

  if (options.showEndpoints !== false && points.length > 0) {
    const start = points[0];
    const end = points[points.length - 1];
    if (start !== undefined) {
      drawDiamond(graphics, start, 9, 6, color, alpha, CEUTIO_COLORS.chalk);
    }
    if (end !== undefined) {
      graphics.lineStyle(2, color, alpha);
      graphics.strokeCircle(end.x, end.y, 5);
      graphics.fillStyle(color, alpha);
      graphics.fillCircle(end.x, end.y, 2);
    }
  }

  return routeLength;
}

export interface ProjectileOptions {
  readonly angle?: number;
  readonly target?: Point2D;
  readonly size?: number;
  readonly alpha?: number;
  readonly phase?: number;
}

export function drawProjectile(
  graphics: Graphics,
  type: ProjectileVisualType,
  position: Point2D,
  options: ProjectileOptions = {},
): void {
  const angle = options.angle ?? 0;
  const size = Math.max(0.5, options.size ?? 1);
  const alpha = clamp01(options.alpha ?? 1);
  const phase = clamp01(options.phase ?? 0);

  switch (type) {
    case 'tracer': {
      const tail = rotatedPoint(position, -(9 + phase * 7), 0, angle, size);
      graphics.lineStyle(3 * size, CEUTIO_COLORS.sun, alpha * 0.25);
      graphics.lineBetween(tail.x, tail.y, position.x, position.y);
      graphics.lineStyle(1 * size, CEUTIO_COLORS.chalk, alpha);
      graphics.lineBetween(tail.x, tail.y, position.x, position.y);
      break;
    }
    case 'shell': {
      const tail = rotatedPoint(position, -7, 0, angle, size);
      graphics.lineStyle(2 * size, CEUTIO_COLORS.coral, alpha * 0.55);
      graphics.lineBetween(tail.x, tail.y, position.x, position.y);
      graphics.fillStyle(CEUTIO_COLORS.sun, alpha);
      graphics.fillCircle(position.x, position.y, 2.7 * size);
      break;
    }
    case 'plasma':
      graphics.fillStyle(CEUTIO_COLORS.beacon, alpha * 0.22);
      graphics.fillCircle(position.x, position.y, (6 + phase * 3) * size);
      graphics.fillStyle(CEUTIO_COLORS.chalk, alpha);
      graphics.fillCircle(position.x, position.y, 2.2 * size);
      graphics.lineStyle(1, CEUTIO_COLORS.beacon, alpha * (1 - phase * 0.5));
      graphics.strokeCircle(position.x, position.y, (4 + phase * 5) * size);
      break;
    case 'arc': {
      const target = options.target ?? rotatedPoint(position, 18, 0, angle, size);
      const deltaX = target.x - position.x;
      const deltaY = target.y - position.y;
      graphics.lineStyle(3 * size, CEUTIO_COLORS.beacon, alpha * 0.2);
      const points: Point2D[] = [position];
      for (let index = 1; index < 5; index += 1) {
        const fraction = index / 5;
        const normalX = -deltaY;
        const normalY = deltaX;
        const normalLength = Math.max(1, Math.hypot(normalX, normalY));
        const jitter = (index % 2 === 0 ? -1 : 1) * 2.5 * size;
        points.push({
          x: position.x + deltaX * fraction + (normalX / normalLength) * jitter,
          y: position.y + deltaY * fraction + (normalY / normalLength) * jitter,
        });
      }
      points.push(target);
      graphics.strokePoints(points, false, false);
      graphics.lineStyle(1 * size, CEUTIO_COLORS.chalk, alpha);
      graphics.strokePoints(points, false, false);
      break;
    }
  }
}

export interface EffectOptions {
  /** Normalized lifetime, 0 at spawn and 1 at completion. */
  readonly progress?: number;
  readonly radius?: number;
  readonly alpha?: number;
  readonly reducedMotion?: boolean;
  readonly heading?: number;
}

/** Deterministic one-shot VFX. The scene advances progress and clears old frames. */
export function drawEffect(
  graphics: Graphics,
  type: EffectVisualType,
  center: Point2D,
  options: EffectOptions = {},
): void {
  const progress = clamp01(options.progress ?? 0);
  const radius = Math.max(1, options.radius ?? 22);
  const alpha = clamp01(options.alpha ?? 1) * (1 - progress);
  const travel = options.reducedMotion ? 0.35 : 1;

  switch (type) {
    case 'muzzle': {
      const length = radius * (0.45 + progress * 0.4 * travel);
      localPolygon(
        graphics,
        center,
        [{ x: 0, y: -3 }, { x: length, y: 0 }, { x: 0, y: 3 }],
        options.heading ?? 0,
        1,
        CEUTIO_COLORS.sun,
        alpha,
        CEUTIO_COLORS.chalk,
      );
      break;
    }
    case 'hit': {
      graphics.lineStyle(2, CEUTIO_COLORS.chalk, alpha);
      const ray = radius * (0.3 + progress * 0.7 * travel);
      for (let index = 0; index < 6; index += 1) {
        const angle = (index * TAU) / 6 + 0.25;
        graphics.lineBetween(
          center.x + Math.cos(angle) * ray * 0.35,
          center.y + Math.sin(angle) * ray * 0.35,
          center.x + Math.cos(angle) * ray,
          center.y + Math.sin(angle) * ray,
        );
      }
      break;
    }
    case 'infiltration': {
      const drop = progress * radius * travel;
      graphics.lineStyle(2, CEUTIO_COLORS.danger, alpha);
      for (let index = 0; index < 3; index += 1) {
        const y = center.y - radius * 0.6 + index * 7 + drop;
        graphics.lineBetween(center.x - 6, y - 3, center.x, y + 2);
        graphics.lineBetween(center.x, y + 2, center.x + 6, y - 3);
      }
      break;
    }
    case 'repair': {
      const lift = progress * radius * travel;
      graphics.lineStyle(3, CEUTIO_COLORS.beacon, alpha);
      graphics.lineBetween(center.x - 6, center.y - lift, center.x + 6, center.y - lift);
      graphics.lineBetween(center.x, center.y - 6 - lift, center.x, center.y + 6 - lift);
      graphics.lineStyle(1, CEUTIO_COLORS.limestone, alpha * 0.8);
      graphics.strokeCircle(center.x, center.y - lift, 9 + progress * 3);
      break;
    }
    case 'emp': {
      const currentRadius = radius * (0.15 + progress * 0.85 * travel);
      graphics.lineStyle(3, CEUTIO_COLORS.beacon, alpha * 0.28);
      graphics.strokeCircle(center.x, center.y, currentRadius + 3);
      graphics.lineStyle(1.5, CEUTIO_COLORS.chalk, alpha);
      graphics.strokeCircle(center.x, center.y, currentRadius);
      break;
    }
    case 'barrier': {
      const currentRadius = radius * (0.75 + Math.sin(progress * Math.PI) * 0.08 * travel);
      graphics.fillStyle(CEUTIO_COLORS.seaLight, alpha * 0.08);
      graphics.fillEllipse(center.x, center.y, currentRadius * 2, currentRadius);
      graphics.lineStyle(2, CEUTIO_COLORS.beacon, alpha);
      graphics.strokeEllipse(
        center.x,
        center.y,
        currentRadius * 2,
        currentRadius,
      );
      break;
    }
    case 'explosion': {
      const currentRadius = radius * (0.2 + progress * 0.8 * travel);
      graphics.fillStyle(CEUTIO_COLORS.coral, alpha * 0.16);
      graphics.fillCircle(center.x, center.y, currentRadius);
      graphics.lineStyle(2, CEUTIO_COLORS.sun, alpha);
      graphics.strokeCircle(center.x, center.y, currentRadius * 0.72);
      for (let index = 0; index < 8; index += 1) {
        const angle = (index * TAU) / 8;
        graphics.lineBetween(
          center.x + Math.cos(angle) * currentRadius * 0.35,
          center.y + Math.sin(angle) * currentRadius * 0.35,
          center.x + Math.cos(angle) * currentRadius,
          center.y + Math.sin(angle) * currentRadius,
        );
      }
      break;
    }
  }
}

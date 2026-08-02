/** Logical size used by every Phaser scene. CSS is responsible for scaling it. */
export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 640;

export const GRID_COLUMNS = 32;
export const GRID_ROWS = 20;

/** Compact tiles leave room above the board for towers and below it for effects. */
export const ISO_TILE_WIDTH = 32;
export const ISO_TILE_HEIGHT = 16;

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export type GridCell = Point2D;

export interface ScreenBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly right: number;
  readonly bottom: number;
}

export interface IsoLayout {
  readonly surfaceWidth: number;
  readonly surfaceHeight: number;
  readonly columns: number;
  readonly rows: number;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly halfTileWidth: number;
  readonly halfTileHeight: number;
  /** Screen-space center of grid cell (0, 0). */
  readonly origin: Point2D;
}

export interface IsoLayoutOptions {
  readonly surfaceWidth?: number;
  readonly surfaceHeight?: number;
  readonly columns?: number;
  readonly rows?: number;
  readonly tileWidth?: number;
  readonly tileHeight?: number;
  /** Override the automatically centered origin. */
  readonly origin?: Point2D;
}

function requirePositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number`);
  }
}

/**
 * Creates a diamond-grid layout. The default 32x20 board is centered inside the
 * 960x640 logical surface and occupies 832x416 pixels.
 */
export function createIsoLayout(options: IsoLayoutOptions = {}): IsoLayout {
  const surfaceWidth = options.surfaceWidth ?? LOGICAL_WIDTH;
  const surfaceHeight = options.surfaceHeight ?? LOGICAL_HEIGHT;
  const columns = options.columns ?? GRID_COLUMNS;
  const rows = options.rows ?? GRID_ROWS;
  const tileWidth = options.tileWidth ?? ISO_TILE_WIDTH;
  const tileHeight = options.tileHeight ?? ISO_TILE_HEIGHT;

  requirePositive('surfaceWidth', surfaceWidth);
  requirePositive('surfaceHeight', surfaceHeight);
  requirePositive('columns', columns);
  requirePositive('rows', rows);
  requirePositive('tileWidth', tileWidth);
  requirePositive('tileHeight', tileHeight);

  if (!Number.isInteger(columns) || !Number.isInteger(rows)) {
    throw new RangeError('columns and rows must be integers');
  }

  const halfTileWidth = tileWidth / 2;
  const halfTileHeight = tileHeight / 2;
  const boardWidth = (columns + rows) * halfTileWidth;
  const boardHeight = (columns + rows) * halfTileHeight;
  const boardLeft = (surfaceWidth - boardWidth) / 2;
  const boardTop = (surfaceHeight - boardHeight) / 2;

  return {
    surfaceWidth,
    surfaceHeight,
    columns,
    rows,
    tileWidth,
    tileHeight,
    halfTileWidth,
    halfTileHeight,
    origin:
      options.origin ??
      Object.freeze({
        x: boardLeft + rows * halfTileWidth,
        y: boardTop + halfTileHeight,
      }),
  };
}

export const DEFAULT_ISO_LAYOUT: IsoLayout = Object.freeze(createIsoLayout());

/** Converts a (possibly fractional) grid coordinate to the center of an iso cell. */
export function gridToScreen(
  point: Point2D,
  layout: IsoLayout = DEFAULT_ISO_LAYOUT,
): Point2D {
  return {
    x: layout.origin.x + (point.x - point.y) * layout.halfTileWidth,
    y: layout.origin.y + (point.x + point.y) * layout.halfTileHeight,
  };
}

/**
 * Converts a screen point to a fractional grid coordinate. Use this for entity
 * interpolation; use pickIsoCell for pointer picking.
 */
export function screenToGrid(
  point: Point2D,
  layout: IsoLayout = DEFAULT_ISO_LAYOUT,
): Point2D {
  const horizontal = (point.x - layout.origin.x) / layout.halfTileWidth;
  const vertical = (point.y - layout.origin.y) / layout.halfTileHeight;

  return {
    x: (vertical + horizontal) / 2,
    y: (vertical - horizontal) / 2,
  };
}

export function isCellInBounds(
  cell: Point2D,
  layout: IsoLayout = DEFAULT_ISO_LAYOUT,
): cell is GridCell {
  return (
    Number.isInteger(cell.x) &&
    Number.isInteger(cell.y) &&
    cell.x >= 0 &&
    cell.y >= 0 &&
    cell.x < layout.columns &&
    cell.y < layout.rows
  );
}

/** Four screen-space vertices ordered top, right, bottom, left. */
export function getCellDiamond(
  cell: Point2D,
  layout: IsoLayout = DEFAULT_ISO_LAYOUT,
): readonly [Point2D, Point2D, Point2D, Point2D] {
  const center = gridToScreen(cell, layout);
  return [
    { x: center.x, y: center.y - layout.halfTileHeight },
    { x: center.x + layout.halfTileWidth, y: center.y },
    { x: center.x, y: center.y + layout.halfTileHeight },
    { x: center.x - layout.halfTileWidth, y: center.y },
  ];
}

export function isPointInCell(
  point: Point2D,
  cell: Point2D,
  layout: IsoLayout = DEFAULT_ISO_LAYOUT,
): boolean {
  const center = gridToScreen(cell, layout);
  const normalizedDistance =
    Math.abs(point.x - center.x) / layout.halfTileWidth +
    Math.abs(point.y - center.y) / layout.halfTileHeight;
  return normalizedDistance <= 1 + Number.EPSILON * 8;
}

/** Returns the exact diamond under a pointer, or null outside the board. */
export function pickIsoCell(
  point: Point2D,
  layout: IsoLayout = DEFAULT_ISO_LAYOUT,
): GridCell | null {
  const fractional = screenToGrid(point, layout);
  const candidate: GridCell = {
    x: Math.floor(fractional.x + 0.5),
    y: Math.floor(fractional.y + 0.5),
  };

  if (!isCellInBounds(candidate, layout)) {
    return null;
  }

  return isPointInCell(point, candidate, layout) ? candidate : null;
}

/** Alias that reads naturally at pointer call sites. */
export const screenToCell = pickIsoCell;

export function clampCell(
  point: Point2D,
  layout: IsoLayout = DEFAULT_ISO_LAYOUT,
): GridCell {
  return {
    x: Math.min(layout.columns - 1, Math.max(0, Math.round(point.x))),
    y: Math.min(layout.rows - 1, Math.max(0, Math.round(point.y))),
  };
}

export function getGridScreenBounds(
  layout: IsoLayout = DEFAULT_ISO_LAYOUT,
): ScreenBounds {
  const width = (layout.columns + layout.rows) * layout.halfTileWidth;
  const height = (layout.columns + layout.rows) * layout.halfTileHeight;
  const x = layout.origin.x - layout.rows * layout.halfTileWidth;
  const y = layout.origin.y - layout.halfTileHeight;

  return {
    x,
    y,
    width,
    height,
    right: x + width,
    bottom: y + height,
  };
}

/** A stable Phaser depth: back-to-front by iso row, then left-to-right. */
export function getIsoDepth(
  point: Point2D,
  elevation = 0,
  layout: IsoLayout = DEFAULT_ISO_LAYOUT,
): number {
  const screen = gridToScreen(point, layout);
  return screen.y + screen.x / 100_000 - elevation;
}

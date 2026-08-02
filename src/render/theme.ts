/** Numeric colors are ready for Phaser Graphics; helpers expose CSS equivalents. */
export const CEUTIO_COLORS = {
  abyss: 0x06171f,
  nightHarbor: 0x0a252e,
  slate: 0x173b43,
  steel: 0x3f6267,
  sea: 0x0d7180,
  seaLight: 0x32a7aa,
  beacon: 0x42dcc5,
  limestone: 0xeadcbd,
  chalk: 0xfff8e8,
  sun: 0xffc857,
  coral: 0xf06a52,
  bougainvillea: 0xc65386,
  olive: 0x7e955d,
  danger: 0xff525d,
  disabled: 0x68787c,
  shadow: 0x020709,
} as const;

export type CeutioColorName = keyof typeof CEUTIO_COLORS;

export const CEUTIO_SEMANTIC_COLORS = {
  page: CEUTIO_COLORS.abyss,
  panel: CEUTIO_COLORS.nightHarbor,
  panelRaised: CEUTIO_COLORS.slate,
  border: CEUTIO_COLORS.steel,
  text: CEUTIO_COLORS.chalk,
  textMuted: CEUTIO_COLORS.limestone,
  focus: CEUTIO_COLORS.sun,
  positive: CEUTIO_COLORS.beacon,
  warning: CEUTIO_COLORS.sun,
  negative: CEUTIO_COLORS.danger,
  route: CEUTIO_COLORS.beacon,
  routeBlocked: CEUTIO_COLORS.danger,
  selection: CEUTIO_COLORS.sun,
  hostile: CEUTIO_COLORS.coral,
  repair: CEUTIO_COLORS.beacon,
  ability: CEUTIO_COLORS.bougainvillea,
} as const;

export const CEUTIO_TOWER_COLORS = {
  vigia: CEUTIO_COLORS.beacon,
  bastion: CEUTIO_COLORS.sun,
  alboran: CEUTIO_COLORS.coral,
  nexo: CEUTIO_COLORS.bougainvillea,
} as const;

export const CEUTIO_TYPE = {
  family: {
    display: '"Oxanium", "Bahnschrift", "Trebuchet MS", sans-serif',
    body: '"Inter", "Aptos", "Segoe UI", sans-serif',
    mono: '"JetBrains Mono", "Cascadia Mono", Consolas, monospace',
  },
  weight: {
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
  },
  size: {
    caption: 12,
    body: 15,
    label: 16,
    heading: 22,
    title: 40,
    display: 64,
  },
  tracking: {
    tight: '-0.02em',
    normal: '0',
    tactical: '0.08em',
    signal: '0.14em',
  },
} as const;

export const CEUTIO_UI = {
  logicalWidth: 960,
  logicalHeight: 640,
  spacing: [0, 4, 8, 12, 16, 24, 32, 48] as const,
  radius: {
    small: 3,
    medium: 6,
    large: 12,
    pill: 999,
  },
  stroke: {
    hairline: 1,
    standard: 2,
    emphasis: 3,
  },
  opacity: {
    disabled: 0.42,
    muted: 0.65,
    overlay: 0.82,
    solid: 1,
  },
  motionMs: {
    instant: 0,
    quick: 90,
    standard: 180,
    deliberate: 320,
  },
} as const;

export const CEUTIO_THEME = {
  color: CEUTIO_COLORS,
  semantic: CEUTIO_SEMANTIC_COLORS,
  tower: CEUTIO_TOWER_COLORS,
  type: CEUTIO_TYPE,
  ui: CEUTIO_UI,
} as const;

function channel(color: number, shift: number): number {
  return (color >>> shift) & 0xff;
}

export function colorToCss(color: number): string {
  const normalized = Math.min(0xffffff, Math.max(0, Math.round(color)));
  return `#${normalized.toString(16).padStart(6, '0')}`;
}

export function colorToRgba(color: number, alpha = 1): string {
  const safeAlpha = Math.min(1, Math.max(0, alpha));
  return `rgba(${channel(color, 16)}, ${channel(color, 8)}, ${channel(color, 0)}, ${safeAlpha})`;
}

/** Linear RGB mix useful for deterministic hover, damage and disabled states. */
export function mixColors(from: number, to: number, amount: number): number {
  const t = Math.min(1, Math.max(0, amount));
  const red = Math.round(channel(from, 16) + (channel(to, 16) - channel(from, 16)) * t);
  const green = Math.round(channel(from, 8) + (channel(to, 8) - channel(from, 8)) * t);
  const blue = Math.round(channel(from, 0) + (channel(to, 0) - channel(from, 0)) * t);
  return (red << 16) | (green << 8) | blue;
}

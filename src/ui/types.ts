export const DEFENSE_IDS = ['vigia', 'bastion', 'alboran', 'nexo'] as const;
export type DefenseId = (typeof DEFENSE_IDS)[number];

export const ABILITY_IDS = ['emp', 'barrier', 'repair'] as const;
export type AbilityId = (typeof ABILITY_IDS)[number];

export type UiMode = 'menu' | 'game' | 'pause' | 'settings' | 'help' | 'result';
export type UiTone = 'neutral' | 'success' | 'warning' | 'danger';
export type GameSpeed = 1 | 2;

export interface UiActions {
  onStart?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onRestart?: () => void;
  onReturnToMenu?: () => void;
  onOpenSettings?: () => void;
  onCloseSettings?: () => void;
  onOpenHelp?: () => void;
  onCloseHelp?: () => void;
  onAudioChange?: (enabled: boolean) => void;
  onReducedMotionChange?: (enabled: boolean) => void;
  onSpeedChange?: (speed: GameSpeed) => void;
  onDefenseSelect?: (defense: DefenseId) => void;
  onAbilityActivate?: (ability: AbilityId) => void;
  onUpgrade?: () => void;
  onSell?: () => void;
  onCancel?: () => void;
  onRepairBusiness?: (businessId: string) => void;
}

export interface UiHudModel {
  credits: number;
  wave: number;
  score: number;
  integrity: number;
  income: number;
  activeBusinesses: number;
  totalBusinesses: number;
  speed: GameSpeed;
}

export interface UiBusinessRow {
  id: string;
  name: string;
  district?: string;
  districtStatus?: 'active' | 'degraded' | 'fallen';
  districtBonus?: string;
  condition: number;
  income: number;
  repairCost?: number;
  repairing?: boolean;
  canRepair?: boolean;
}

export interface UiDefenseModel {
  cost: number;
  enabled?: boolean;
  selected?: boolean;
}

export interface UiAbilityModel {
  cooldownRemaining: number;
  cooldownTotal: number;
  enabled?: boolean;
}

export interface UiSelectionModel {
  title: string;
  detail: string;
  canUpgrade?: boolean;
  upgradeCost?: number;
  canSell?: boolean;
  sellValue?: number;
}

export interface UiMenuModel {
  bestScore: number;
  maxWave: number;
}

export interface UiResultModel {
  score: number;
  wave: number;
  durationSeconds: number;
  bestScore: number;
  isNewBest?: boolean;
  reason?: string;
}

export interface UiStatusModel {
  title: string;
  message: string;
  tone?: UiTone;
}

/**
 * A patch-style render model. Only `mode` is required; omitted sections retain
 * their previous DOM state so the simulation can update HUD data cheaply.
 */
export interface UiRenderModel {
  mode: UiMode;
  hud?: Partial<UiHudModel>;
  businesses?: readonly UiBusinessRow[];
  defenses?: Partial<Record<DefenseId, UiDefenseModel>>;
  abilities?: Partial<Record<AbilityId, UiAbilityModel>>;
  selectedDefense?: DefenseId | null;
  selection?: UiSelectionModel | null;
  placementStatus?: string;
  cityStatus?: UiStatusModel;
  menu?: Partial<UiMenuModel>;
  result?: UiResultModel;
  audioEnabled?: boolean;
  reducedMotion?: boolean;
}

export interface UiController {
  render(model: UiRenderModel): void;
  renderBusinesses(rows: readonly UiBusinessRow[]): void;
  setMode(mode: UiMode): void;
  setActions(actions: UiActions): void;
  setAudioEnabled(enabled: boolean): void;
  setReducedMotion(enabled: boolean): void;
  announce(message: string, tone?: 'polite' | 'assertive'): void;
  destroy(): void;
}

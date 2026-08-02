import Phaser from 'phaser';

import {
  BARRIER_DURATION,
  DEFENSE_CONFIG,
  createGame,
  previewNextWave,
  stepGame,
  type AbilitySlot,
  type Cell,
  type Defense,
  type DefenseType,
  type Enemy,
  type GameCommand,
  type GameEvent,
  type GameState,
  type LaneId,
} from '../game';
import {
  drawEffect,
  drawEnemy,
  drawProjectile,
  drawRouteIndicator,
  drawTerrainDiamond,
  drawTower,
  drawUrbanBuilding,
  type EffectVisualType,
  type ProjectileVisualType,
  type TerrainKind,
} from '../render/drawPrimitives';
import {
  phaseOffsetFromId,
  projectileDurationMs,
  projectileTypeForDefense,
  sampleEnemyMotion,
  sampleProjectile,
} from '../render/combatMotion';
import {
  DEFAULT_ISO_LAYOUT,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  getIsoDepth,
  gridToScreen,
  pickIsoCell,
} from '../render/iso';
import { CEUTIO_COLORS, CEUTIO_TYPE } from '../render/theme';
import {
  TOWER_RASTER_ASSETS,
  drawTowerMarker,
  drawTowerShadow,
  getTowerSpritePose,
} from '../render/towerSprites';

const FIXED_DELTA = 1 / 60;
const MAX_TICKS_PER_FRAME = 8;
const ISO_EUCLIDEAN_RANGE_SCALE = Math.SQRT2;
const DEFENSE_TYPES: readonly DefenseType[] = ['vigia', 'bastion', 'alboran', 'nexo'];
const ENTITY_GRAPHICS_DEPTH = 1_350;
const TOWER_SPRITE_DEPTH_BASE = 1_000;

type RuntimeMode = 'menu' | 'playing' | 'paused' | 'lost';
type MessageTone = 'neutral' | 'positive' | 'warning' | 'danger';

export interface RuntimeSnapshot {
  readonly state: GameState;
  readonly mode: RuntimeMode;
  readonly speed: 1 | 2;
  readonly selectedDefenseType: DefenseType | null;
  readonly selectedDefenseId: string | null;
  readonly targetingAbility: AbilitySlot | null;
  readonly hoveredCell: Cell | null;
}

export interface GameSceneBridge {
  readonly onSnapshot: (snapshot: RuntimeSnapshot) => void;
  readonly onEvents: (events: readonly GameEvent[]) => void;
  readonly onPauseRequested: () => void;
  readonly onLost: (snapshot: RuntimeSnapshot) => void;
  readonly onMessage: (message: string, tone: MessageTone) => void;
}

interface VisualEffect {
  readonly id: number;
  readonly type: EffectVisualType;
  readonly point: { readonly x: number; readonly y: number };
  readonly startedAt: number;
  readonly duration: number;
  readonly radius: number;
  readonly heading?: number;
}

interface ProjectileEffect {
  readonly id: number;
  readonly type: ProjectileVisualType;
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
  readonly startedAt: number;
  readonly duration: number;
  readonly size: number;
}

interface DefenseActivity {
  readonly until: number;
  readonly heading: number;
}

type AbilityVisualTarget =
  | { readonly slot: 'Q'; readonly cell: Cell }
  | { readonly slot: 'W'; readonly laneId: LaneId }
  | { readonly slot: 'E'; readonly businessId: string };

interface RenderItem {
  readonly depth: number;
  readonly draw: () => void;
}

function nullBridge(): GameSceneBridge {
  return {
    onSnapshot: () => undefined,
    onEvents: () => undefined,
    onPauseRequested: () => undefined,
    onLost: () => undefined,
    onMessage: () => undefined,
  };
}

function eventMessage(event: GameEvent): { readonly text: string; readonly tone: MessageTone } | null {
  switch (event.type) {
    case 'command-rejected':
      return { text: rejectionMessage(event.reason), tone: 'warning' };
    case 'wave-started':
      return { text: `OLEADA ${event.wave} // ${event.enemyCount} contactos`, tone: 'warning' };
    case 'wave-completed':
      return { text: `Oleada ${event.wave} contenida. Reorganizando la red.`, tone: 'positive' };
    case 'enemy-infiltrated':
      return { text: `Brecha en el flanco ${event.laneId}. Negocio dañado.`, tone: 'danger' };
    case 'repair-completed':
      return { text: 'Reparación urbana completada.', tone: 'positive' };
    case 'ability-activated':
      return { text: `Protocolo ${event.slot} ejecutado.`, tone: 'positive' };
    case 'barrier-intercepted':
      return { text: `Barrera ${event.laneId} consumida al interceptar un contacto.`, tone: 'positive' };
    case 'game-lost':
      return { text: 'Enlace urbano perdido.', tone: 'danger' };
    default:
      return null;
  }
}

function rejectionMessage(reason: string): string {
  const labels: Readonly<Record<string, string>> = {
    'invalid-cell': 'Casilla fuera del perímetro.',
    'reserved-cell': 'Casilla reservada por la red urbana.',
    occupied: 'La casilla ya está ocupada.',
    'enemy-occupies-cell': 'Un contacto hostil ocupa esa casilla.',
    'insufficient-credits': 'Créditos insuficientes.',
    'blocks-route': 'Despliegue cancelado: bloquearía un flanco.',
    'defense-not-found': 'Defensa no disponible.',
    'maximum-level': 'La defensa ya está al nivel máximo.',
    'business-not-found': 'Nodo urbano no encontrado.',
    'business-undamaged': 'El negocio no necesita reparación.',
    'already-queued': 'La reparación ya está en cola.',
    'repair-queue-full': 'Todas las brigadas están ocupadas.',
    'ability-on-cooldown': 'El protocolo todavía se está recargando.',
    'invalid-target': 'Objetivo no válido.',
    'game-over': 'La operación ha terminado.',
  };
  return labels[reason] ?? 'Orden rechazada por el sistema.';
}

function nearestLane(state: GameState, cell: Cell): LaneId {
  let bestLane: LaneId = 'poniente';
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const lane of state.lanes) {
    for (const routeCell of state.routeCache.routes[lane.id]) {
      const distance = Math.abs(routeCell.x - cell.x) + Math.abs(routeCell.y - cell.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestLane = lane.id;
      }
    }
  }
  return bestLane;
}

function lowestBusiness(state: GameState): string | null {
  return [...state.businesses]
    .filter((business) => business.condition < 100)
    .sort((left, right) => left.condition - right.condition || left.id.localeCompare(right.id))[0]?.id ?? null;
}

function enemyHeading(enemy: Enemy, state: GameState): number {
  const route = state.routeCache.routes[enemy.laneId];
  const next = route[Math.min(route.length - 1, enemy.routeIndex + 1)];
  if (next === undefined) {
    return 0;
  }
  const currentScreen = gridToScreen(enemy.position);
  const nextScreen = gridToScreen(next);
  return Math.atan2(nextScreen.y - currentScreen.y, nextScreen.x - currentScreen.x);
}

export class GameScene extends Phaser.Scene {
  private state: GameState = createGame(0xce0710);
  private bridge: GameSceneBridge = nullBridge();
  private mode: RuntimeMode = 'menu';
  private speed: 1 | 2 = 1;
  private accumulator = 0;
  private pendingCommands: GameCommand[] = [];
  private pendingAbilityVisuals: AbilityVisualTarget[] = [];
  private selectedDefenseType: DefenseType | null = null;
  private selectedDefenseId: string | null = null;
  private targetingAbility: AbilitySlot | null = null;
  private hoveredCell: Cell | null = null;
  private reducedMotion = false;
  private usesIllustratedBattlefield = false;
  private terrainGraphics!: Phaser.GameObjects.Graphics;
  private towerShadowGraphics!: Phaser.GameObjects.Graphics;
  private entityGraphics!: Phaser.GameObjects.Graphics;
  private towerOverlayGraphics!: Phaser.GameObjects.Graphics;
  private effectGraphics!: Phaser.GameObjects.Graphics;
  private phaseText!: Phaser.GameObjects.Text;
  private previousRouteRevision = -1;
  private visualEffects: VisualEffect[] = [];
  private projectileEffects: ProjectileEffect[] = [];
  private enemyFlashUntil = new Map<string, number>();
  private defenseActivity = new Map<string, DefenseActivity>();
  private defenseHeading = new Map<string, number>();
  private towerSprites = new Map<string, Phaser.GameObjects.Image>();
  private availableTowerSprites: Phaser.GameObjects.Image[] = [];
  private previewTowerSprite: Phaser.GameObjects.Image | null = null;
  private nextEffectId = 1;
  private lastSnapshotAt = 0;

  public constructor() {
    super({ key: 'GameScene' });
  }

  public preload(): void {
    this.load.image('ceutio-vista', './assets/ceutio-command-vista.png');
    this.load.image('ceutio-battlefield-v2', './assets/ceutio-battlefield-v2.png');
    this.load.image('ceutio-battlefield-v3', './assets/ceutio-battlefield-v3.png');
    for (const asset of Object.values(TOWER_RASTER_ASSETS)) {
      this.load.image(asset.key, asset.path);
    }
  }

  public create(): void {
    this.cameras.main.setBackgroundColor(CEUTIO_COLORS.abyss);
    const battlefieldTexture = this.textures.exists('ceutio-battlefield-v3')
      ? 'ceutio-battlefield-v3'
      : this.textures.exists('ceutio-battlefield-v2')
        ? 'ceutio-battlefield-v2'
        : 'ceutio-vista';
    this.usesIllustratedBattlefield = battlefieldTexture === 'ceutio-battlefield-v3';
    this.add
      .image(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, battlefieldTexture)
      .setDisplaySize(LOGICAL_WIDTH, LOGICAL_HEIGHT)
      .setAlpha(this.usesIllustratedBattlefield ? 0.92 : battlefieldTexture === 'ceutio-battlefield-v2' ? 0.34 : 0.2)
      .setTint(this.usesIllustratedBattlefield ? 0xffffff : battlefieldTexture === 'ceutio-battlefield-v2' ? 0xb6d5ce : 0x7aa2ad)
      .setDepth(-100);

    const veil = this.add.graphics().setDepth(-90);
    veil.fillStyle(CEUTIO_COLORS.abyss, this.usesIllustratedBattlefield ? 0.22 : 0.62);
    veil.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    this.terrainGraphics = this.add.graphics().setDepth(0);
    this.towerShadowGraphics = this.add.graphics().setDepth(900);
    this.entityGraphics = this.add.graphics().setDepth(ENTITY_GRAPHICS_DEPTH);
    this.towerOverlayGraphics = this.add.graphics().setDepth(1_850);
    this.effectGraphics = this.add.graphics().setDepth(2000);
    this.phaseText = this.add
      .text(LOGICAL_WIDTH / 2, 52, '', {
        color: '#fff8e8',
        fontFamily: CEUTIO_TYPE.family.mono,
        fontSize: '14px',
        fontStyle: '600',
        letterSpacing: 2,
        stroke: '#06171f',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0)
      .setDepth(3000)
      .setAlpha(0.9);

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.hoveredCell = pickIsoCell({ x: pointer.x, y: pointer.y });
    });
    this.input.on('pointerout', () => {
      this.hoveredCell = null;
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.leftButtonDown()) {
        this.handleBoardClick(pickIsoCell({ x: pointer.x, y: pointer.y }));
      }
    });

    this.drawStaticBoard();
    this.renderDynamic(this.time.now);
    this.emitSnapshot(true);
  }

  public update(_time: number, deltaMs: number): void {
    if (this.mode === 'playing') {
      const frameSeconds = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) / 1000 : 0;
      this.accumulator += frameSeconds;
      let ticks = 0;
      let simulationSteps = 0;
      while (
        this.accumulator >= FIXED_DELTA &&
        ticks < MAX_TICKS_PER_FRAME &&
        this.mode === 'playing'
      ) {
        this.accumulator -= FIXED_DELTA;
        ticks += 1;
        for (let speedStep = 0; speedStep < this.speed && this.mode === 'playing'; speedStep += 1) {
          const previous = this.state;
          const result = stepGame(
            this.state,
            { commands: simulationSteps === 0 ? this.pendingCommands.splice(0) : [] },
            FIXED_DELTA,
          );
          this.state = result.state;
          this.handleEvents(result.events, previous);
          simulationSteps += 1;
        }
      }
    }

    if (this.state.routeCache.revision !== this.previousRouteRevision) {
      this.drawStaticBoard();
    }
    this.renderDynamic(this.time.now);
    this.emitSnapshot(false);
  }

  public setBridge(bridge: GameSceneBridge): void {
    this.bridge = bridge;
    this.emitSnapshot(true);
  }

  public startNewRun(seed = Date.now()): void {
    this.state = createGame(seed);
    this.mode = 'playing';
    this.speed = 1;
    this.accumulator = 0;
    this.pendingCommands = [];
    this.pendingAbilityVisuals = [];
    this.selectedDefenseType = null;
    this.selectedDefenseId = null;
    this.targetingAbility = null;
    this.visualEffects = [];
    this.projectileEffects = [];
    this.enemyFlashUntil.clear();
    this.defenseActivity.clear();
    this.defenseHeading.clear();
    this.releaseAllTowerSprites();
    this.previousRouteRevision = -1;
    this.drawStaticBoard();
    this.bridge.onMessage('Operación iniciada. Siete segundos para desplegar.', 'neutral');
    this.emitSnapshot(true);
  }

  public returnToMenu(): void {
    this.mode = 'menu';
    this.pendingCommands = [];
    this.pendingAbilityVisuals = [];
    this.cancelOrder();
    this.emitSnapshot(true);
  }

  public pause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.accumulator = 0;
    this.emitSnapshot(true);
  }

  public resume(): void {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.accumulator = 0;
    this.emitSnapshot(true);
  }

  public togglePause(): void {
    if (this.mode === 'playing') this.pause();
    else if (this.mode === 'paused') this.resume();
  }

  public cycleSpeed(): void {
    if (this.mode !== 'playing') return;
    this.speed = this.speed === 1 ? 2 : 1;
    this.bridge.onMessage(`Velocidad de simulación ×${this.speed}.`, 'neutral');
    this.emitSnapshot(true);
  }

  public setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    if (value) {
      this.visualEffects = [];
      this.projectileEffects = [];
      this.enemyFlashUntil.clear();
      this.defenseActivity.clear();
    }
  }

  public selectDefense(type: DefenseType): void {
    if (this.mode !== 'playing') return;
    this.selectedDefenseType = type;
    this.selectedDefenseId = null;
    this.targetingAbility = null;
    this.drawStaticBoard();
    this.bridge.onMessage(
      `${type.toUpperCase()} seleccionado // ${DEFENSE_CONFIG[type].placementCost} créditos`,
      'neutral',
    );
    this.emitSnapshot(true);
  }

  public selectAbility(slot: AbilitySlot): void {
    if (this.mode !== 'playing') return;
    if (slot === 'E') {
      const businessId = lowestBusiness(this.state);
      if (businessId === null) {
        this.bridge.onMessage('La red urbana no necesita reparación.', 'neutral');
        return;
      }
      this.pendingCommands.push({ type: 'activate-ability', slot: 'E', businessId });
      this.pendingAbilityVisuals.push({ slot: 'E', businessId });
      return;
    }
    this.targetingAbility = slot;
    this.selectedDefenseType = null;
    this.selectedDefenseId = null;
    this.drawStaticBoard();
    this.bridge.onMessage(
      slot === 'Q' ? 'Selecciona el centro del pulso EMP.' : 'Selecciona el flanco para la barrera.',
      'neutral',
    );
    this.emitSnapshot(true);
  }

  public upgradeSelected(): void {
    if (this.mode !== 'playing' || this.selectedDefenseId === null) return;
    this.pendingCommands.push({ type: 'upgrade-defense', defenseId: this.selectedDefenseId });
  }

  public sellSelected(): void {
    if (this.mode !== 'playing' || this.selectedDefenseId === null) return;
    this.pendingCommands.push({ type: 'sell-defense', defenseId: this.selectedDefenseId });
    this.selectedDefenseId = null;
  }

  public repairBusiness(businessId: string): void {
    if (this.mode !== 'playing') return;
    this.pendingCommands.push({ type: 'queue-repair', businessId });
  }

  public cancelOrder(): void {
    this.selectedDefenseType = null;
    this.targetingAbility = null;
    this.drawStaticBoard();
    this.emitSnapshot(true);
  }

  public getSnapshot(): RuntimeSnapshot {
    return {
      state: this.state,
      mode: this.mode,
      speed: this.speed,
      selectedDefenseType: this.selectedDefenseType,
      selectedDefenseId: this.selectedDefenseId,
      targetingAbility: this.targetingAbility,
      hoveredCell: this.hoveredCell,
    };
  }

  public selectDefenseByHotkey(index: number): void {
    const type = DEFENSE_TYPES[index];
    if (type !== undefined) this.selectDefense(type);
  }

  /** Development-only E2E seam; production never exposes this method on window. */
  public forceLossForTest(): void {
    if (this.mode === 'lost') return;
    const businesses = this.state.businesses.map((business) => ({ ...business, condition: 0 }));
    this.state = {
      ...this.state,
      businesses,
      urbanIntegrity: 0,
      status: 'lost',
    };
    this.mode = 'lost';
    this.pendingCommands = [];
    this.pendingAbilityVisuals = [];
    const event: GameEvent = {
      type: 'game-lost',
      wave: this.state.wave.number,
      score: this.state.score,
    };
    this.bridge.onEvents([event]);
    this.emitSnapshot(true);
    this.bridge.onLost(this.getSnapshot());
  }

  private handleBoardClick(cell: Cell | null): void {
    if (this.mode !== 'playing' || cell === null) return;
    if (this.selectedDefenseType !== null) {
      this.pendingCommands.push({
        type: 'place-defense',
        cell,
        defenseType: this.selectedDefenseType,
      });
      return;
    }
    if (this.targetingAbility === 'Q') {
      this.pendingCommands.push({ type: 'activate-ability', slot: 'Q', target: cell });
      this.pendingAbilityVisuals.push({ slot: 'Q', cell });
      this.targetingAbility = null;
      return;
    }
    if (this.targetingAbility === 'W') {
      const laneId = nearestLane(this.state, cell);
      this.pendingCommands.push({
        type: 'activate-ability',
        slot: 'W',
        laneId,
      });
      this.pendingAbilityVisuals.push({ slot: 'W', laneId });
      this.targetingAbility = null;
      return;
    }
    this.selectedDefenseId = this.state.defenses.find(
      (defense) => defense.cell.x === cell.x && defense.cell.y === cell.y,
    )?.id ?? null;
    this.emitSnapshot(true);
  }

  private handleEvents(events: readonly GameEvent[], previous: GameState): void {
    if (events.length === 0) return;
    this.bridge.onEvents(events);
    for (const event of events) {
      let abilityTarget: AbilityVisualTarget | undefined;
      if (event.type === 'ability-activated') {
        const targetIndex = this.pendingAbilityVisuals.findIndex((target) => target.slot === event.slot);
        if (targetIndex >= 0) {
          [abilityTarget] = this.pendingAbilityVisuals.splice(targetIndex, 1);
        }
      } else if (event.type === 'command-rejected' && event.command === 'activate-ability') {
        this.pendingAbilityVisuals.shift();
      }
      this.addVisualEffect(event, previous, abilityTarget);
      const message = eventMessage(event);
      if (message !== null) this.bridge.onMessage(message.text, message.tone);
    }
    if (this.state.status === 'lost' && this.mode !== 'lost') {
      this.mode = 'lost';
      this.pendingCommands = [];
      this.pendingAbilityVisuals = [];
      this.emitSnapshot(true);
      this.bridge.onLost(this.getSnapshot());
    }
  }

  private addVisualEffect(
    event: GameEvent,
    previous: GameState,
    abilityTarget?: AbilityVisualTarget,
  ): void {
    let type: EffectVisualType | null = null;
    let point: { readonly x: number; readonly y: number } | null = null;
    let radius = 22;
    let heading: number | undefined;
    const now = this.time.now;
    if (event.type === 'defense-fired') {
      const defense = previous.defenses.find((candidate) => candidate.id === event.defenseId);
      if (defense !== undefined) {
        type = 'muzzle';
        const base = gridToScreen(defense.cell);
        point = { x: base.x, y: base.y - 20 };
        const projectileType = projectileTypeForDefense(defense.type);
        const targets = event.targetEnemyIds
          .map((id) => previous.enemies.find((candidate) => candidate.id === id))
          .filter((enemy): enemy is Enemy => enemy !== undefined)
          .slice(0, 8);
        const firstTarget = targets[0];
        if (firstTarget !== undefined) {
          const firstPoint = gridToScreen(firstTarget.position);
          heading = Math.atan2(firstPoint.y - point.y, firstPoint.x - point.x);
          this.defenseActivity.set(defense.id, { until: now + 150, heading });
          this.defenseHeading.set(defense.id, heading);
        }
        for (const enemy of targets) {
          const targetBase = gridToScreen(enemy.position);
          const target = {
            x: targetBase.x,
            y: targetBase.y - (enemy.archetype === 'dron' ? 18 : 5),
          };
          const duration = projectileDurationMs(projectileType, point, target, this.reducedMotion);
          this.projectileEffects.push({
            id: this.nextEffectId,
            type: projectileType,
            from: point,
            to: target,
            startedAt: now,
            duration,
            size: defense.type === 'bastion' ? 1.15 : defense.type === 'nexo' ? 0.9 : 1,
          });
          this.nextEffectId += 1;
          this.visualEffects.push({
            id: this.nextEffectId,
            type: 'hit',
            point: target,
            startedAt: now + duration,
            duration: this.reducedMotion ? 110 : 240,
            radius: defense.type === 'bastion' ? 25 : 15,
          });
          this.nextEffectId += 1;
          this.enemyFlashUntil.set(enemy.id, now + duration + 100);
        }
      }
    } else if (event.type === 'enemy-defeated') {
      const enemy = previous.enemies.find((candidate) => candidate.id === event.enemyId);
      if (enemy !== undefined) {
        type = 'explosion';
        point = gridToScreen(enemy.position);
      }
    } else if (event.type === 'enemy-infiltrated') {
      const business = this.state.businesses.find((candidate) => candidate.id === event.businessId);
      if (business !== undefined) {
        type = 'infiltration';
        point = gridToScreen(business.cell);
      }
    } else if (event.type === 'repair-completed') {
      const business = this.state.businesses.find((candidate) => candidate.id === event.businessId);
      if (business !== undefined) {
        type = 'repair';
        point = gridToScreen(business.cell);
      }
    } else if (event.type === 'business-damaged') {
      const business = this.state.businesses.find((candidate) => candidate.id === event.businessId);
      if (business !== undefined) {
        type = 'hit';
        point = { ...gridToScreen(business.cell), y: gridToScreen(business.cell).y - 14 };
        radius = 28;
      }
    } else if (event.type === 'ability-activated') {
      type = event.slot === 'Q' ? 'emp' : event.slot === 'W' ? 'barrier' : 'repair';
      radius = event.slot === 'Q' ? 72 : 44;
      if (abilityTarget?.slot === 'Q') {
        point = gridToScreen(abilityTarget.cell);
      } else if (abilityTarget?.slot === 'W') {
        const lane = this.state.lanes.find((candidate) => candidate.id === abilityTarget.laneId);
        if (lane !== undefined) point = gridToScreen(lane.goal);
      } else if (abilityTarget?.slot === 'E') {
        const business = this.state.businesses.find(
          (candidate) => candidate.id === abilityTarget.businessId,
        );
        if (business !== undefined) point = gridToScreen(business.cell);
      }
      if (point === null) {
        const affectedEnemy = previous.enemies.find((enemy) => event.affectedIds.includes(enemy.id))
          ?? this.state.enemies.find((enemy) => event.affectedIds.includes(enemy.id));
        const affectedBusiness = this.state.businesses.find((business) =>
          event.affectedIds.includes(business.id),
        );
        const affectedLane = this.state.lanes.find((lane) => event.affectedIds.includes(lane.id));
        point = affectedEnemy !== undefined
          ? gridToScreen(affectedEnemy.position)
          : affectedBusiness !== undefined
            ? gridToScreen(affectedBusiness.cell)
            : affectedLane !== undefined
              ? gridToScreen(affectedLane.goal)
              : gridToScreen({ x: 16, y: 10 });
      }
    } else if (event.type === 'barrier-intercepted') {
      const lane = this.state.lanes.find((candidate) => candidate.id === event.laneId);
      if (lane !== undefined) {
        type = 'barrier';
        point = gridToScreen(lane.goal);
        radius = 64;
      }
    }
    if (type !== null && point !== null) {
      this.visualEffects.push({
        id: this.nextEffectId,
        type,
        point,
        startedAt: this.time.now,
        duration: this.reducedMotion ? 180 : 520,
        radius,
        heading,
      });
      this.nextEffectId += 1;
    }
    if (this.visualEffects.length > 160) {
      this.visualEffects.splice(0, this.visualEffects.length - 160);
    }
    if (this.projectileEffects.length > 96) {
      this.projectileEffects.splice(0, this.projectileEffects.length - 96);
    }
  }

  private drawStaticBoard(): void {
    if (!this.terrainGraphics) return;
    this.previousRouteRevision = this.state.routeCache.revision;
    this.terrainGraphics.clear();
    const routeKeys = new Set<string>();
    for (const route of Object.values(this.state.routeCache.routes)) {
      for (const cell of route) routeKeys.add(`${cell.x}:${cell.y}`);
    }
    const businessKeys = new Set(this.state.businesses.map((business) => `${business.cell.x}:${business.cell.y}`));
    const entryKeys = new Set(this.state.lanes.map((lane) => `${lane.spawn.x}:${lane.spawn.y}`));
    const placementActive = this.selectedDefenseType !== null;

    for (let sum = 0; sum < this.state.grid.width + this.state.grid.height - 1; sum += 1) {
      for (let x = 0; x < this.state.grid.width; x += 1) {
        const y = sum - x;
        if (y < 0 || y >= this.state.grid.height) continue;
        const key = `${x}:${y}`;
        const kind: TerrainKind = businessKeys.has(key)
          ? 'business'
          : entryKeys.has(key)
            ? 'entry'
            : routeKeys.has(key)
              ? 'street'
              : 'buildable';
        drawTerrainDiamond(this.terrainGraphics, gridToScreen({ x, y }), {
          kind,
          alpha: this.usesIllustratedBattlefield
            ? kind === 'buildable'
              ? placementActive
                ? 0.3
                : 0.16
              : kind === 'street'
                ? placementActive
                  ? 0.34
                  : 0.26
                : kind === 'business'
                  ? 0.42
                  : 0.56
            : kind === 'buildable'
              ? 0.72
              : 0.94,
        });
      }
    }
    const phase = (this.state.tick % 180) / 180;
    for (const lane of this.state.lanes) {
      drawRouteIndicator(
        this.terrainGraphics,
        this.state.routeCache.routes[lane.id].map((cell) => gridToScreen(cell)),
        {
          alpha: this.usesIllustratedBattlefield ? 0.46 : 0.32,
          thickness: this.usesIllustratedBattlefield ? 1.35 : 1,
          dashLength: 4,
          gap: 8,
          phase,
          showEndpoints: true,
        },
      );
    }
  }

  private renderDynamic(now: number): void {
    if (!this.entityGraphics || !this.effectGraphics) return;
    this.entityGraphics.clear();
    this.towerShadowGraphics.clear();
    this.towerOverlayGraphics.clear();
    this.effectGraphics.clear();
    this.previewTowerSprite?.setVisible(false).setActive(false);

    const selected = this.state.defenses.find((defense) => defense.id === this.selectedDefenseId);
    if (selected !== undefined) this.drawSelectionRange(selected);

    const items: RenderItem[] = [];
    for (const business of this.state.businesses) {
      const point = gridToScreen(business.cell);
      const variant = this.state.businesses.indexOf(business);
      items.push({
        depth: getIsoDepth(business.cell, 8),
        draw: () => drawUrbanBuilding(this.entityGraphics, point, {
          condition: business.condition,
          accent: business.laneId === 'poniente'
            ? CEUTIO_COLORS.seaLight
            : business.laneId === 'norte'
              ? CEUTIO_COLORS.sun
              : CEUTIO_COLORS.bougainvillea,
          variant,
          pulse: (this.state.tick % 150) / 150,
          reducedMotion: this.reducedMotion,
        }),
      });
    }
    const activeDefenseIds = new Set(this.state.defenses.map((defense) => defense.id));
    this.releaseUnusedTowerSprites(activeDefenseIds);
    for (const defense of this.state.defenses) {
      const point = gridToScreen(defense.cell);
      const activity = this.defenseActivity.get(defense.id);
      const firingKick = activity === undefined ? 0 : Math.max(0, (activity.until - now) / 150);
      const aimAngle = activity?.heading ?? this.defenseHeading.get(defense.id);
      const usesRaster = this.syncTowerSprite(defense, point, aimAngle, firingKick);
      if (usesRaster) {
        const markerOptions = {
          level: defense.level,
          selected: defense.id === this.selectedDefenseId,
          pulse: (this.state.tick % 90) / 90,
          reducedMotion: this.reducedMotion,
        } as const;
        drawTowerShadow(this.towerShadowGraphics, defense.type, point, markerOptions);
        drawTowerMarker(this.towerOverlayGraphics, defense.type, point, markerOptions);
      } else {
        items.push({
          depth: getIsoDepth(defense.cell, 16),
          draw: () => drawTower(this.entityGraphics, defense.type, { x: point.x, y: point.y - 4 }, {
            level: defense.level,
            selected: defense.id === this.selectedDefenseId,
            pulse: (this.state.tick % 90) / 90,
            aimAngle,
            activity: firingKick,
            reducedMotion: this.reducedMotion,
          }),
        });
      }
    }
    for (const enemy of this.state.enemies) {
      const point = gridToScreen(enemy.position);
      const motionPhase = (this.state.tick / 36 + phaseOffsetFromId(enemy.id)) % 1;
      const motion = sampleEnemyMotion(enemy.archetype, motionPhase, this.reducedMotion);
      items.push({
        depth: getIsoDepth(enemy.position, enemy.archetype === 'dron' ? 28 : 10),
        draw: () => drawEnemy(this.entityGraphics, enemy.archetype, {
          x: point.x,
          y: point.y - (enemy.archetype === 'dron' ? 18 : 4) + motion.bob,
        }, {
          heading: enemyHeading(enemy, this.state) + motion.sway,
          scale: enemy.archetype === 'comandante' ? 1.35 : 0.82,
          healthRatio: enemy.health / enemy.maxHealth,
          stunned: enemy.stunRemaining > 0,
          slowed: enemy.slowRemaining > 0,
          damageFlash: this.enemyFlashUntil.has(enemy.id)
            ? Math.max(0, Math.min(1, ((this.enemyFlashUntil.get(enemy.id) ?? 0) - now) / 100))
            : 0,
          motionPhase: motion.rotorPhase,
          reducedMotion: this.reducedMotion,
        }),
      });
    }
    items.sort((left, right) => left.depth - right.depth);
    for (const item of items) item.draw();

    this.drawActiveBarriers();

    if (this.hoveredCell !== null) {
      const point = gridToScreen(this.hoveredCell);
      drawTerrainDiamond(this.entityGraphics, point, {
        kind: this.selectedDefenseType === null ? 'buildable' : 'entry',
        alpha: 0.32,
        selected: true,
      });
      if (this.selectedDefenseType !== null) {
        if (!this.syncPreviewTowerSprite(this.selectedDefenseType, point)) {
          drawTower(this.entityGraphics, this.selectedDefenseType, { x: point.x, y: point.y - 4 }, {
            alpha: 0.55,
            pulse: (this.state.tick % 60) / 60,
          });
        }
      }
    }

    this.visualEffects = this.visualEffects.filter((effect) => now - effect.startedAt < effect.duration);
    for (const effect of this.visualEffects) {
      if (now < effect.startedAt) continue;
      drawEffect(this.effectGraphics, effect.type, effect.point, {
        progress: (now - effect.startedAt) / effect.duration,
        radius: effect.radius,
        reducedMotion: this.reducedMotion,
        heading: effect.heading,
      });
    }
    this.projectileEffects = this.projectileEffects.filter(
      (projectile) => now - projectile.startedAt < projectile.duration,
    );
    for (const projectile of this.projectileEffects) {
      const sample = sampleProjectile(
        projectile.from,
        projectile.to,
        (now - projectile.startedAt) / projectile.duration,
        projectile.type,
        this.reducedMotion,
      );
      drawProjectile(this.effectGraphics, projectile.type, sample.point, {
        angle: sample.angle,
        target: projectile.type === 'arc' ? projectile.to : undefined,
        size: projectile.size,
        alpha: 1 - sample.progress * 0.12,
        phase: sample.progress,
      });
    }
    for (const [enemyId, until] of this.enemyFlashUntil) {
      if (until <= now) this.enemyFlashUntil.delete(enemyId);
    }
    for (const [defenseId, activity] of this.defenseActivity) {
      if (activity.until <= now) this.defenseActivity.delete(defenseId);
    }
    for (const defenseId of this.defenseHeading.keys()) {
      if (!activeDefenseIds.has(defenseId)) this.defenseHeading.delete(defenseId);
    }

    const preview = previewNextWave(this.state);
    const phase = this.state.wave.phase === 'rest'
      ? `SIG. OLEADA ${preview.wave} // ${preview.enemyCount} CONTACTOS · P${preview.laneCounts.poniente} M${preview.laneCounts.norte} F${preview.laneCounts.sur} · ${Math.max(0, this.state.wave.restRemaining).toFixed(1)} s`
      : `OLEADA ${this.state.wave.number} // ${this.state.enemies.length + this.state.wave.spawnRemaining} contactos`;
    this.phaseText.setText(this.mode === 'paused' ? 'OPERACIÓN EN PAUSA' : phase);
  }

  private drawSelectionRange(defense: Defense): void {
    const point = gridToScreen(defense.cell);
    const range = DEFENSE_CONFIG[defense.type].levels[defense.level].range;
    this.entityGraphics.lineStyle(1.5, CEUTIO_COLORS.sun, 0.5);
    this.entityGraphics.strokeEllipse(
      point.x,
      point.y,
      range * DEFAULT_ISO_LAYOUT.tileWidth * ISO_EUCLIDEAN_RANGE_SCALE,
      range * DEFAULT_ISO_LAYOUT.tileHeight * ISO_EUCLIDEAN_RANGE_SCALE,
    );
  }

  private drawActiveBarriers(): void {
    for (const lane of this.state.lanes) {
      const remaining = this.state.barriers[lane.id];
      if (remaining <= 0) continue;
      const pulse = this.reducedMotion
        ? 0.04
        : 0.04 + (Math.sin((this.state.tick / 45) * Math.PI * 2) + 1) * 0.025;
      drawEffect(this.effectGraphics, 'barrier', gridToScreen(lane.goal), {
        progress: pulse,
        radius: 48,
        alpha: 0.55 + Math.min(1, remaining / BARRIER_DURATION) * 0.35,
        reducedMotion: this.reducedMotion,
      });
    }
  }

  private syncTowerSprite(
    defense: Defense,
    point: { readonly x: number; readonly y: number },
    aimAngle: number | undefined,
    activity: number,
  ): boolean {
    const asset = TOWER_RASTER_ASSETS[defense.type];
    if (!this.textures.exists(asset.key)) return false;

    let sprite = this.towerSprites.get(defense.id);
    if (sprite === undefined) {
      sprite = this.availableTowerSprites.pop() ?? this.add.image(0, 0, asset.key);
      this.towerSprites.set(defense.id, sprite);
    }
    if (sprite.texture.key !== asset.key) sprite.setTexture(asset.key);

    const pose = getTowerSpritePose(defense.type, {
      level: defense.level,
      aimAngle,
      activity,
      reducedMotion: this.reducedMotion,
    });
    const sourceSize = Math.max(1, sprite.width, sprite.height);
    sprite
      .setActive(true)
      .setVisible(true)
      .setOrigin(0.5, 0.88)
      .setPosition(point.x + pose.offsetX, point.y + pose.offsetY)
      .setScale(pose.displaySize / sourceSize)
      .setRotation(pose.rotation)
      .setFlipX(pose.flipX)
      .setAlpha(pose.alpha)
      .setDepth(TOWER_SPRITE_DEPTH_BASE + getIsoDepth(defense.cell, 16));
    sprite.setData('defenseId', defense.id);
    sprite.setData('defenseType', defense.type);
    return true;
  }

  private syncPreviewTowerSprite(
    type: DefenseType,
    point: { readonly x: number; readonly y: number },
  ): boolean {
    const asset = TOWER_RASTER_ASSETS[type];
    if (!this.textures.exists(asset.key)) return false;
    const sprite = this.previewTowerSprite ?? this.add.image(0, 0, asset.key);
    this.previewTowerSprite = sprite;
    if (sprite.texture.key !== asset.key) sprite.setTexture(asset.key);
    const pose = getTowerSpritePose(type, { alpha: 0.62, reducedMotion: this.reducedMotion });
    const sourceSize = Math.max(1, sprite.width, sprite.height);
    sprite
      .setActive(true)
      .setVisible(true)
      .setOrigin(0.5, 0.88)
      .setPosition(point.x, point.y + pose.offsetY)
      .setScale(pose.displaySize / sourceSize)
      .setRotation(0)
      .setFlipX(false)
      .setAlpha(pose.alpha)
      .setDepth(1_840);
    return true;
  }

  private releaseUnusedTowerSprites(activeDefenseIds: ReadonlySet<string>): void {
    for (const [defenseId, sprite] of this.towerSprites) {
      if (activeDefenseIds.has(defenseId)) continue;
      this.towerSprites.delete(defenseId);
      sprite.setVisible(false).setActive(false);
      this.availableTowerSprites.push(sprite);
    }
  }

  private releaseAllTowerSprites(): void {
    for (const sprite of this.towerSprites.values()) {
      sprite.setVisible(false).setActive(false);
      this.availableTowerSprites.push(sprite);
    }
    this.towerSprites.clear();
    this.previewTowerSprite?.setVisible(false).setActive(false);
  }

  private emitSnapshot(force: boolean): void {
    if (!this.sys.isActive()) return;
    const now = this.time.now;
    if (!force && now - this.lastSnapshotAt < 100) return;
    this.lastSnapshotAt = now;
    this.bridge.onSnapshot(this.getSnapshot());
  }
}

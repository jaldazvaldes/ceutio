import Phaser from 'phaser';

import './styles.css';
import { GameScene, type RuntimeSnapshot } from './app/GameScene';
import { SynthAudio } from './audio/SynthAudio';
import {
  ABILITY_COOLDOWN,
  DEFENSE_CONFIG,
  SELL_REFUND_RATIO,
  calculateIncomePerSecond,
  createMatchTelemetry,
  getDefenseInvestedCost,
  getDistrictStates,
  previewNextWave,
  recordMatchTelemetry,
  type AbilitySlot,
  type DefenseType,
  type GameEvent,
  type MatchTelemetry,
} from './game';
import {
  createPersistenceAdapter,
  observeSystemReducedMotion,
  systemPrefersReducedMotion,
} from './platform';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './render/iso';
import {
  createUiController,
  type AbilityId,
  type UiBusinessRow,
  type UiMode,
  type UiRenderModel,
} from './ui';

const DEFENSE_LABELS: Readonly<Record<DefenseType, string>> = {
  vigia: 'Vigía',
  bastion: 'Bastión',
  alboran: 'Alborán',
  nexo: 'Nexo',
};

const DISTRICT_LABELS = {
  poniente: 'Distrito Poniente',
  norte: 'Distrito Miramar',
  sur: 'Distrito del Foso',
} as const;

const ABILITY_TO_SLOT: Readonly<Record<AbilityId, AbilitySlot>> = {
  emp: 'Q',
  barrier: 'W',
  repair: 'E',
};

const DISTRICT_BONUS_LABELS = {
  income: 'ingreso',
  'ability-cooldown': 'recarga',
  'defense-damage': 'daño defensivo',
} as const;

const DISTRICT_STATUS_LABELS = {
  active: 'Activo',
  degraded: 'Degradado',
  fallen: 'Caído',
} as const;

const persistence = createPersistenceAdapter();
let persisted = persistence.load();
let effectiveReducedMotion = persisted.reducedMotion || systemPrefersReducedMotion();
const audio = new SynthAudio({ muted: !persisted.audioEnabled, volume: 0.68 });
const ui = createUiController();
let scene: GameScene | null = null;
let lastSnapshot: RuntimeSnapshot | null = null;
let transientOverlay: 'settings' | 'help' | null = null;
let resumeAfterOverlay = false;
let resultModel: UiRenderModel['result'];
let matchTelemetry: MatchTelemetry = createMatchTelemetry();

function activeUiMode(snapshot: RuntimeSnapshot): UiMode {
  if (transientOverlay !== null) return transientOverlay;
  if (snapshot.mode === 'menu') return 'menu';
  if (snapshot.mode === 'paused') return 'pause';
  if (snapshot.mode === 'lost') return 'result';
  return 'game';
}

function repairCost(condition: number): number {
  return Math.ceil(Math.min(25, Math.max(0, 100 - condition)) * 2.4);
}

function businessRows(snapshot: RuntimeSnapshot): readonly UiBusinessRow[] {
  const districts = getDistrictStates(snapshot.state.businesses);
  const incomeMultiplier = districts.find((district) => district.bonusKind === 'income')?.multiplier ?? 1;
  return snapshot.state.businesses.map((business) => {
    const queued = snapshot.state.repairQueue.some((job) => job.businessId === business.id);
    const district = districts.find((candidate) => candidate.laneId === business.laneId);
    const bonusPercent = district === undefined ? 0 : Math.round((district.multiplier - 1) * 100);
    return {
      id: business.id,
      name: business.name,
      district: DISTRICT_LABELS[business.laneId],
      districtStatus: district?.status,
      districtBonus: district === undefined
        ? undefined
        : `${DISTRICT_STATUS_LABELS[district.status]} · ${DISTRICT_BONUS_LABELS[district.bonusKind]} +${bonusPercent}%`,
      condition: business.condition,
      income: business.baseIncomePerSecond * (business.condition / 100) * incomeMultiplier,
      repairCost: repairCost(business.condition),
      repairing: queued,
      canRepair:
        snapshot.mode === 'playing' &&
        !queued &&
        business.condition < 100 &&
        snapshot.state.credits >= repairCost(business.condition),
    };
  });
}

function uiModel(snapshot: RuntimeSnapshot): UiRenderModel {
  const selected = snapshot.state.defenses.find((defense) => defense.id === snapshot.selectedDefenseId);
  const income = calculateIncomePerSecond(snapshot.state.businesses);
  const districts = getDistrictStates(snapshot.state.businesses);
  const activeDistricts = districts.filter((district) => district.status === 'active').length;
  const integrity = snapshot.state.urbanIntegrity;
  const commander = snapshot.state.enemies.find((enemy) => enemy.archetype === 'comandante');
  const cityStatus = commander !== undefined
    ? {
        title: 'Enlace de mando hostil',
        message: `Sus aliados en ${DISTRICT_LABELS[commander.laneId]} reciben 30% menos daño.`,
        tone: 'danger' as const,
      }
    : activeDistricts === districts.length
      ? {
          title: 'Bonos operativos',
          message: 'Los tres distritos trabajan a pleno rendimiento.',
          tone: 'neutral' as const,
        }
      : districts.some((district) => district.status === 'fallen')
        ? {
            title: 'Distrito caído',
            message: 'Repara sus negocios para recuperar el bono perdido.',
            tone: 'danger' as const,
          }
        : {
            title: 'Bonos degradados',
            message: 'Reparar por encima del 70% reactiva su potencia.',
            tone: 'warning' as const,
          };
  const preview = previewNextWave(snapshot.state);
  const laneBriefing = `PON ${preview.laneCounts.poniente} · MIR ${preview.laneCounts.norte} · FOS ${preview.laneCounts.sur}`;
  const priorityThreats = [
    preview.archetypeCounts.comandante > 0 ? 'COMANDANTE' : null,
    preview.archetypeCounts.blindado > 0 ? `${preview.archetypeCounts.blindado} blindados` : null,
    preview.archetypeCounts.dron > 0 ? `${preview.archetypeCounts.dron} drones` : null,
  ].filter((label): label is string => label !== null).join(' · ');
  const telemetryBriefing = `Bajas ${matchTelemetry.defeated} · Brechas ${matchTelemetry.infiltrations} · Recompensas ${matchTelemetry.rewards}`;
  const selection = selected === undefined
    ? snapshot.state.wave.phase === 'rest'
      ? {
          title: `Próxima oleada ${preview.wave} // ${preview.enemyCount} contactos`,
          detail: `${laneBriefing}${priorityThreats === '' ? '' : ` · ${priorityThreats}`} // ${telemetryBriefing}`,
        }
      : {
          title: `Oleada ${snapshot.state.wave.number} // ${snapshot.state.enemies.length + snapshot.state.wave.spawnRemaining} contactos`,
          detail: `${telemetryBriefing} · Disparos ${matchTelemetry.shots}`,
        }
    : {
        title: `${DEFENSE_LABELS[selected.type]} // Nivel ${selected.level}`,
        detail: `Daño ${DEFENSE_CONFIG[selected.type].levels[selected.level].damage} · Alcance ${DEFENSE_CONFIG[selected.type].levels[selected.level].range.toFixed(1)}`,
        canUpgrade:
          selected.level < 3 &&
          snapshot.state.credits >= (DEFENSE_CONFIG[selected.type].levels[selected.level].upgradeCost ?? Number.POSITIVE_INFINITY),
        upgradeCost: DEFENSE_CONFIG[selected.type].levels[selected.level].upgradeCost ?? undefined,
        canSell: snapshot.mode === 'playing',
        sellValue: Math.floor(getDefenseInvestedCost(selected.type, selected.level) * SELL_REFUND_RATIO),
      };

  return {
    mode: activeUiMode(snapshot),
    hud: {
      credits: snapshot.state.credits,
      wave: snapshot.state.wave.number,
      score: snapshot.state.score,
      integrity,
      income,
      activeBusinesses: activeDistricts,
      totalBusinesses: districts.length,
      speed: snapshot.speed,
    },
    businesses: businessRows(snapshot),
    defenses: {
      vigia: {
        cost: DEFENSE_CONFIG.vigia.placementCost,
        enabled: snapshot.mode === 'playing' && snapshot.state.credits >= DEFENSE_CONFIG.vigia.placementCost,
        selected: snapshot.selectedDefenseType === 'vigia',
      },
      bastion: {
        cost: DEFENSE_CONFIG.bastion.placementCost,
        enabled: snapshot.mode === 'playing' && snapshot.state.credits >= DEFENSE_CONFIG.bastion.placementCost,
        selected: snapshot.selectedDefenseType === 'bastion',
      },
      alboran: {
        cost: DEFENSE_CONFIG.alboran.placementCost,
        enabled: snapshot.mode === 'playing' && snapshot.state.credits >= DEFENSE_CONFIG.alboran.placementCost,
        selected: snapshot.selectedDefenseType === 'alboran',
      },
      nexo: {
        cost: DEFENSE_CONFIG.nexo.placementCost,
        enabled: snapshot.mode === 'playing' && snapshot.state.credits >= DEFENSE_CONFIG.nexo.placementCost,
        selected: snapshot.selectedDefenseType === 'nexo',
      },
    },
    abilities: {
      emp: {
        cooldownRemaining: snapshot.state.abilityCooldowns.Q,
        cooldownTotal: ABILITY_COOLDOWN.Q,
        enabled: snapshot.mode === 'playing',
      },
      barrier: {
        cooldownRemaining: snapshot.state.abilityCooldowns.W,
        cooldownTotal: ABILITY_COOLDOWN.W,
        enabled: snapshot.mode === 'playing',
      },
      repair: {
        cooldownRemaining: snapshot.state.abilityCooldowns.E,
        cooldownTotal: ABILITY_COOLDOWN.E,
        enabled: snapshot.mode === 'playing' && snapshot.state.businesses.some((business) => business.condition < 100),
      },
    },
    selectedDefense: snapshot.selectedDefenseType,
    selection,
    placementStatus: snapshot.targetingAbility !== null
      ? `Protocolo ${snapshot.targetingAbility}: selecciona objetivo`
      : snapshot.selectedDefenseType !== null
        ? `${DEFENSE_LABELS[snapshot.selectedDefenseType]} listo para desplegar`
        : 'Selecciona una defensa',
    cityStatus,
    menu: { bestScore: persisted.bestScore, maxWave: persisted.maxWave },
    result: resultModel,
    audioEnabled: persisted.audioEnabled,
    reducedMotion: effectiveReducedMotion,
  };
}

function renderSnapshot(snapshot: RuntimeSnapshot): void {
  lastSnapshot = snapshot;
  ui.render(uiModel(snapshot));
}

function playEvents(events: readonly GameEvent[]): void {
  let shots = 0;
  for (const event of events) {
    if (event.type === 'defense-fired' && shots < 2) {
      const defense = lastSnapshot?.state.defenses.find((candidate) => candidate.id === event.defenseId);
      audio.playShot(defense?.type ?? 'vigia', { gain: 0.48 });
      shots += 1;
    } else if (event.type === 'enemy-defeated') {
      audio.playHit({ gain: 0.32 });
    } else if (event.type === 'enemy-infiltrated') {
      audio.playInfiltration({ gain: 0.9 });
      ui.announce(`Brecha en el flanco ${event.laneId}.`, 'assertive');
    } else if (event.type === 'repair-completed') {
      audio.playRepair({ gain: 0.65 });
    } else if (event.type === 'ability-activated') {
      const voice = event.slot === 'W' ? 'barrier' : event.slot === 'E' ? 'emergency-repair' : 'emp';
      audio.playAbility(voice, { gain: 0.78 });
    } else if (event.type === 'wave-started') {
      audio.playWave({ gain: 0.8 });
      ui.announce(`Comienza la oleada ${event.wave}.`);
    } else if (event.type === 'game-lost') {
      audio.playGameOver({ gain: 0.95 });
    }
  }
}

function openOverlay(mode: 'settings' | 'help'): void {
  transientOverlay = mode;
  resumeAfterOverlay = scene?.getSnapshot().mode === 'playing';
  if (resumeAfterOverlay) scene?.pause();
  if (lastSnapshot !== null) renderSnapshot(lastSnapshot);
}

function closeOverlay(): void {
  transientOverlay = null;
  if (resumeAfterOverlay) scene?.resume();
  resumeAfterOverlay = false;
  if (scene !== null) renderSnapshot(scene.getSnapshot());
}

function resumeOperation(): void {
  scene?.resume();
  if (persisted.audioEnabled) {
    void audio.unlock().then(() => audio.startAmbience());
  }
}

ui.setActions({
  onStart: () => {
    void audio.unlock().then(() => audio.startAmbience());
    resultModel = undefined;
    matchTelemetry = createMatchTelemetry();
    scene?.startNewRun(Date.now());
  },
  onPause: () => scene?.pause(),
  onResume: resumeOperation,
  onRestart: () => {
    void audio.unlock().then(() => audio.startAmbience());
    resultModel = undefined;
    matchTelemetry = createMatchTelemetry();
    scene?.startNewRun(Date.now());
  },
  onReturnToMenu: () => {
    resultModel = undefined;
    scene?.returnToMenu();
    audio.stopAmbience(0.35);
  },
  onOpenSettings: () => openOverlay('settings'),
  onCloseSettings: closeOverlay,
  onOpenHelp: () => openOverlay('help'),
  onCloseHelp: closeOverlay,
  onAudioChange: (enabled) => {
    persisted = persistence.patch({ audioEnabled: enabled });
    audio.setMuted(!enabled);
    if (enabled) void audio.unlock().then(() => audio.startAmbience());
  },
  onReducedMotionChange: (enabled) => {
    persisted = persistence.patch({ reducedMotion: enabled });
    effectiveReducedMotion = enabled;
    scene?.setReducedMotion(enabled);
  },
  onSpeedChange: () => scene?.cycleSpeed(),
  onDefenseSelect: (defense) => scene?.selectDefense(defense),
  onAbilityActivate: (ability) => scene?.selectAbility(ABILITY_TO_SLOT[ability]),
  onUpgrade: () => scene?.upgradeSelected(),
  onSell: () => scene?.sellSelected(),
  onCancel: () => scene?.cancelOrder(),
  onRepairBusiness: (businessId) => scene?.repairBusiness(businessId),
});

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-canvas',
  width: LOGICAL_WIDTH,
  height: LOGICAL_HEIGHT,
  backgroundColor: '#06171f',
  render: {
    antialias: true,
    roundPixels: false,
    powerPreference: 'high-performance',
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
  },
  input: {
    keyboard: {
      capture: [Phaser.Input.Keyboard.KeyCodes.SPACE],
    },
  },
  scene: [GameScene],
});

game.events.once(Phaser.Core.Events.READY, () => {
  scene = game.scene.getScene('GameScene') as GameScene;
  scene.setReducedMotion(effectiveReducedMotion);
  scene.setBridge({
    onSnapshot: renderSnapshot,
    onEvents: (events) => {
      matchTelemetry = recordMatchTelemetry(matchTelemetry, events);
      playEvents(events);
    },
    onPauseRequested: () => scene?.togglePause(),
    onLost: (snapshot) => {
      const record = persistence.recordRun(snapshot.state.score, snapshot.state.wave.number);
      persisted = record.state;
      resultModel = {
        score: snapshot.state.score,
        wave: snapshot.state.wave.number,
        durationSeconds: snapshot.state.elapsed,
        bestScore: persisted.bestScore,
        isNewBest: record.isNewBest,
        reason: 'La integridad de los seis negocios alcanzó cero.',
      };
      renderSnapshot(snapshot);
    },
    onMessage: (message, tone) => {
      ui.announce(message, tone === 'danger' ? 'assertive' : 'polite');
    },
  });
  renderSnapshot(scene.getSnapshot());
});

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || scene === null || event.repeat) return;
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  const snapshot = scene.getSnapshot();
  if (transientOverlay !== null) return;

  if (event.key === 'Enter') {
    if (snapshot.mode === 'menu' || snapshot.mode === 'lost') {
      event.preventDefault();
      void audio.unlock().then(() => audio.startAmbience());
      resultModel = undefined;
      matchTelemetry = createMatchTelemetry();
      scene.startNewRun(Date.now());
    }
    return;
  }
  if (snapshot.mode === 'menu' || snapshot.mode === 'lost') return;

  const normalized = event.key.toLowerCase();
  if (snapshot.mode === 'paused') {
    if (normalized === 'escape') {
      event.preventDefault();
      resumeOperation();
    }
    return;
  }
  if (normalized >= '1' && normalized <= '4') {
    event.preventDefault();
    scene.selectDefenseByHotkey(Number(normalized) - 1);
  } else if (normalized === 'q' || normalized === 'w' || normalized === 'e') {
    event.preventDefault();
    scene.selectAbility(normalized.toUpperCase() as AbilitySlot);
  } else if (normalized === 'u') {
    event.preventDefault();
    scene.upgradeSelected();
  } else if (normalized === 'x') {
    event.preventDefault();
    scene.sellSelected();
  } else if (event.code === 'Space') {
    event.preventDefault();
    scene.cycleSpeed();
  } else if (normalized === 'escape') {
    event.preventDefault();
    if (snapshot.selectedDefenseType !== null || snapshot.targetingAbility !== null) scene.cancelOrder();
    else scene.togglePause();
  }
});

document.addEventListener('pointerdown', () => {
  void audio.unlock();
}, { once: true });

document.addEventListener('visibilitychange', () => {
  if (document.hidden && scene?.getSnapshot().mode === 'playing') {
    scene.pause();
    void audio.suspend();
  }
});

const stopMotionObserver = observeSystemReducedMotion((reduced) => {
  if (!persisted.reducedMotion) {
    effectiveReducedMotion = reduced;
    scene?.setReducedMotion(reduced);
    ui.setReducedMotion(reduced);
  }
});

window.addEventListener('beforeunload', () => {
  stopMotionObserver();
  ui.destroy();
  void audio.dispose();
  game.destroy(true);
});

if (import.meta.env.DEV) {
  Object.defineProperty(window, '__CEUTIO_TEST__', {
    configurable: true,
    value: {
      snapshot: (): RuntimeSnapshot | null => scene?.getSnapshot() ?? null,
      start: (seed = 0xce0710): void => scene?.startNewRun(seed),
      pause: (): void => scene?.pause(),
      resume: (): void => scene?.resume(),
      selectDefense: (type: DefenseType): void => scene?.selectDefense(type),
      forceLoss: (): void => scene?.forceLossForTest(),
    },
  });
}

declare global {
  interface Window {
    readonly __CEUTIO_TEST__?: {
      readonly snapshot: () => RuntimeSnapshot | null;
      readonly start: (seed?: number) => void;
      readonly pause: () => void;
      readonly resume: () => void;
      readonly selectDefense: (type: DefenseType) => void;
      readonly forceLoss: () => void;
    };
  }
}

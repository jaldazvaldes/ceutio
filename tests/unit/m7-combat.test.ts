import { describe, expect, it } from 'vitest';

import {
  DEFENSE_CONFIG,
  createGame,
  createMatchTelemetry,
  deriveCombatTelemetry,
  previewNextWave,
  recordMatchTelemetry,
} from '../../src/game';
import type { GameEvent, GameState } from '../../src/game';
import { advanceWaveAndSpawn } from '../../src/game/waves';

function restBeforeWave(seed: number, completedWave: number): GameState {
  return {
    ...createGame(seed),
    wave: {
      phase: 'rest',
      number: completedWave,
      restRemaining: 0.01,
      spawnRemaining: 0,
      spawnCooldown: 0,
      spawnedCount: 0,
    },
  };
}

describe('M7 combat alpha', () => {
  it('previews the complete next wave exactly and reproduces it for a seed', () => {
    const state = restBeforeWave(77, 4);
    const first = previewNextWave(state);
    const second = previewNextWave(state);
    expect(first).toEqual(second);
    expect(first.exact).toBe(true);
    expect(first.wave).toBe(5);
    expect(first.archetypeCounts.comandante).toBe(1);

    const started = advanceWaveAndSpawn(state, 100).state;
    expect(started.enemies.map((enemy) => ({ archetype: enemy.archetype, laneId: enemy.laneId }))).toEqual(
      first.entries,
    );
  });

  it('introduces all threat families by wave six and keeps early scaling finite', () => {
    const sixth = previewNextWave(restBeforeWave(91, 5));
    expect(sixth.archetypeCounts.explorador).toBeGreaterThan(0);
    expect(sixth.archetypeCounts.asalto).toBeGreaterThan(0);
    expect(sixth.archetypeCounts.blindado).toBeGreaterThan(0);
    expect(sixth.archetypeCounts.saboteador).toBeGreaterThan(0);
    expect(sixth.archetypeCounts.dron).toBeGreaterThan(0);
    expect(sixth.archetypeCounts.ingeniero).toBeGreaterThan(0);
    expect(Object.values(sixth.archetypeCounts).every(Number.isFinite)).toBe(true);
    expect(sixth.enemyCount).toBeLessThanOrEqual(120);

    const farFuture = previewNextWave(restBeforeWave(91, 9_999));
    expect(farFuture.enemyCount).toBe(120);
    expect(farFuture.spawnInterval).toBeGreaterThanOrEqual(0.25);
    expect(Object.values(farFuture.archetypeCounts).every(Number.isFinite)).toBe(true);
  });

  it('gives every defense an observable and non-overlapping combat role', () => {
    const vigia = DEFENSE_CONFIG.vigia.levels[1];
    const bastion = DEFENSE_CONFIG.bastion.levels[1];
    const alboran = DEFENSE_CONFIG.alboran.levels[1];
    const nexo = DEFENSE_CONFIG.nexo.levels[1];

    expect(vigia.cooldown).toBeLessThan(bastion.cooldown);
    expect(bastion.armorPierce).toBeGreaterThan(0);
    expect(bastion.damage).toBeGreaterThan(vigia.damage);
    expect(alboran.splashRadius).toBeGreaterThan(0);
    expect(nexo.slowDuration).toBeGreaterThan(0);
    expect(vigia.splashRadius).toBe(0);
    expect(vigia.slowDuration).toBe(0);
  });

  it('reduces local event telemetry immutably without a backend', () => {
    const events: readonly GameEvent[] = [
      { type: 'defense-fired', defenseId: 'v-1', targetEnemyIds: ['e-1', 'e-2'], damage: 11 },
      { type: 'enemy-defeated', enemyId: 'e-1', reward: 10, score: 12 },
      { type: 'enemy-infiltrated', enemyId: 'e-2', laneId: 'sur', businessId: 'b-1', damage: 7 },
      { type: 'ability-activated', slot: 'Q', affectedIds: ['e-2'] },
    ];
    const initial = createMatchTelemetry();
    const recorded = recordMatchTelemetry(initial, events);
    expect(initial).toEqual(createMatchTelemetry());
    expect(recorded).toMatchObject({ steps: 1, shots: 1, defeated: 1, rewards: 10, businessDamage: 7 });

    const reading = deriveCombatTelemetry(createGame(12), events);
    expect(reading.latestStep).toMatchObject({ shots: 1, targetedEnemies: 2, abilitiesUsed: 1 });
    expect(reading.defenses.map((defense) => defense.role)).toEqual([
      'rapid-response',
      'anti-armour',
      'area-denial',
      'control',
    ]);
  });
});

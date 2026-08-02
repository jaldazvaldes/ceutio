import { expect, test, type Page } from '@playwright/test';

type AbilitySlot = 'Q' | 'W' | 'E';
type RuntimeMode = 'menu' | 'playing' | 'paused' | 'lost';

interface TestBusiness {
  readonly id: string;
  readonly name: string;
  readonly condition: number;
}

interface TestSnapshot {
  readonly mode: RuntimeMode;
  readonly speed: 1 | 2;
  readonly selectedDefenseType: string | null;
  readonly selectedDefenseId: string | null;
  readonly targetingAbility: AbilitySlot | null;
  readonly state: {
    readonly tick: number;
    readonly elapsed: number;
    readonly status: 'running' | 'lost';
    readonly credits: number;
    readonly score: number;
    readonly urbanIntegrity: number;
    readonly defenses: readonly { readonly id: string; readonly level: number }[];
    readonly enemies: readonly { readonly id: string; readonly stunRemaining: number }[];
    readonly businesses: readonly TestBusiness[];
    readonly repairQueue: readonly {
      readonly id: string;
      readonly businessId: string;
      readonly conditionToRestore: number;
      readonly remainingDuration: number;
      readonly cost: number;
    }[];
    readonly abilityCooldowns: Readonly<Record<AbilitySlot, number>>;
    readonly barriers: Readonly<Record<'poniente' | 'norte' | 'sur', number>>;
  };
}

interface RectSnapshot {
  readonly x: number;
  readonly y: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

const runtimeErrors = new WeakMap<Page, string[]>();

async function snapshot(page: Page): Promise<TestSnapshot> {
  return page.evaluate(() => {
    const value = window.__CEUTIO_TEST__?.snapshot();
    if (value === null || value === undefined) throw new Error('CEUTIO test bridge is unavailable.');
    return value as TestSnapshot;
  });
}

async function startGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Iniciar operación/i }).click();
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');
}

async function enableFastSpeed(page: Page): Promise<void> {
  const current = await snapshot(page);
  if (current.speed === 1) await page.keyboard.press('Space');
  await expect.poll(async () => (await snapshot(page)).speed).toBe(2);
}

async function clickIsoCell(page: Page, x: number, y: number): Promise<void> {
  const canvas = page.locator('#game-canvas canvas');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('Game canvas is not visible.');
  const logicalX = 384 + (x - y) * 16;
  const logicalY = 120 + (x + y) * 8;
  await canvas.click({
    position: {
      x: (logicalX / 960) * box.width,
      y: (logicalY / 640) * box.height,
    },
  });
}

async function waitForDamagedBusiness(page: Page, timeout = 30_000): Promise<TestBusiness> {
  await expect
    .poll(
      async () => (await snapshot(page)).state.businesses.some((business) => business.condition < 100),
      { timeout, intervals: [100, 250, 500] },
    )
    .toBe(true);
  const business = (await snapshot(page)).state.businesses
    .filter((candidate) => candidate.condition < 100)
    .sort((left, right) => left.condition - right.condition)[0];
  if (business === undefined) throw new Error('A damaged business disappeared before it could be asserted.');
  return business;
}

function expectContained(inner: RectSnapshot, outer: RectSnapshot, label: string): void {
  const tolerance = 1;
  expect(inner.width, `${label} must have a measurable width`).toBeGreaterThan(0);
  expect(inner.height, `${label} must have a measurable height`).toBeGreaterThan(0);
  expect(inner.x, `${label} extends beyond the left boundary`).toBeGreaterThanOrEqual(outer.x - tolerance);
  expect(inner.y, `${label} extends beyond the top boundary`).toBeGreaterThanOrEqual(outer.y - tolerance);
  expect(inner.right, `${label} extends beyond the right boundary`).toBeLessThanOrEqual(outer.right + tolerance);
  expect(inner.bottom, `${label} extends beyond the bottom boundary`).toBeLessThanOrEqual(outer.bottom + tolerance);
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CEUTIO', exact: true })).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect(runtimeErrors.get(page) ?? [], 'The browser emitted runtime errors.').toEqual([]);
});

test('starts, builds, upgrades, sells, pauses and changes speed through user controls', async ({ page }) => {
  await startGame(page);

  const creditsBefore = (await snapshot(page)).state.credits;
  await page.keyboard.press('1');
  await clickIsoCell(page, 3, 10);
  await expect.poll(async () => (await snapshot(page)).state.defenses.length).toBe(1);
  expect((await snapshot(page)).state.credits).toBeLessThan(creditsBefore);

  await page.keyboard.press('Escape');
  await clickIsoCell(page, 3, 10);
  await expect.poll(async () => (await snapshot(page)).selectedDefenseId).not.toBeNull();
  await page.keyboard.press('u');
  await expect.poll(async () => (await snapshot(page)).state.defenses[0]?.level).toBe(2);
  await page.keyboard.press('x');
  await expect.poll(async () => (await snapshot(page)).state.defenses.length).toBe(0);

  await page.getByRole('button', { name: /Pausar operación/i }).click();
  await expect(page.getByRole('heading', { name: /Operación en pausa/i })).toBeVisible();
  expect((await snapshot(page)).mode).toBe('paused');
  await page.getByRole('button', { name: /^Reanudar/i }).click();
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');

  await page.getByRole('button', { name: /Velocidad de simulación/i }).click();
  await expect.poll(async () => (await snapshot(page)).speed).toBe(2);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await snapshot(page)).speed).toBe(1);
});

test('activates targeted Q and W abilities through keyboard and board input', async ({ page }) => {
  await startGame(page);

  await page.keyboard.press('q');
  await expect.poll(async () => (await snapshot(page)).targetingAbility).toBe('Q');
  await clickIsoCell(page, 16, 10);
  await expect.poll(async () => (await snapshot(page)).state.abilityCooldowns.Q).toBeGreaterThan(0);
  expect((await snapshot(page)).targetingAbility).toBeNull();
  await expect(page.locator('#ability-emp-button')).toBeDisabled();

  await page.keyboard.press('w');
  await expect.poll(async () => (await snapshot(page)).targetingAbility).toBe('W');
  await clickIsoCell(page, 10, 8);
  await expect
    .poll(async () => Math.max(...Object.values((await snapshot(page)).state.barriers)))
    .toBeGreaterThan(0);
  const afterBarrier = await snapshot(page);
  expect(afterBarrier.state.abilityCooldowns.W).toBeGreaterThan(0);
  expect(afterBarrier.targetingAbility).toBeNull();
  await expect(page.locator('#ability-barrier-button')).toBeDisabled();
});

test('observes real infiltration damage, completes a queued repair and activates E', async ({ page }) => {
  test.setTimeout(55_000);
  await startGame(page);
  await enableFastSpeed(page);

  const damaged = await waitForDamagedBusiness(page);
  const integrityAfterDamage = (await snapshot(page)).state.urbanIntegrity;
  expect(integrityAfterDamage).toBeLessThan(100);

  const repairButton = page.locator(`[data-repair-business="${damaged.id}"]`);
  await expect(repairButton).toBeVisible();
  await expect(repairButton).toBeEnabled();
  await repairButton.click();

  await expect
    .poll(async () => (await snapshot(page)).state.repairQueue.some((job) => job.businessId === damaged.id))
    .toBe(true);
  const queued = await snapshot(page);
  const repairJob = queued.state.repairQueue.find((job) => job.businessId === damaged.id);
  expect(repairJob?.conditionToRestore).toBeGreaterThan(0);
  expect(repairJob?.cost).toBeGreaterThan(0);

  await expect
    .poll(
      async () => (await snapshot(page)).state.repairQueue.some((job) => job.businessId === damaged.id),
      { timeout: 12_000, intervals: [100, 250] },
    )
    .toBe(false);

  await page.keyboard.press('Space');
  await expect.poll(async () => (await snapshot(page)).speed).toBe(1);
  const targetForEmergencyRepair = await waitForDamagedBusiness(page, 15_000);
  const beforeEmergencyRepair = await snapshot(page);
  const conditionsBeforeEmergencyRepair = new Map(
    beforeEmergencyRepair.state.businesses.map((business) => [business.id, business.condition]),
  );
  await page.keyboard.press('e');
  await expect
    .poll(async () => (await snapshot(page)).state.abilityCooldowns.E, { intervals: [50, 100, 250] })
    .toBeGreaterThan(0);
  const afterEmergencyRepair = await snapshot(page);
  expect(
    afterEmergencyRepair.state.businesses.some(
      (business) => business.condition > (conditionsBeforeEmergencyRepair.get(business.id) ?? 100),
    ),
    `Emergency repair should improve a damaged business such as ${targetForEmergencyRepair.id}.`,
  ).toBe(true);
  await expect(page.locator('#ability-repair-button')).toBeDisabled();
});

test('visibility/pause lifecycle freezes simulation and resume has no catch-up', async ({ page, context }, testInfo) => {
  await startGame(page);
  await page.keyboard.press('1');
  await clickIsoCell(page, 3, 10);
  await expect.poll(async () => (await snapshot(page)).state.defenses.length).toBe(1);
  await page.keyboard.press('Escape');
  await clickIsoCell(page, 3, 10);
  await expect.poll(async () => (await snapshot(page)).selectedDefenseId).not.toBeNull();
  await expect.poll(async () => (await snapshot(page)).state.elapsed).toBeGreaterThan(0.25);

  const backgroundPage = await context.newPage();
  await backgroundPage.goto('about:blank');
  await backgroundPage.bringToFront();
  await new Promise<void>((resolve) => setTimeout(resolve, 250));
  const exposesHiddenTabs = (await page.evaluate(() => document.visibilityState)) === 'hidden';
  if (exposesHiddenTabs) {
    await expect.poll(async () => (await snapshot(page)).mode).toBe('paused');
  } else {
    testInfo.annotations.push({
      type: 'browser-capability',
      description: 'This headless Chromium keeps every tab visible; automatic visibility pause is asserted when hidden is exposed.',
    });
    await page.bringToFront();
    await page.getByRole('button', { name: /Pausar operación/i }).click();
  }
  await page.bringToFront();
  await backgroundPage.close();
  await expect.poll(async () => (await snapshot(page)).mode).toBe('paused');

  const paused = await snapshot(page);
  await page.keyboard.press('1');
  await page.keyboard.press('e');
  await page.keyboard.press('u');
  await page.keyboard.press('x');
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  const afterBlockedCommands = await snapshot(page);
  expect(afterBlockedCommands.speed).toBe(paused.speed);
  expect(afterBlockedCommands.selectedDefenseType).toBe(paused.selectedDefenseType);
  expect(afterBlockedCommands.selectedDefenseId).toBe(paused.selectedDefenseId);
  expect(afterBlockedCommands.state.abilityCooldowns).toEqual(paused.state.abilityCooldowns);
  expect(afterBlockedCommands.state.defenses).toEqual(paused.state.defenses);

  const devtools = await context.newCDPSession(page);
  await devtools.send('Page.setWebLifecycleState', { state: 'frozen' });
  await new Promise<void>((resolve) => setTimeout(resolve, 1_250));
  await devtools.send('Page.setWebLifecycleState', { state: 'active' });

  const stillPaused = await snapshot(page);
  expect(stillPaused.mode).toBe('paused');
  expect(stillPaused.state.elapsed).toBe(paused.state.elapsed);
  expect(stillPaused.state.tick).toBe(paused.state.tick);

  await page.keyboard.press('Escape');
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');
  const resumed = await snapshot(page);
  await page.waitForTimeout(350);
  const advanced = await snapshot(page);
  expect(advanced.state.elapsed).toBeGreaterThan(resumed.state.elapsed);
  expect(advanced.state.elapsed - resumed.state.elapsed).toBeLessThan(1);
});

test('settings, audio, help and reduced motion remain accessible', async ({ page }) => {
  await startGame(page);

  const audio = page.getByRole('button', { name: /Silenciar audio/i });
  await audio.click();
  await expect(page.getByRole('button', { name: /Activar audio/i })).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: 'Ajustes' }).click();
  await expect(page.getByRole('heading', { name: /Ajustes del sistema/i })).toBeVisible();
  const reducedMotion = page.getByLabel(/Movimiento reducido/i);
  await page.locator('label[for="motion-setting"]').getByText('Movimiento reducido', { exact: true }).click();
  await expect(reducedMotion).toBeChecked();
  await page.getByRole('button', { name: /Guardar y volver/i }).click();

  await page.getByRole('button', { name: /Pausar operación/i }).click();
  await page.getByRole('button', { name: /Volver al centro de mando/i }).click();
  await page.getByRole('button', { name: /Manual táctico/i }).click();
  await expect(page.getByRole('heading', { name: /Manual táctico/i })).toBeVisible();
  await page.getByRole('button', { name: /Entendido/i }).click();
  await expect(page.getByRole('button', { name: /Iniciar operación/i })).toBeVisible();
});

test('loss records a result and restart creates a clean simulation', async ({ page }) => {
  await startGame(page);
  await page.evaluate(() => window.__CEUTIO_TEST__?.forceLoss());
  await expect(page.getByRole('heading', { name: /La ciudad ha caído/i })).toBeVisible();
  await expect(page.getByText(/integridad de los seis negocios alcanzó cero/i)).toBeVisible();

  const lost = await snapshot(page);
  expect(lost.mode).toBe('lost');
  expect(lost.state.status).toBe('lost');
  expect(lost.state.urbanIntegrity).toBe(0);
  expect(lost.state.businesses.every((business) => business.condition === 0)).toBe(true);

  await page.getByRole('button', { name: /Nueva operación/i }).click();
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');
  const restarted = await snapshot(page);
  expect(restarted.state.status).toBe('running');
  expect(restarted.state.defenses).toHaveLength(0);
  expect(restarted.state.enemies).toHaveLength(0);
  expect(restarted.state.repairQueue).toHaveLength(0);
  expect(restarted.state.urbanIntegrity).toBe(100);
  expect(restarted.state.businesses.every((business) => business.condition === 100)).toBe(true);
  expect(Object.values(restarted.state.abilityCooldowns).every((cooldown) => cooldown === 0)).toBe(true);
  expect(Object.values(restarted.state.barriers).every((barrier) => barrier === 0)).toBe(true);
});

const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 640 },
] as const;

for (const viewport of VIEWPORTS) {
  test.describe(`viewport ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('keeps menu and dense game controls contained without page scroll', async ({ page }, testInfo) => {
      const menuLayout = await page.evaluate(() => {
        const documentElement = document.documentElement;
        const shell = document.querySelector<HTMLElement>('#game-shell')?.getBoundingClientRect();
        const card = document.querySelector<HTMLElement>('.title-card')?.getBoundingClientRect();
        if (shell === undefined || card === undefined) throw new Error('Menu layout regions are missing.');
        return {
          viewport: { width: window.innerWidth, height: window.innerHeight },
          scroll: {
            width: documentElement.scrollWidth,
            height: documentElement.scrollHeight,
            clientWidth: documentElement.clientWidth,
            clientHeight: documentElement.clientHeight,
          },
          shell: { x: shell.x, y: shell.y, right: shell.right, bottom: shell.bottom, width: shell.width, height: shell.height },
          card: { x: card.x, y: card.y, right: card.right, bottom: card.bottom, width: card.width, height: card.height },
        };
      });
      expect(menuLayout.scroll.width).toBe(menuLayout.scroll.clientWidth);
      expect(menuLayout.scroll.height).toBe(menuLayout.scroll.clientHeight);
      expectContained(menuLayout.card, menuLayout.shell, 'menu card');
      expect(menuLayout.shell.width / menuLayout.shell.height).toBeCloseTo(16 / 9, 2);

      await startGame(page);
      await expect(page.locator('.business-item')).toHaveCount(6);
      await expect(page.locator('.command-card')).toHaveCount(4);
      await expect(page.locator('.ability-button')).toHaveCount(3);

      const gameLayout = await page.evaluate(() => {
        const rect = (selector: string): RectSnapshot => {
          const element = document.querySelector<HTMLElement>(selector);
          if (element === null) throw new Error(`Missing layout region ${selector}.`);
          const bounds = element.getBoundingClientRect();
          return {
            x: bounds.x,
            y: bounds.y,
            right: bounds.right,
            bottom: bounds.bottom,
            width: bounds.width,
            height: bounds.height,
          };
        };
        const documentElement = document.documentElement;
        return {
          scroll: {
            width: documentElement.scrollWidth,
            height: documentElement.scrollHeight,
            clientWidth: documentElement.clientWidth,
            clientHeight: documentElement.clientHeight,
          },
          shell: rect('#game-shell'),
          canvas: rect('#game-canvas'),
          top: rect('#top-hud'),
          city: rect('#city-panel'),
          deck: rect('#command-deck'),
          commandCards: Array.from(document.querySelectorAll<HTMLElement>('.command-card')).map((element) => {
            const bounds = element.getBoundingClientRect();
            return { x: bounds.x, y: bounds.y, right: bounds.right, bottom: bounds.bottom, width: bounds.width, height: bounds.height };
          }),
          abilities: Array.from(document.querySelectorAll<HTMLElement>('.ability-button')).map((element) => {
            const bounds = element.getBoundingClientRect();
            return { x: bounds.x, y: bounds.y, right: bounds.right, bottom: bounds.bottom, width: bounds.width, height: bounds.height };
          }),
          businesses: Array.from(document.querySelectorAll<HTMLElement>('.business-item')).map((element) => {
            const bounds = element.getBoundingClientRect();
            return { x: bounds.x, y: bounds.y, right: bounds.right, bottom: bounds.bottom, width: bounds.width, height: bounds.height };
          }),
        };
      });

      expect(gameLayout.scroll.width).toBe(gameLayout.scroll.clientWidth);
      expect(gameLayout.scroll.height).toBe(gameLayout.scroll.clientHeight);
      expectContained(gameLayout.canvas, gameLayout.shell, 'canvas');
      expectContained(gameLayout.top, gameLayout.shell, 'top HUD');
      expectContained(gameLayout.city, gameLayout.shell, 'city panel');
      expectContained(gameLayout.deck, gameLayout.shell, 'command deck');
      expect(gameLayout.top.bottom, 'top HUD overlaps the city panel').toBeLessThanOrEqual(gameLayout.city.y + 1);
      expect(gameLayout.city.bottom, 'city panel overlaps the command deck').toBeLessThanOrEqual(gameLayout.deck.y + 1);
      gameLayout.commandCards.forEach((bounds, index) => expectContained(bounds, gameLayout.deck, `defense card ${index + 1}`));
      gameLayout.abilities.forEach((bounds, index) => expectContained(bounds, gameLayout.deck, `ability ${index + 1}`));
      gameLayout.businesses.forEach((bounds, index) => expectContained(bounds, gameLayout.city, `business row ${index + 1}`));

      await testInfo.attach(`ceutio-${viewport.width}x${viewport.height}`, {
        body: await page.screenshot({ animations: 'disabled', scale: 'css' }),
        contentType: 'image/png',
      });
    });
  });
}

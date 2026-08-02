import {
  ABILITY_IDS,
  DEFENSE_IDS,
  type AbilityId,
  type DefenseId,
  type GameSpeed,
  type UiActions,
  type UiAbilityModel,
  type UiBusinessRow,
  type UiController,
  type UiDefenseModel,
  type UiHudModel,
  type UiMenuModel,
  type UiMode,
  type UiRenderModel,
  type UiResultModel,
  type UiSelectionModel,
  type UiStatusModel,
} from './types';

const OVERLAY_IDS: Record<Exclude<UiMode, 'game'>, string> = {
  menu: 'menu-overlay',
  pause: 'pause-overlay',
  settings: 'settings-overlay',
  help: 'help-overlay',
  result: 'result-overlay',
};

const NUMBER_FORMAT = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const DEFAULT_HUD: UiHudModel = {
  credits: 0,
  wave: 0,
  score: 0,
  integrity: 100,
  income: 0,
  activeBusinesses: 6,
  totalBusinesses: 6,
  speed: 1,
};

const DEFAULT_MENU: UiMenuModel = {
  bestScore: 0,
  maxWave: 0,
};

function mustFind<T extends HTMLElement>(root: ParentNode, id: string): T {
  const element = root.querySelector<HTMLElement>(`#${id}`);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`CEUTIO UI element #${id} was not found.`);
  }
  return element as T;
}

function clamp(value: number, minimum: number, maximum: number): number {
  if (!Number.isFinite(value)) return minimum;
  return Math.min(maximum, Math.max(minimum, value));
}

function safeInteger(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

function padNumber(value: number, digits: number): string {
  return safeInteger(value).toString().padStart(digits, '0');
}

function formatDuration(seconds: number): string {
  const safeSeconds = safeInteger(seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
}

function conditionTone(condition: number): string {
  if (condition <= 25) return 'var(--danger)';
  if (condition <= 55) return 'var(--warning)';
  return 'var(--success)';
}

function focusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
}

export function createUiController(initialActions: UiActions = {}): UiController {
  const shell = mustFind<HTMLElement>(document, 'game-shell');
  const businessList = mustFind<HTMLUListElement>(shell, 'business-list');
  const tooltip = mustFind<HTMLDivElement>(shell, 'tooltip');
  const liveRegion = mustFind<HTMLDivElement>(shell, 'sr-live');
  const alertRegion = mustFind<HTMLDivElement>(shell, 'sr-alert');
  const audioButton = mustFind<HTMLButtonElement>(shell, 'audio-button');
  const audioSetting = mustFind<HTMLInputElement>(shell, 'audio-setting');
  const motionSetting = mustFind<HTMLInputElement>(shell, 'motion-setting');
  const speedButton = mustFind<HTMLButtonElement>(shell, 'speed-button');

  let actions = initialActions;
  let currentMode: UiMode = 'menu';
  let modeInitialized = false;
  let returnMode: UiMode = 'menu';
  let currentSpeed: GameSpeed = 1;
  let currentHud: UiHudModel = { ...DEFAULT_HUD };
  let currentMenu: UiMenuModel = { ...DEFAULT_MENU };
  let selectedDefense: DefenseId | null = null;
  let previousFocus: HTMLElement | null = null;
  let announceTimer = 0;
  const removers: Array<() => void> = [];

  const listen = <K extends keyof HTMLElementEventMap>(
    element: HTMLElement | Document,
    type: K,
    listener: (event: HTMLElementEventMap[K]) => void,
  ): void => {
    const handler = listener as EventListener;
    element.addEventListener(type, handler);
    removers.push(() => element.removeEventListener(type, handler));
  };

  const invoke = <K extends keyof UiActions>(name: K, ...args: Parameters<NonNullable<UiActions[K]>>): void => {
    const callback = actions[name];
    if (typeof callback === 'function') {
      (callback as (...parameters: Parameters<NonNullable<UiActions[K]>>) => void)(...args);
    }
  };

  const setMode = (mode: UiMode): void => {
    if (modeInitialized && mode === currentMode) return;

    if (mode === 'settings' || mode === 'help') {
      if (currentMode !== 'settings' && currentMode !== 'help') returnMode = currentMode;
    }

    Object.entries(OVERLAY_IDS).forEach(([overlayMode, id]) => {
      const overlay = mustFind<HTMLElement>(shell, id);
      const isOpen = overlayMode === mode;
      overlay.hidden = !isOpen;
      overlay.classList.toggle('is-open', isOpen);
      overlay.setAttribute('aria-hidden', String(!isOpen));
    });

    currentMode = mode;
    modeInitialized = true;
    shell.dataset.mode = mode;

    const activeOverlayId = mode === 'game' ? undefined : OVERLAY_IDS[mode];
    if (activeOverlayId !== undefined) {
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const overlay = mustFind<HTMLElement>(shell, activeOverlayId);
      window.requestAnimationFrame(() => focusableElements(overlay)[0]?.focus());
    } else if (previousFocus?.isConnected) {
      previousFocus.focus();
      previousFocus = null;
    }
  };

  const setAudioEnabled = (enabled: boolean): void => {
    audioButton.setAttribute('aria-pressed', String(enabled));
    audioButton.setAttribute('aria-label', enabled ? 'Silenciar audio' : 'Activar audio');
    audioSetting.checked = enabled;
  };

  const setReducedMotion = (enabled: boolean): void => {
    motionSetting.checked = enabled;
    shell.classList.toggle('reduce-motion', enabled);
  };

  const announce = (message: string, tone: 'polite' | 'assertive' = 'polite'): void => {
    const region = tone === 'assertive' ? alertRegion : liveRegion;
    window.clearTimeout(announceTimer);
    region.textContent = '';
    announceTimer = window.setTimeout(() => {
      region.textContent = message;
    }, 20);
  };

  const renderHud = (patch: Partial<UiHudModel>): void => {
    currentHud = { ...currentHud, ...patch };
    const integrity = clamp(currentHud.integrity, 0, 100);
    const totalBusinesses = Math.max(0, safeInteger(currentHud.totalBusinesses));
    const activeBusinesses = Math.min(totalBusinesses, safeInteger(currentHud.activeBusinesses));

    mustFind(shell, 'hud-credits').textContent = NUMBER_FORMAT.format(safeInteger(currentHud.credits));
    mustFind(shell, 'hud-wave').textContent = padNumber(currentHud.wave, 2);
    mustFind(shell, 'hud-score').textContent = padNumber(currentHud.score, 6);
    mustFind(shell, 'hud-integrity').textContent = `${Math.round(integrity)}%`;
    mustFind<HTMLProgressElement>(shell, 'hud-integrity-meter').value = integrity;
    mustFind(shell, 'city-income').textContent = `+${NUMBER_FORMAT.format(safeInteger(currentHud.income))}`;
    mustFind(shell, 'city-active-businesses').textContent = `${activeBusinesses}/${totalBusinesses}`;
    mustFind(shell, 'pause-wave').textContent = padNumber(currentHud.wave, 2);
    mustFind(shell, 'pause-score').textContent = padNumber(currentHud.score, 6);

    const integrityResource = mustFind(shell, 'hud-integrity-meter').closest('.resource--integrity');
    integrityResource?.classList.toggle('is-warning', integrity > 25 && integrity <= 55);
    integrityResource?.classList.toggle('is-critical', integrity <= 25);
    mustFind<HTMLProgressElement>(shell, 'hud-integrity-meter').style.setProperty(
      '--meter-color',
      conditionTone(integrity),
    );

    currentSpeed = currentHud.speed === 2 ? 2 : 1;
    mustFind(shell, 'speed-value').textContent = String(currentSpeed);
    speedButton.setAttribute('aria-label', `Velocidad de simulación: ${currentSpeed === 1 ? 'normal' : 'rápida'}`);
  };

  const renderBusinesses = (rows: readonly UiBusinessRow[]): void => {
    businessList.replaceChildren();
    if (rows.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'business-empty';
      empty.textContent = 'Esperando telemetría urbana';
      businessList.append(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    rows.forEach((row) => {
      const condition = clamp(row.condition, 0, 100);
      const item = document.createElement('li');
      item.className = 'business-item';
      item.dataset.businessId = row.id;
      if (row.districtStatus !== undefined) item.dataset.districtStatus = row.districtStatus;
      item.style.setProperty('--condition', `${condition}%`);
      item.style.setProperty('--condition-color', conditionTone(condition));

      const copy = document.createElement('span');
      copy.className = 'business-item__copy';
      const name = document.createElement('strong');
      name.textContent = row.name;
      const district = document.createElement('small');
      district.textContent = row.districtBonus === undefined
        ? row.district ?? 'Red urbana'
        : `${row.district ?? 'Red urbana'} · ${row.districtBonus}`;
      copy.append(name, district);

      const meta = document.createElement('span');
      meta.className = 'business-item__meta';
      const conditionValue = document.createElement('strong');
      conditionValue.textContent = `${Math.round(condition)}%`;
      const income = document.createElement('small');
      income.textContent = `+${NUMBER_FORMAT.format(safeInteger(row.income))}`;
      meta.append(conditionValue, income);

      item.append(copy, meta);

      if (condition < 100 || row.repairing) {
        const repair = document.createElement('button');
        repair.className = 'business-item__repair';
        repair.type = 'button';
        repair.dataset.repairBusiness = row.id;
        repair.disabled = row.repairing === true || row.canRepair === false;
        if (row.repairing) {
          repair.textContent = 'Reparación en curso';
        } else if (row.repairCost !== undefined) {
          repair.textContent = `Reparar · ${NUMBER_FORMAT.format(safeInteger(row.repairCost))} cr`;
        } else {
          repair.textContent = 'Reparar nodo';
        }
        repair.setAttribute('aria-label', `Reparar ${row.name}, condición ${Math.round(condition)} por ciento`);
        item.append(repair);
      }

      fragment.append(item);
    });
    businessList.append(fragment);
  };

  const renderDefense = (id: DefenseId, model: UiDefenseModel): void => {
    const button = mustFind<HTMLButtonElement>(shell, `defense-${id}-button`);
    const cost = button.querySelector<HTMLElement>('[data-role="cost"]');
    if (cost !== null) cost.textContent = NUMBER_FORMAT.format(safeInteger(model.cost));
    button.disabled = model.enabled === false;
    if (model.selected !== undefined) {
      button.setAttribute('aria-pressed', String(model.selected));
      if (model.selected) selectedDefense = id;
    }
  };

  const renderSelectedDefense = (id: DefenseId | null): void => {
    selectedDefense = id;
    DEFENSE_IDS.forEach((defenseId) => {
      mustFind(shell, `defense-${defenseId}-button`).setAttribute('aria-pressed', String(defenseId === id));
    });
  };

  const renderAbility = (id: AbilityId, model: UiAbilityModel): void => {
    const button = mustFind<HTMLButtonElement>(shell, `ability-${id}-button`);
    const total = Math.max(0, model.cooldownTotal);
    const remaining = clamp(model.cooldownRemaining, 0, total || 0);
    const ratio = total === 0 ? 0 : remaining / total;
    const cooldown = button.querySelector<HTMLElement>('[data-role="cooldown"]');
    const state = button.querySelector<HTMLElement>('[data-role="state"]');
    cooldown?.style.setProperty('--cooldown', `${Math.round(ratio * 100)}%`);
    if (state !== null) state.textContent = remaining > 0 ? `${Math.ceil(remaining)} s` : 'Listo';
    button.disabled = model.enabled === false || remaining > 0;
    button.setAttribute(
      'aria-label',
      remaining > 0 ? `${id}, disponible en ${Math.ceil(remaining)} segundos` : `${id}, disponible`,
    );
  };

  const renderSelection = (model: UiSelectionModel | null): void => {
    const title = mustFind(shell, 'selection-title');
    const detail = mustFind(shell, 'selection-detail');
    const upgrade = mustFind<HTMLButtonElement>(shell, 'upgrade-button');
    const sell = mustFind<HTMLButtonElement>(shell, 'sell-button');

    if (model === null) {
      title.textContent = 'Sin selección';
      detail.textContent = 'Elige una defensa o inspecciona el mapa.';
      upgrade.disabled = true;
      sell.disabled = true;
      mustFind(shell, 'upgrade-cost').textContent = '—';
      mustFind(shell, 'sell-value').textContent = '—';
      return;
    }

    title.textContent = model.title;
    detail.textContent = model.detail;
    upgrade.disabled = model.canUpgrade !== true;
    sell.disabled = model.canSell !== true;
    mustFind(shell, 'upgrade-cost').textContent =
      model.upgradeCost === undefined ? '—' : `${NUMBER_FORMAT.format(safeInteger(model.upgradeCost))} cr`;
    mustFind(shell, 'sell-value').textContent =
      model.sellValue === undefined ? '—' : `+${NUMBER_FORMAT.format(safeInteger(model.sellValue))} cr`;
  };

  const renderMenu = (patch: Partial<UiMenuModel>): void => {
    currentMenu = { ...currentMenu, ...patch };
    mustFind(shell, 'menu-best-score').textContent = padNumber(currentMenu.bestScore, 6);
    mustFind(shell, 'menu-max-wave').textContent = padNumber(currentMenu.maxWave, 2);
  };

  const renderResult = (result: UiResultModel): void => {
    mustFind(shell, 'result-score').textContent = padNumber(result.score, 6);
    mustFind(shell, 'result-wave').textContent = padNumber(result.wave, 2);
    mustFind(shell, 'result-duration').textContent = formatDuration(result.durationSeconds);
    mustFind(shell, 'result-best-score').textContent = padNumber(result.bestScore, 6);
    mustFind(shell, 'result-reason').textContent = result.reason ?? 'La integridad de la red alcanzó un nivel crítico.';
    mustFind(shell, 'new-record-badge').hidden = result.isNewBest !== true;
  };

  const renderCityStatus = (status: UiStatusModel): void => {
    const container = mustFind(shell, 'city-status');
    container.dataset.tone = status.tone ?? 'neutral';
    const title = container.querySelector<HTMLElement>('strong');
    if (title !== null) title.textContent = status.title;
    mustFind(shell, 'city-status-message').textContent = status.message;
  };

  const render = (model: UiRenderModel): void => {
    if (model.hud !== undefined) renderHud(model.hud);
    if (model.businesses !== undefined) renderBusinesses(model.businesses);
    if (model.defenses !== undefined) {
      DEFENSE_IDS.forEach((id) => {
        const defense = model.defenses?.[id];
        if (defense !== undefined) renderDefense(id, defense);
      });
    }
    if (model.abilities !== undefined) {
      ABILITY_IDS.forEach((id) => {
        const ability = model.abilities?.[id];
        if (ability !== undefined) renderAbility(id, ability);
      });
    }
    if (model.selectedDefense !== undefined) renderSelectedDefense(model.selectedDefense);
    if (model.selection !== undefined) renderSelection(model.selection);
    if (model.placementStatus !== undefined) mustFind(shell, 'placement-status').textContent = model.placementStatus;
    if (model.cityStatus !== undefined) renderCityStatus(model.cityStatus);
    if (model.menu !== undefined) renderMenu(model.menu);
    if (model.result !== undefined) renderResult(model.result);
    if (model.audioEnabled !== undefined) setAudioEnabled(model.audioEnabled);
    if (model.reducedMotion !== undefined) setReducedMotion(model.reducedMotion);
    setMode(model.mode);
  };

  const openSettings = (): void => {
    invoke('onOpenSettings');
    setMode('settings');
  };

  const closeSettings = (): void => {
    invoke('onCloseSettings');
    setMode(returnMode);
  };

  const openHelp = (): void => {
    invoke('onOpenHelp');
    setMode('help');
  };

  const closeHelp = (): void => {
    invoke('onCloseHelp');
    setMode(returnMode);
  };

  const bindClick = (id: string, callback: () => void): void => {
    listen(mustFind(shell, id), 'click', callback);
  };

  bindClick('start-button', () => invoke('onStart'));
  bindClick('pause-button', () => invoke('onPause'));
  bindClick('resume-button', () => invoke('onResume'));
  bindClick('pause-restart-button', () => invoke('onRestart'));
  bindClick('result-restart-button', () => invoke('onRestart'));
  bindClick('pause-menu-button', () => invoke('onReturnToMenu'));
  bindClick('result-menu-button', () => invoke('onReturnToMenu'));
  bindClick('settings-button', openSettings);
  bindClick('menu-settings-button', openSettings);
  bindClick('pause-settings-button', openSettings);
  bindClick('settings-close-button', closeSettings);
  bindClick('menu-help-button', openHelp);
  bindClick('help-close-button', closeHelp);
  bindClick('upgrade-button', () => invoke('onUpgrade'));
  bindClick('sell-button', () => invoke('onSell'));
  bindClick('cancel-button', () => invoke('onCancel'));

  listen(audioButton, 'click', () => {
    const enabled = audioButton.getAttribute('aria-pressed') !== 'true';
    setAudioEnabled(enabled);
    invoke('onAudioChange', enabled);
  });

  listen(audioSetting, 'change', () => {
    setAudioEnabled(audioSetting.checked);
    invoke('onAudioChange', audioSetting.checked);
  });

  listen(motionSetting, 'change', () => {
    setReducedMotion(motionSetting.checked);
    invoke('onReducedMotionChange', motionSetting.checked);
  });

  listen(speedButton, 'click', () => {
    currentSpeed = currentSpeed === 1 ? 2 : 1;
    renderHud({ speed: currentSpeed });
    invoke('onSpeedChange', currentSpeed);
  });

  DEFENSE_IDS.forEach((id) => {
    listen(mustFind(shell, `defense-${id}-button`), 'click', () => {
      renderSelectedDefense(selectedDefense === id ? null : id);
      invoke('onDefenseSelect', id);
    });
  });

  ABILITY_IDS.forEach((id) => {
    listen(mustFind(shell, `ability-${id}-button`), 'click', () => invoke('onAbilityActivate', id));
  });

  listen(businessList, 'click', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-repair-business]') : null;
    const id = target?.dataset.repairBusiness;
    if (id !== undefined && !target?.hasAttribute('disabled')) invoke('onRepairBusiness', id);
  });

  listen(shell, 'pointerover', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tooltip]') : null;
    if (target === null) return;
    const content = target.dataset.tooltip;
    if (content === undefined) return;
    tooltip.textContent = content;
    tooltip.hidden = false;
    const shellRect = shell.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const desiredLeft = targetRect.left - shellRect.left + targetRect.width / 2 - tooltipRect.width / 2;
    const left = clamp(desiredLeft, 8, shellRect.width - tooltipRect.width - 8);
    const above = targetRect.top - shellRect.top - tooltipRect.height - 8;
    const top = above >= 8 ? above : targetRect.bottom - shellRect.top + 8;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  });

  listen(shell, 'pointerout', (event) => {
    const related = event.relatedTarget;
    const source = event.target instanceof Element ? event.target.closest('[data-tooltip]') : null;
    if (source !== null && (!(related instanceof Node) || !source.contains(related))) tooltip.hidden = true;
  });

  listen(shell, 'focusin', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tooltip]') : null;
    if (target === null) return;
    target.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
  });

  listen(shell, 'focusout', () => {
    tooltip.hidden = true;
  });

  listen(document, 'keydown', (event) => {
    if (event.key === 'Escape') {
      if (currentMode === 'settings') {
        event.preventDefault();
        closeSettings();
      } else if (currentMode === 'help') {
        event.preventDefault();
        closeHelp();
      }
    }

    if (event.key !== 'Tab' || currentMode === 'game') return;
    const overlay = mustFind<HTMLElement>(shell, OVERLAY_IDS[currentMode]);
    const focusable = focusableElements(overlay);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (first === undefined || last === undefined) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  renderHud(DEFAULT_HUD);
  renderMenu(DEFAULT_MENU);
  renderBusinesses([]);
  renderSelection(null);
  setAudioEnabled(true);
  setReducedMotion(false);
  setMode('menu');

  return {
    render,
    renderBusinesses,
    setMode,
    setActions(nextActions: UiActions): void {
      actions = nextActions;
    },
    setAudioEnabled,
    setReducedMotion,
    announce,
    destroy(): void {
      removers.splice(0).forEach((remove) => remove());
      window.clearTimeout(announceTimer);
      tooltip.hidden = true;
    },
  };
}

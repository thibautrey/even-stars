import {
  waitForEvenAppBridge,
  DeviceConnectType,
  ImageRawDataUpdate,
  OsEventTypeList,
  TextContainerUpgrade,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk';

import type { CompassState, HeadOrientation } from '../types';
import {
  AppMode,
  ViewMode,
  StarFilter,
  ConstellationFilter,
  PlanetFilter,
  DeepSkyFilter,
} from '../types';
import { getDebugSkyOverride } from './debugSkyView';
import { renderSkyToBuffer } from '../sky/renderer';
import { updateExplainMode, type ExplainDisplay } from '../explain';

import {
  createBootstrapStartupConfig,
  createSafeModeStartupConfig,
  createSingleImageSafeModeStartupConfig,
  createDirectStartupSingleImageConfig,
  createDirectStartupDualImageConfig,
  createMinimalImageStartupConfig,
  createTextOnlyStartupConfig,
  createSimplifiedStartupConfig,
  CONTAINER_IDS,
  getMenuItemNames,
  handleMenuSelect,
  updateInfoPanel,
  SKY_IMAGE_WIDTH,
  SKY_IMAGE_HEIGHT,
  INFO_PANEL_WIDTH,
  INFO_PANEL_HEIGHT,
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  createFrameCanvases,
  prepareFrame,
  sendPreparedFrame,
  type PreparedFrame,
  type InfoPanelContent,
  createMenuState,
  selectNextItem,
  selectPreviousItem,
  getSelectedLabel,
  renderHorizontalMenu,
  type HorizontalMenuState,
} from '../ui';

import {
  DEFAULT_LOCATION,
  getCurrentPosition,
  loadSavedLocation,
  saveLocation,
  formatLocation,
} from '../location/geolocation';

import {
  startOrientationTracking,
  stopOrientationTracking,
  DEFAULT_ORIENTATION,
  formatOrientation,
} from '../sensors/gyroscope';

import {
  activateFindTargetMode,
  deactivateFindTargetMode,
  getFindTargetOverlay,
  FindTargetOverlayState,
  handleFindTargetClick,
  handleFindTargetDoubleClick,
  handleAudioData,
  isFindTargetActive,
  processManualText,
  saveApiKey,
} from '../speech';

import {
  isTimeMenuOpen,
  openTimeMenu,
  closeTimeMenu,
  timeMenuSelectNext,
  timeMenuSelectPrev,
  timeMenuConfirm,
  getEffectiveDate,
  getTimeMenuState,
  getTimeMenuDisplayLabel,
  resetTimeMenu,
  TIME_PRESETS,
} from '../time';

let bridge: Awaited<ReturnType<typeof waitForEvenAppBridge>> | null = null;

export interface EvenStarsBridge {
  isConnected: boolean;
  location: string;
  orientation: string;
  mode: string;
  target: string;
  refreshLocation: () => Promise<void>;
  resetOrientation: () => void;
  saveApiKey: (key: string) => Promise<void>;
  findTarget: (text: string) => Promise<string | null>;
  simulateClick: () => void;
  simulateDoubleClick: () => void;
}

const appState: CompassState = {
  isConnected: false,
  location: null,
  orientation: { ...DEFAULT_ORIENTATION },
  appMode: AppMode.TargetFinder,
  identifiedObject: null,
  focusTarget: null,
  menuItems: getMenuItemNames(),
  selectedMenuIndex: 0,
};

let menuState: HorizontalMenuState = createMenuState(getMenuItemNames());
let lastRenderTime = 0;
let imageUpdatePending = false;
let queuedRender = false;
let activeRenderPromise: Promise<void> | null = null;
let preparedFrame: PreparedFrame | null = null;
const RENDER_INTERVAL = 400;
const SWIPE_COOLDOWN_MS = 300;
const IMU_START_MAX_ATTEMPTS = 3;
const IMU_START_RETRY_DELAY_MS = 250;
const INITIAL_IMAGE_DELAY_MS = 500;
const SAFE_MODE_IMAGE_UPDATE_INTERVAL = 800;
let lastSwipeTime = 0;
let lastSafeModeImageTime = 0;
let uiInitialized = false;
let orientationTrackingStarted = false;
let uiInitializationPromise: Promise<void> | null = null;
let orientationTrackingPromise: Promise<void> | null = null;
let launchSource: string | null = null;
let startupBootstrapDone = false;
const SAFE_MODE_GLASSES_UI = true;
const SAFE_MODE_SINGLE_IMAGE_LAYOUT = true;
const SAFE_MODE_SEND_TEST_IMAGE = true;
const SAFE_MODE_DIRECT_STARTUP_IMAGE = true;
const STATIC_DIRECT_STARTUP_RENDER = false;
const MINIMAL_IMAGE_STARTUP_LAYOUT = false;
const TEXT_ONLY_STARTUP_LAYOUT = false;
const debugSkyOverride = getDebugSkyOverride();
let skyCanvas: HTMLCanvasElement | null = null;
let skyCtx: CanvasRenderingContext2D | null = null;
let skyImageCanvas: HTMLCanvasElement | null = null;
let skyImageCtx: CanvasRenderingContext2D | null = null;
let infoCanvas: HTMLCanvasElement | null = null;
let infoCtx: CanvasRenderingContext2D | null = null;
let frameCanvases = createFrameCanvases();

interface ContainerValidationIssue {
  path: string;
  message: string;
  value?: unknown;
}

window.addEventListener('evenAppLaunchSource', (event: Event) => {
  const source = (event as CustomEvent<{ launchSource?: string }>).detail?.launchSource;
  console.log('[BRIDGE] Raw launch source event:', source ?? 'unknown');
});

function initSkyCanvas(): void {
  frameCanvases = createFrameCanvases();
  skyCanvas = frameCanvases.skyRenderCanvas;
  skyCtx = frameCanvases.skyRenderCtx;
  skyImageCanvas = frameCanvases.skyTransportCanvas;
  skyImageCtx = frameCanvases.skyTransportCtx;
  infoCanvas = frameCanvases.infoCanvas;
  infoCtx = frameCanvases.infoCtx;
}

function validateStartupConfig(config: Record<string, unknown>): ContainerValidationIssue[] {
  const issues: ContainerValidationIssue[] = [];
  const containerTotalNum = typeof config.containerTotalNum === 'number' ? config.containerTotalNum : undefined;
  const imageObject = Array.isArray(config.imageObject) ? config.imageObject as Record<string, unknown>[] : [];
  const textObject = Array.isArray(config.textObject) ? config.textObject as Record<string, unknown>[] : [];
  const listObject = Array.isArray(config.listObject) ? config.listObject as Record<string, unknown>[] : [];
  const allContainers = [
    ...imageObject.map((item, index) => ({ item, path: `imageObject[${index}]`, type: 'image' as const })),
    ...textObject.map((item, index) => ({ item, path: `textObject[${index}]`, type: 'text' as const })),
    ...listObject.map((item, index) => ({ item, path: `listObject[${index}]`, type: 'list' as const })),
  ];

  if (containerTotalNum === undefined) {
    issues.push({ path: 'containerTotalNum', message: 'missing containerTotalNum' });
  } else {
    const actualCount = imageObject.length + textObject.length + listObject.length;
    if (containerTotalNum < 1 || containerTotalNum > 12) {
      issues.push({
        path: 'containerTotalNum',
        message: 'containerTotalNum out of documented range 1..12',
        value: containerTotalNum,
      });
    }
    if (containerTotalNum !== actualCount) {
      issues.push({
        path: 'containerTotalNum',
        message: 'containerTotalNum does not match actual object count',
        value: { containerTotalNum, actualCount },
      });
    }
  }

  if (imageObject.length > 4) {
    issues.push({
      path: 'imageObject',
      message: 'imageObject exceeds documented max of 4',
      value: imageObject.length,
    });
  }

  if (textObject.length > 8) {
    issues.push({
      path: 'textObject',
      message: 'textObject exceeds documented max of 8',
      value: textObject.length,
    });
  }

  let eventCaptureCount = 0;
  const seenIds = new Set<number>();
  const seenNames = new Set<string>();

  for (const { item, path, type } of allContainers) {
    const xPosition = asNumber(item.xPosition);
    const yPosition = asNumber(item.yPosition);
    const width = asNumber(item.width);
    const height = asNumber(item.height);
    const containerID = asNumber(item.containerID);
    const containerName = typeof item.containerName === 'string' ? item.containerName : undefined;
    const isEventCapture = asNumber(item.isEventCapture) === 1;

    if (xPosition === undefined || xPosition < 0 || xPosition > 576) {
      issues.push({ path: `${path}.xPosition`, message: 'xPosition out of range 0..576', value: item.xPosition });
    }
    if (yPosition === undefined || yPosition < 0 || yPosition > 288) {
      issues.push({ path: `${path}.yPosition`, message: 'yPosition out of range 0..288', value: item.yPosition });
    }
    if (width === undefined) {
      issues.push({ path: `${path}.width`, message: 'missing width' });
    }
    if (height === undefined) {
      issues.push({ path: `${path}.height`, message: 'missing height' });
    }

    if (type === 'image') {
      if (width !== undefined && (width < 20 || width > 288)) {
        issues.push({ path: `${path}.width`, message: 'image width out of range 20..288', value: width });
      }
      if (height !== undefined && (height < 20 || height > 144)) {
        issues.push({ path: `${path}.height`, message: 'image height out of range 20..144', value: height });
      }
    } else {
      if (width !== undefined && (width < 0 || width > 576)) {
        issues.push({ path: `${path}.width`, message: 'non-image width out of range 0..576', value: width });
      }
      if (height !== undefined && (height < 0 || height > 288)) {
        issues.push({ path: `${path}.height`, message: 'non-image height out of range 0..288', value: height });
      }
    }

    if (containerID === undefined) {
      issues.push({ path: `${path}.containerID`, message: 'missing containerID' });
    } else if (seenIds.has(containerID)) {
      issues.push({ path: `${path}.containerID`, message: 'duplicate containerID', value: containerID });
    } else {
      seenIds.add(containerID);
    }

    if (!containerName) {
      issues.push({ path: `${path}.containerName`, message: 'missing containerName' });
    } else {
      if (containerName.length > 16) {
        issues.push({ path: `${path}.containerName`, message: 'containerName exceeds documented max length 16', value: containerName });
      }
      if (seenNames.has(containerName)) {
        issues.push({ path: `${path}.containerName`, message: 'duplicate containerName', value: containerName });
      } else {
        seenNames.add(containerName);
      }
    }

    if (type === 'list') {
      const itemContainer = isRecord(item.itemContainer) ? item.itemContainer : undefined;
      const itemCount = asNumber(itemContainer?.itemCount);
      const itemNames = Array.isArray(itemContainer?.itemName) ? itemContainer.itemName : undefined;
      if (!itemContainer) {
        issues.push({ path: `${path}.itemContainer`, message: 'missing itemContainer for list container' });
      } else {
        if (itemCount === undefined || itemCount < 1 || itemCount > 20) {
          issues.push({ path: `${path}.itemContainer.itemCount`, message: 'itemCount out of range 1..20', value: itemContainer.itemCount });
        }
        if (!itemNames || itemNames.length === 0) {
          issues.push({ path: `${path}.itemContainer.itemName`, message: 'missing item names' });
        } else if (itemCount !== undefined && itemNames.length !== itemCount) {
          issues.push({
            path: `${path}.itemContainer.itemName`,
            message: 'itemName length does not match itemCount',
            value: { itemCount, itemNameLength: itemNames.length },
          });
        }
      }
    }

    if (isEventCapture) {
      eventCaptureCount += 1;
    }
  }

  if (allContainers.length > 1 && eventCaptureCount !== 1) {
    issues.push({
      path: 'isEventCapture',
      message: 'exactly one container should have isEventCapture=1 when multiple containers exist',
      value: eventCaptureCount,
    });
  }

  return issues;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function swipeThrottleOk(): boolean {
  const now = Date.now();
  if (now - lastSwipeTime < SWIPE_COOLDOWN_MS) return false;
  lastSwipeTime = now;
  return true;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function updateBridgeState(): void {
  // `window.evenStarsBridge` exposes computed getters backed by `appState`.
}

async function initializeLocation(): Promise<void> {
  if (debugSkyOverride) {
    appState.location = debugSkyOverride.location;
    appState.orientation = debugSkyOverride.orientation;
    updateBridgeState();
    render();
    return;
  }

  const savedLocation = loadSavedLocation();
  appState.location = savedLocation || DEFAULT_LOCATION;

  try {
    const currentPosition = await getCurrentPosition();
    appState.location = currentPosition;
    saveLocation(currentPosition);
  } catch {
    // Keep saved/default location.
  }

  updateBridgeState();
  render();
}

async function initGlassesUI(): Promise<void> {
  if (!bridge || uiInitialized || !appState.isConnected) return;
  if (!launchSource) {
    console.log('[INIT_UI] waiting for launch source before creating startup page');
    return;
  }
  console.log('[INIT_UI] launch source ready for startup page:', launchSource);
  if (uiInitializationPromise) {
    await uiInitializationPromise;
    return;
  }

  uiInitializationPromise = (async () => {
    if (!startupBootstrapDone) {
      const startupConfig = TEXT_ONLY_STARTUP_LAYOUT
        ? createSafeModeStartupConfig('Even Stars\nBaseline startup\nSingle text container')
        : MINIMAL_IMAGE_STARTUP_LAYOUT
          ? createMinimalImageStartupConfig(getMenuItemNames())
          : SAFE_MODE_DIRECT_STARTUP_IMAGE
            ? (SAFE_MODE_SINGLE_IMAGE_LAYOUT
              ? createDirectStartupSingleImageConfig()
              : createDirectStartupDualImageConfig())
            : createBootstrapStartupConfig();
      const startupJson = startupConfig.toJson();
      const startupIssues = validateStartupConfig(startupJson);

      console.log('[INIT_UI] bootstrap config json:', JSON.stringify(startupJson, null, 2));
      if (startupIssues.length > 0) {
        console.warn('[INIT_UI] bootstrap config validation issues:', startupIssues);
      }

      const startupResult = await bridge!.createStartUpPageContainer(startupConfig);
      console.log('[INIT_UI] bootstrap createStartUpPageContainer result:', startupResult);

      if (startupResult !== 0) {
        console.warn('[INIT_UI] bootstrap startup page failed', {
          validationIssues: startupIssues,
          configJson: startupJson,
        });
        return;
      }

      startupBootstrapDone = true;

      if (TEXT_ONLY_STARTUP_LAYOUT) {
        uiInitialized = true;
        void sendTextOnlyStartupContent();
        setTimeout(() => {
          void sendTextOnlyStartupContent();
        }, INITIAL_IMAGE_DELAY_MS);
        return;
      }

      if (MINIMAL_IMAGE_STARTUP_LAYOUT) {
        uiInitialized = true;
        void sendMinimalImageStartupContent();
        setTimeout(() => {
          void sendMinimalImageStartupContent();
        }, INITIAL_IMAGE_DELAY_MS);
        return;
      }

      if (SAFE_MODE_DIRECT_STARTUP_IMAGE) {
        uiInitialized = true;
        if (SAFE_MODE_GLASSES_UI) {
          void updateSafeModeText();
          if (SAFE_MODE_SEND_TEST_IMAGE) {
            void sendSafeModeTestImageOnce();
          }
          return;
        }

        currentInfoContent = updateInfoPanel(appState);
        currentExplainDisplay = appState.appMode === AppMode.ConstellationHints
          ? updateExplainMode(appState)
          : null;

        if (SAFE_MODE_SINGLE_IMAGE_LAYOUT) {
          void sendSafeModeTestImageOnce();
          setTimeout(() => {
            void sendSafeModeTestImageOnce();
          }, INITIAL_IMAGE_DELAY_MS);
          return;
        }

        if (STATIC_DIRECT_STARTUP_RENDER) {
          void sendStartupRenderedImagesOnce();
          setTimeout(() => {
            void sendStartupRenderedImagesOnce();
          }, INITIAL_IMAGE_DELAY_MS);
          return;
        }
      }
    }

    if (SAFE_MODE_GLASSES_UI) {
      const safeConfig = SAFE_MODE_SINGLE_IMAGE_LAYOUT
        ? createSingleImageSafeModeStartupConfig()
        : createSafeModeStartupConfig();
      const safeJson = safeConfig.toJson();
      const safeIssues = validateStartupConfig(safeJson);

      console.log('[INIT_UI] safe mode startup config json:', JSON.stringify(safeJson, null, 2));
      if (safeIssues.length > 0) {
        console.warn('[INIT_UI] safe mode validation issues:', safeIssues);
      } else {
        console.log('[INIT_UI] safe mode validation: no local issues detected');
      }

      const rebuilt = await bridge!.rebuildPageContainer(safeConfig as any);
      console.log('[INIT_UI] safe mode rebuildPageContainer result:', rebuilt);

      if (rebuilt) {
        uiInitialized = true;
        void updateSafeModeText();
        if (SAFE_MODE_SINGLE_IMAGE_LAYOUT && SAFE_MODE_SEND_TEST_IMAGE) {
          void sendSafeModeTestImageOnce();
        }
        return;
      }

      console.warn('[INIT_UI] safe mode rebuild failed', {
        validationIssues: safeIssues,
        configJson: safeJson,
      });
      return;
    }

    const config = createSimplifiedStartupConfig();
    const configJson = config.toJson();
    const validationIssues = validateStartupConfig(configJson);

    console.log('[INIT_UI] startup config json:', JSON.stringify(configJson, null, 2));
    if (validationIssues.length > 0) {
      console.warn('[INIT_UI] startup config validation issues:', validationIssues);
    } else {
      console.log('[INIT_UI] startup config validation: no local issues detected');
    }

    const rebuilt = await bridge!.rebuildPageContainer(config as any);
    console.log('[INIT_UI] rebuildPageContainer result:', rebuilt);

    if (rebuilt) {
      uiInitialized = true;
      render();
      setTimeout(() => {
        render();
      }, INITIAL_IMAGE_DELAY_MS);
      void ensureOrientationTracking();
      return;
    }

    console.warn('[INIT_UI] rebuild page failed', {
      validationIssues,
      configJson,
    });
  })();

  try {
    await uiInitializationPromise;
  } finally {
    uiInitializationPromise = null;
  }
}

async function syncInitialDeviceState(): Promise<void> {
  if (!bridge) return;
  try {
    const deviceInfo = await bridge.getDeviceInfo();
    const connectType = deviceInfo?.status?.connectType;
    appState.isConnected = connectType === DeviceConnectType.Connected;
    console.log('[BRIDGE] Initial device status:', connectType ?? 'unknown');
  } catch {
    console.warn('[BRIDGE] Failed to read initial device status');
  }
}

async function ensureOrientationTracking(): Promise<void> {
  if (orientationTrackingPromise) {
    await orientationTrackingPromise;
    return;
  }

  orientationTrackingPromise = (async () => {
    if (orientationTrackingStarted) return;
    if (!bridge) {
      const result = await startOrientationTracking(handleOrientationChange);
      orientationTrackingStarted = result;
      return;
    }
    if (!appState.isConnected) return;
    if (uiInitializationPromise) await uiInitializationPromise;
    if (!uiInitialized) return;

    for (let attempt = 1; attempt <= IMU_START_MAX_ATTEMPTS; attempt += 1) {
      if (!appState.isConnected) return;

      try {
        const deviceInfo = await bridge.getDeviceInfo();
        const connectType = deviceInfo?.status?.connectType;
        if (connectType !== DeviceConnectType.Connected) return;
      } catch {
        console.warn('[IMU] Failed to re-check device status before SDK IMU attempt');
        return;
      }

      console.log(`[IMU] SDK start attempt ${attempt}/${IMU_START_MAX_ATTEMPTS}`);
      const result = await startOrientationTracking(handleOrientationChange, bridge);
      orientationTrackingStarted = result;
      if (result) {
        console.log('[IMU] SDK IMU enabled');
        return;
      }
      if (!appState.isConnected) {
        console.log('[IMU] Device disconnected after failed SDK IMU start');
        return;
      }
      if (attempt < IMU_START_MAX_ATTEMPTS) {
        await delay(IMU_START_RETRY_DELAY_MS);
      }
    }
  })();

  try {
    await orientationTrackingPromise;
  } finally {
    orientationTrackingPromise = null;
  }
}

async function handleConnectedDevice(): Promise<void> {
  await initGlassesUI();
  render();
  if (!SAFE_MODE_GLASSES_UI && !STATIC_DIRECT_STARTUP_RENDER && !MINIMAL_IMAGE_STARTUP_LAYOUT && !TEXT_ONLY_STARTUP_LAYOUT) {
    void ensureOrientationTracking();
  }
}

function setupEventListeners(): void {
  if (!bridge) return;

  bridge.onLaunchSource((source) => {
    launchSource = source;
    console.log('[BRIDGE] Launch source:', source);
    if (appState.isConnected) {
      void handleConnectedDevice();
    }
  });

  bridge.onDeviceStatusChanged((status) => {
    const wasConnected = appState.isConnected;
    appState.isConnected = status.connectType === DeviceConnectType.Connected;
    console.log('[BRIDGE] Device status changed:', status.connectType);
    if (appState.isConnected && !wasConnected) {
      void handleConnectedDevice();
    } else if (!appState.isConnected && wasConnected) {
      stopOrientationTracking();
      orientationTrackingStarted = false;
      orientationTrackingPromise = null;
      uiInitialized = false;
      uiInitializationPromise = null;
      startupBootstrapDone = false;
      launchSource = null;
    }
    updateBridgeState();
  });

  bridge.onEvenHubEvent((event: EvenHubEvent) => {
    if (event?.textEvent) {
      const eventType = event.textEvent.eventType;
      if (eventType === OsEventTypeList.SCROLL_TOP_EVENT) {
        if (swipeThrottleOk()) handleMenuNavigation('prev');
      } else if (eventType === OsEventTypeList.SCROLL_BOTTOM_EVENT) {
        if (swipeThrottleOk()) handleMenuNavigation('next');
      } else if (eventType === OsEventTypeList.CLICK_EVENT || eventType === undefined) {
        handleRingClick();
      } else if (eventType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
        handleRingDoubleClick();
      }
    }

    if (event?.sysEvent) {
      const eventType = event.sysEvent.eventType;
      if (eventType === OsEventTypeList.CLICK_EVENT || eventType === undefined) {
        handleRingClick();
      } else if (eventType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
        handleRingDoubleClick();
      } else if (eventType === OsEventTypeList.SCROLL_TOP_EVENT) {
        if (swipeThrottleOk()) handleMenuNavigation('prev');
      } else if (eventType === OsEventTypeList.SCROLL_BOTTOM_EVENT) {
        if (swipeThrottleOk()) handleMenuNavigation('next');
      }
    }

    if (event?.audioEvent) {
      const pcm = event.audioEvent.audioPcm;
      if (pcm && pcm.length > 0) {
        handleAudioData(pcm instanceof Uint8Array ? pcm : new Uint8Array(pcm));
      }
    }
  });

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      handleMenuNavigation('prev');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      handleMenuNavigation('next');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleRingClick();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleRingDoubleClick();
    } else if (e.key >= '1' && e.key <= '9') {
      const index = parseInt(e.key) - 1;
      if (index >= 0 && index < appState.menuItems.length) {
        e.preventDefault();
        selectMenuItem(index);
      }
    }
  });
}

function handleRingClick(): void {
  if (appState.appMode === AppMode.TargetFinder && isFindTargetActive() && bridge) {
    handleFindTargetClick(bridge);
    updateBridgeState();
    render();
    return;
  }

  if (appState.appMode === AppMode.Time) {
    if (isTimeMenuOpen()) {
      timeMenuConfirm();
    } else {
      openTimeMenu();
    }
    updateBridgeState();
    render();
    return;
  }

  updateBridgeState();
  render();
}

function handleRingDoubleClick(): void {
  if (appState.appMode === AppMode.TargetFinder && isFindTargetActive()) {
    handleFindTargetDoubleClick();
    updateBridgeState();
    render();
    return;
  }

  if (appState.appMode === AppMode.Time && isTimeMenuOpen()) {
    closeTimeMenu();
    updateBridgeState();
    render();
  }
}

function handleMenuNavigation(direction: 'next' | 'prev'): void {
  if (appState.appMode === AppMode.Time && isTimeMenuOpen()) {
    if (direction === 'next') timeMenuSelectNext();
    else timeMenuSelectPrev();
    render();
    return;
  }

  if (direction === 'next') selectNextItem(menuState);
  else selectPreviousItem(menuState);

  appState.selectedMenuIndex = menuState.selectedIndex;
  const selectedLabel = getSelectedLabel(menuState);
  if (selectedLabel) {
    const previousMode = appState.appMode;
    const newMode = handleMenuSelect(appState, selectedLabel);
    if (newMode !== null) {
      if (previousMode === AppMode.TargetFinder && newMode !== AppMode.TargetFinder) {
        deactivateFindTargetMode();
      }
      if (newMode === AppMode.TargetFinder && previousMode !== AppMode.TargetFinder && bridge) {
        activateFindTargetMode(bridge, (target: { id: string; name: string; type: 'star' | 'planet' | 'constellation' | 'deepsky'; ra: number; dec: number }) => {
          appState.focusTarget = target;
          updateBridgeState();
          render();
        });
      }
      updateBridgeState();
      render();
    }
  }
}

function selectMenuItem(index: number): void {
  if (index >= 0 && index < menuState.items.length) {
    menuState.selectedIndex = index;
    appState.selectedMenuIndex = index;
    const selectedLabel = getSelectedLabel(menuState);
    if (selectedLabel) {
      const newMode = handleMenuSelect(appState, selectedLabel);
      if (newMode !== null) {
        updateBridgeState();
        render();
      }
    }
  }
}

function handleOrientationChange(orientation: HeadOrientation): void {
  if (debugSkyOverride) return;
  appState.orientation = orientation;
  updateBridgeState();
}

let currentInfoContent: InfoPanelContent | null = null;
let currentExplainDisplay: ExplainDisplay | null = null;
let renderLoopId: number | null = null;

function drawRightPanel(ctx: CanvasRenderingContext2D, title: string, bodyLines: string[]): void {
  const panelX = 0;
  const panelY = 0;
  const panelWidth = ctx.canvas.width;
  const panelHeight = ctx.canvas.height;

  ctx.strokeStyle = '#00ff44';
  ctx.lineWidth = 2;
  ctx.strokeRect(panelX, panelY, panelWidth, panelHeight);

  ctx.fillStyle = '#00ff44';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, panelX + 8, panelY + 8);

  ctx.font = '14px sans-serif';
  let y = panelY + 32;
  for (const line of bodyLines) {
    ctx.fillText(line, panelX + 8, y);
    y += 16;
    if (y > panelY + panelHeight - 18) break;
  }
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }

  if (current) lines.push(current);
  return lines;
}

function render(): void {
  if (!appState.location) return;
  currentInfoContent = updateInfoPanel(appState);
  currentExplainDisplay = appState.appMode === AppMode.ConstellationHints
    ? updateExplainMode(appState)
    : null;

  const timeItemIndex = menuState.items.findIndex((i: { id: string }) => i.id === 'menu-2');
  if (timeItemIndex >= 0) {
    menuState.items[timeItemIndex].label = getTimeMenuDisplayLabel();
  }

  if (SAFE_MODE_GLASSES_UI) {
    void updateSafeModeText();
    const now = Date.now();
    if (now - lastSafeModeImageTime >= SAFE_MODE_IMAGE_UPDATE_INTERVAL) {
      lastSafeModeImageTime = now;
      void sendSafeModeTestImageOnce();
    }
    return;
  }

  if (TEXT_ONLY_STARTUP_LAYOUT || MINIMAL_IMAGE_STARTUP_LAYOUT) {
    return;
  }

  if (STATIC_DIRECT_STARTUP_RENDER) {
    return;
  }

  updateGlassesDisplay();
}


async function updateSafeModeText(): Promise<void> {
  if (!bridge || !appState.isConnected || !uiInitialized || !appState.location) {
    return;
  }

  try {
    const content = [
      'Even Stars',
      SAFE_MODE_SINGLE_IMAGE_LAYOUT ? 'Single image: live mini sky' : 'Safe mode: 2 images',
      'Expect a live rendered mini sky above.',
      `Location: ${formatLocation(appState.location)}`,
      `Az: ${Math.round(appState.orientation.azimuth)} Alt: ${Math.round(appState.orientation.pitch)}`,
      `Mode: ${appState.appMode}`,
    ].join('\n');

    const update = new TextContainerUpgrade({
      containerID: CONTAINER_IDS.EVENT_CAPTURE,
      containerName: 'events',
      contentOffset: 0,
      contentLength: content.length,
      content,
    });

    const updated = await bridge.textContainerUpgrade(update);
    console.log('[INIT_UI] safe mode textContainerUpgrade result:', updated);
  } catch (error) {
    console.warn('[INIT_UI] safe mode text update failed:', error);
  }
}

async function sendSafeModeTestImageOnce(): Promise<void> {
  if (!bridge || !appState.isConnected || !uiInitialized || !appState.location) {
    return;
  }

  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 100;
    testCanvas.height = 80;
    const ctx = testCanvas.getContext('2d');
    if (!ctx) return;

    const diagnosticOrientation = debugSkyOverride?.orientation ?? appState.orientation;

    renderSkyToBuffer({
      ctx,
      location: appState.location,
      orientation: diagnosticOrientation,
      viewMode: ViewMode.Stars,
      date: debugSkyOverride?.date ?? getEffectiveDate(),
      finderTarget: null,
      starFilter: StarFilter.Brightest,
      constellationFilter: ConstellationFilter.All,
      planetFilter: PlanetFilter.Visible,
      deepSkyFilter: DeepSkyFilter.Brightest,
    });

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, testCanvas.width - 1, testCanvas.height - 1);

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '8px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Mini sky live', 4, 4);

    const blob = await new Promise<Blob | null>((resolve) => {
      testCanvas.toBlob((value) => resolve(value), 'image/png');
    });
    if (!blob) {
      throw new Error('Failed to encode safe mode test image');
    }

    const pngBytes = new Uint8Array(await blob.arrayBuffer());
    const updated = await bridge.updateImageRawData(
      new ImageRawDataUpdate({
        containerID: CONTAINER_IDS.SKY_VIEW,
        containerName: 'sky-view',
        imageData: pngBytes,
      }),
    );
    console.log('[INIT_UI] safe mode single image update result:', updated, 'bytes:', pngBytes.length, 'diagnostic: live renderer single image');
  } catch (error) {
    console.warn('[INIT_UI] safe mode test image failed:', error);
  }
}

async function sendStartupRenderedImagesOnce(): Promise<void> {
  if (
    !bridge ||
    !appState.isConnected ||
    !uiInitialized ||
    !appState.location ||
    !skyCanvas ||
    !skyCtx ||
    !skyImageCanvas ||
    !skyImageCtx ||
    !infoCanvas ||
    !infoCtx
  ) {
    return;
  }

  try {
    renderSkyToBuffer({
      ctx: skyCtx,
      location: appState.location,
      orientation: appState.orientation,
      viewMode: 'Stars' as any,
      date: debugSkyOverride?.date ?? getEffectiveDate(),
      finderTarget: appState.focusTarget as any,
    });

    const overlay = getFindTargetOverlay();
    renderHudPanelImage(infoCtx, currentInfoContent, currentExplainDisplay, overlay, menuState);

    await new Promise((resolve) => window.setTimeout(resolve, 150));

    const compactSkyCanvas = scaleCanvasElement(skyCanvas, 100, 80);
    const compactInfoCanvas = scaleCanvasElement(infoCanvas, 100, 80);

    const skyPngBytes = await canvasToPngBytes(compactSkyCanvas);
    console.log('[INIT_UI] startup sky-view image byte length:', skyPngBytes.length);
    const skyUpdated = await bridge.updateImageRawData(
      new ImageRawDataUpdate({
        containerID: CONTAINER_IDS.SKY_VIEW,
        containerName: 'sky-view',
        imageData: skyPngBytes,
      }),
    );
    console.log('[INIT_UI] startup sky-view updateImageRawData result:', skyUpdated);

    const infoPngBytes = await canvasToPngBytes(compactInfoCanvas);
    console.log('[INIT_UI] startup info-panel image byte length:', infoPngBytes.length);
    const infoUpdated = await bridge.updateImageRawData(
      new ImageRawDataUpdate({
        containerID: CONTAINER_IDS.INFO_PANEL,
        containerName: 'info-panel',
        imageData: infoPngBytes,
      }),
    );
    console.log('[INIT_UI] startup info-panel updateImageRawData result:', infoUpdated);
  } catch (error) {
    console.warn('[INIT_UI] startup rendered image update failed:', error);
  }
}

async function sendTextOnlyStartupContent(): Promise<void> {
  if (!bridge || !appState.isConnected || !uiInitialized || !appState.location) {
    return;
  }

  try {
    currentInfoContent = updateInfoPanel(appState);
    currentExplainDisplay = appState.appMode === AppMode.ConstellationHints
      ? updateExplainMode(appState)
      : null;

    const overlay = getFindTargetOverlay();
    const content = [
      'Even Stars',
      'Baseline startup',
      `Launch: ${launchSource ?? 'unknown'}`,
      `Menu: ${getSelectedLabel(menuState)}`,
      `Mode: ${appState.appMode}`,
      currentInfoContent?.primary,
      currentInfoContent?.secondary,
      currentInfoContent?.tertiary,
      overlay.state === FindTargetOverlayState.Listening ? 'Listening for target name.' : null,
      `Location: ${formatLocation(appState.location)}`,
    ].filter(Boolean).join('\n');

    const updated = await bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: CONTAINER_IDS.EVENT_CAPTURE,
        containerName: 'events',
        contentOffset: 0,
        contentLength: 1024,
        content,
      }),
    );
    console.log('[INIT_UI] text-only baseline textContainerUpgrade result:', updated);
  } catch (error) {
    console.warn('[INIT_UI] text-only startup content update failed:', error);
  }
}

async function sendMinimalImageStartupContent(): Promise<void> {
  if (!bridge || !appState.isConnected || !uiInitialized || !appState.location || !skyCanvas || !skyCtx) {
    return;
  }

  try {
    currentInfoContent = updateInfoPanel(appState);
    currentExplainDisplay = appState.appMode === AppMode.ConstellationHints
      ? updateExplainMode(appState)
      : null;

    renderSkyToBuffer({
      ctx: skyCtx,
      location: appState.location,
      orientation: appState.orientation,
      viewMode: 'Stars' as any,
      date: debugSkyOverride?.date ?? getEffectiveDate(),
      finderTarget: appState.focusTarget as any,
    });

    const compactSkyCanvas = scaleCanvasElement(skyCanvas, SKY_IMAGE_WIDTH, SKY_IMAGE_HEIGHT);
    const skyPngBytes = await canvasToPngBytes(compactSkyCanvas);
    console.log('[INIT_UI] minimal startup sky-view image byte length:', skyPngBytes.length);

    const skyUpdated = await bridge.updateImageRawData(
      new ImageRawDataUpdate({
        containerID: CONTAINER_IDS.SKY_VIEW,
        containerName: 'sky-view',
        imageData: skyPngBytes,
      }),
    );
    console.log('[INIT_UI] minimal startup sky-view updateImageRawData result:', skyUpdated);

    const headerText = new TextContainerUpgrade({
      containerID: CONTAINER_IDS.HEADER,
      containerName: 'header',
      contentOffset: 0,
      contentLength: 256,
      content: `Even Stars | ${getSelectedLabel(menuState)}`,
    });
    const headerUpdated = await bridge.textContainerUpgrade(headerText);
    console.log('[INIT_UI] minimal startup header textContainerUpgrade result:', headerUpdated);

    const infoText = [
      currentInfoContent?.primary ?? 'Sky chart ready',
      currentInfoContent?.secondary,
      currentInfoContent?.tertiary,
    ].filter(Boolean).join('\n');
    const infoUpdated = await bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: CONTAINER_IDS.INFO_PANEL,
        containerName: 'info-panel',
        contentOffset: 0,
        contentLength: 512,
        content: infoText || 'Waiting for sky render',
      }),
    );
    console.log('[INIT_UI] minimal startup info-panel textContainerUpgrade result:', infoUpdated);
  } catch (error) {
    console.warn('[INIT_UI] minimal startup content update failed:', error);
  }
}

async function updateGlassesDisplay(): Promise<void> {
  if (
    !bridge ||
    !appState.isConnected ||
    !uiInitialized ||
    !appState.location
  ) {
    return;
  }

  if (imageUpdatePending) {
    queuedRender = true;
    return;
  }

  imageUpdatePending = true;
  activeRenderPromise = (async () => {
    try {
      if (SAFE_MODE_SINGLE_IMAGE_LAYOUT) {
        await sendSafeModeTestImageOnce();
        return;
      }

      preparedFrame = await prepareFrame(frameCanvases, {
        location: appState.location!,
        orientation: appState.orientation,
        appMode: appState.appMode,
        infoContent: currentInfoContent,
        explainDisplay: currentExplainDisplay,
        menuState,
        finderTarget: appState.focusTarget as any,
      });

      await sendPreparedFrame(bridge, preparedFrame);
    } catch (error) {
      console.error('Error updating glasses display:', error);
    } finally {
      imageUpdatePending = false;
      activeRenderPromise = null;
      if (queuedRender) {
        queuedRender = false;
        void updateGlassesDisplay();
      }
    }
  })();

  await activeRenderPromise;
}

function startRenderLoop(): void {
  if (STATIC_DIRECT_STARTUP_RENDER || MINIMAL_IMAGE_STARTUP_LAYOUT || TEXT_ONLY_STARTUP_LAYOUT) {
    return;
  }

  const loop = (timestamp: number) => {
    if (timestamp - lastRenderTime >= RENDER_INTERVAL) {
      render();
      lastRenderTime = timestamp;
    }
    renderLoopId = requestAnimationFrame(loop);
  };
  renderLoopId = requestAnimationFrame(loop);
}

function stopRenderLoop(): void {
  if (renderLoopId) {
    cancelAnimationFrame(renderLoopId);
    renderLoopId = null;
  }
}

export async function initBridge(): Promise<void> {
  console.log('[BRIDGE] initBridge called');
  if (bridge) return;

  initSkyCanvas();
  await initializeLocation();

  try {
    bridge = await waitForEvenAppBridge();
    console.log('[BRIDGE] Bridge ready');
  } catch (error) {
    console.warn('[BRIDGE] Even App Bridge error:', error);
  }

  if (bridge) {
    try {
      setupEventListeners();
    } catch (error) {
      console.warn('[BRIDGE] setupEventListeners failed:', error);
    }

    await syncInitialDeviceState();
    updateBridgeState();

    try {
      await initGlassesUI();
    } catch (error) {
      console.warn('[BRIDGE] initGlassesUI failed:', error);
    }

    if (!SAFE_MODE_GLASSES_UI && !STATIC_DIRECT_STARTUP_RENDER && !MINIMAL_IMAGE_STARTUP_LAYOUT && !TEXT_ONLY_STARTUP_LAYOUT) {
      void ensureOrientationTracking();
    }
  } else {
    if (!SAFE_MODE_GLASSES_UI && !STATIC_DIRECT_STARTUP_RENDER && !MINIMAL_IMAGE_STARTUP_LAYOUT && !TEXT_ONLY_STARTUP_LAYOUT) {
      void ensureOrientationTracking();
    }
  }

  if (appState.appMode === AppMode.TargetFinder && bridge) {
    await activateFindTargetMode(bridge, (target: { id: string; name: string; type: 'star' | 'planet' | 'constellation' | 'deepsky'; ra: number; dec: number }) => {
      appState.focusTarget = target;
      updateBridgeState();
      render();
    });
  }

  startRenderLoop();
  render();
}

export function cleanup(): void {
  stopRenderLoop();
  stopOrientationTracking();
  orientationTrackingStarted = false;
  orientationTrackingPromise = null;
  uiInitialized = false;
  uiInitializationPromise = null;
  startupBootstrapDone = false;
  deactivateFindTargetMode();
  resetTimeMenu();
  if (bridge) {
    bridge.shutDownPageContainer(0);
  }
}

function renderHudPanelImage(
  ctx: CanvasRenderingContext2D,
  info: InfoPanelContent | null,
  explain: ExplainDisplay | null,
  overlay: ReturnType<typeof getFindTargetOverlay>,
  state: HorizontalMenuState,
): void {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  renderHudMenu(ctx, state);

  if (appState.appMode === AppMode.Time && isTimeMenuOpen()) {
    renderTimePanel(ctx);
    return;
  }

  if (explain) {
    renderExplainPanel(ctx, explain);
    return;
  }

  const title = appState.focusTarget?.name ?? info?.primary ?? 'Even Stars';
  const bodySource = [
    info?.secondary,
    info?.tertiary,
    overlay.state === FindTargetOverlayState.Listening ? 'Listening for object name.' : null,
    overlay.state === FindTargetOverlayState.SearchingAI ? 'Asking AI about this target.' : null,
  ].filter(Boolean).join(' ');

  ctx.font = '14px sans-serif';
  const lines = wrapCanvasText(ctx, bodySource || 'Point at a bright object to get details.', ctx.canvas.width - 16);
  drawRightPanel(ctx, title, lines);

  if (appState.appMode === AppMode.TargetFinder) {
    if (overlay.state !== FindTargetOverlayState.Idle) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      const label = overlay.matchedName ?? overlay.transcription ?? 'Voice search active';
      ctx.fillText(label.slice(0, 48), ctx.canvas.width - 6, ctx.canvas.height - 6);
    }
  } else if (appState.appMode === AppMode.Time && isTimeMenuOpen()) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('Time selector open', ctx.canvas.width - 6, ctx.canvas.height - 6);
  }
}

function renderHudMenu(ctx: CanvasRenderingContext2D, state: HorizontalMenuState): void {
  renderHorizontalMenu(ctx, state, 8, ctx.canvas.height - 36, ctx.canvas.width - 16, 28);
}

function renderExplainPanel(ctx: CanvasRenderingContext2D, explain: ExplainDisplay): void {
  const title = explain.banner?.name ?? explain.currentObject?.object.name ?? 'Explain';
  const body = [
    explain.banner?.stats,
    explain.sidebar?.text?.slice(0, 220),
    explain.isLocked ? 'Locked' : 'Scanning current view',
  ].filter(Boolean).join(' ');
  ctx.font = '14px sans-serif';
  drawRightPanel(ctx, title, wrapCanvasText(ctx, body, ctx.canvas.width - 16));
}

function renderTimePanel(ctx: CanvasRenderingContext2D): void {
  const state = getTimeMenuState();
  const menuReservedHeight = 40;

  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height - menuReservedHeight);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height - menuReservedHeight);
  ctx.strokeStyle = '#00ff44';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, ctx.canvas.width, ctx.canvas.height - menuReservedHeight);
  ctx.fillStyle = '#00ff44';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Time', 8, 8);
  ctx.font = '12px sans-serif';

  let y = 36;
  TIME_PRESETS.forEach((preset, index) => {
    const prefix = index === state.selectedIndex ? '>' : ' ';
    const active = preset.offsetMs === state.activeOffsetMs ? '*' : ' ';
    ctx.fillText(`${prefix}${active} ${preset.label}`, 8, y);
    y += 18;
  });
}

window.addEventListener('beforeunload', cleanup);

interface EvenStarsBridgeWindow {
  isConnected: boolean;
  location: string;
  orientation: string;
  mode: string;
  target: string;
  refreshLocation: () => Promise<void>;
  resetOrientation: () => void;
  saveApiKey: (key: string) => Promise<void>;
  findTarget: (text: string) => Promise<string | null>;
  simulateClick: () => void;
  simulateDoubleClick: () => void;
}

(window as unknown as Record<string, unknown>).evenStarsBridge = {
  get isConnected() { return appState.isConnected; },
  get location() { return appState.location ? formatLocation(appState.location) : 'Unknown'; },
  get orientation() { return formatOrientation(appState.orientation); },
  get mode() { return appState.appMode; },
  get target() { return appState.focusTarget?.name ?? ''; },

  async refreshLocation() {
    try {
      const position = await getCurrentPosition();
      appState.location = position;
      saveLocation(position);
      updateBridgeState();
      render();
    } catch {
      console.warn('Could not refresh location');
    }
  },

  resetOrientation() {
    appState.orientation = debugSkyOverride
      ? { ...debugSkyOverride.orientation }
      : { ...DEFAULT_ORIENTATION };
    updateBridgeState();
    render();
  },

  async saveApiKey(key: string) {
    if (bridge) {
      await saveApiKey(key, bridge);
    }
  },

  async findTarget(text: string): Promise<string | null> {
    if (!bridge) return null;

    if (!isFindTargetActive()) {
      await activateFindTargetMode(bridge, (target: { id: string; name: string; type: 'star' | 'planet' | 'constellation' | 'deepsky'; ra: number; dec: number }) => {
        appState.focusTarget = target;
        updateBridgeState();
        render();
      });
    }

    await processManualText(text);
    const overlay = getFindTargetOverlay();
    if (overlay.state === FindTargetOverlayState.Matched && overlay.matchedName) {
      return overlay.matchedName;
    }
    return null;
  },

  simulateClick() {
    handleRingClick();
  },

  simulateDoubleClick() {
    handleRingDoubleClick();
  },
} as EvenStarsBridgeWindow;

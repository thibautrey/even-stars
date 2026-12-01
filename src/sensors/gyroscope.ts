// Gyroscope and device orientation handling
// Uses SDK IMU on real glasses (SDK 0.0.9+), browser DeviceOrientationEvent for desktop testing

import type { HeadOrientation } from '../types';
import type { EvenAppBridge, EvenHubEvent } from '@evenrealities/even_hub_sdk';
import { ImuCtrlCmd, ImuCtrlCmdResponse, ImuReportPace, OsEventTypeList } from '@evenrealities/even_hub_sdk';

/**
 * Default orientation (looking north, level)
 */
export const DEFAULT_ORIENTATION: HeadOrientation = {
  azimuth: 0,   // North
  pitch: 45,    // Looking up at 45 degrees
  roll: 0,      // Level
};

// Current orientation state
let currentOrientation: HeadOrientation = { ...DEFAULT_ORIENTATION };

// Keyboard simulation state
let keyboardSimulation = {
  left: false,
  right: false,
  up: false,
  down: false,
};

// Callback for orientation changes
let orientationCallback: ((orientation: HeadOrientation) => void) | null = null;

// Animation frame ID
let animationFrameId: number | null = null;

// Bridge reference for IMU
let sdkBridge: EvenAppBridge | null = null;

// Unsubscribe function for EvenHub events
let evenHubUnsubscribe: (() => void) | null = null;

/**
 * Normalize angle to 0-360 range
 */
function normalizeAngle(angle: number): number {
  let normalized = angle % 360;
  if (normalized < 0) normalized += 360;
  return normalized;
}

/**
 * Convert IMU data to head orientation
 * IMU data format: x, y, z (float values from accelerometer/gyroscope)
 */
function imuToHeadOrientation(x: number, y: number, z: number): HeadOrientation {
  // The IMU data from Even glasses represents:
  // x: rotation around X axis (pitch-like)
  // y: rotation around Y axis (roll-like)  
  // z: rotation around Z axis (azimuth-like, compass direction)
  
  // Normalize azimuth from z value (assuming z is 0-360 compass heading)
  let azimuth = normalizeAngle(z);
  
  // Pitch and roll from x/y
  const pitch = Math.max(-90, Math.min(90, 90 - x));
  const roll = Math.max(-90, Math.min(90, y));
  
  return {
    azimuth,
    pitch,
    roll,
  };
}

/**
 * Check if device orientation is available (browser API)
 */
export function isDeviceOrientationAvailable(): boolean {
  return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
}

/**
 * Request permission for device orientation (iOS 13+)
 */
export async function requestOrientationPermission(): Promise<boolean> {
  if (typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission === 'function') {
    try {
      const response = await (DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission();
      return response === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Convert device orientation to head orientation (browser API)
 */
function deviceToHeadOrientation(event: DeviceOrientationEvent): HeadOrientation {
  const azimuth = event.alpha || 0;
  const pitch = 90 - (event.beta || 0);
  const roll = event.gamma || 0;
  
  return {
    azimuth: normalizeAngle(azimuth),
    pitch: Math.max(-90, Math.min(90, pitch)),
    roll: Math.max(-90, Math.min(90, roll)),
  };
}

/**
 * Handle device orientation event (browser API)
 */
function handleDeviceOrientation(event: DeviceOrientationEvent): void {
  currentOrientation = deviceToHeadOrientation(event);
  if (orientationCallback) {
    orientationCallback(currentOrientation);
  }
}

/**
 * Handle EvenHub IMU events (SDK API for glasses)
 */
function handleEvenHubEvent(event: EvenHubEvent): void {
  if (event?.sysEvent?.imuData) {
    if (event.sysEvent.eventType !== undefined && event.sysEvent.eventType !== OsEventTypeList.IMU_DATA_REPORT) {
      return;
    }
    const imuData = event.sysEvent.imuData;
    const x = imuData.x ?? 0;
    const y = imuData.y ?? 0;
    const z = imuData.z ?? 0;
    currentOrientation = imuToHeadOrientation(x, y, z);
    if (orientationCallback) {
      orientationCallback(currentOrientation);
    }
  }
}

function isImuControlAccepted(response: unknown): boolean {
  if (response === true || response === 1 || response === '1' || response === 'true') {
    return true;
  }
  if (response && typeof response === 'object') {
    const parsed = ImuCtrlCmdResponse.fromJson(response);
    if (parsed.iMUReportEnStatus === 1) {
      return true;
    }
  }
  return false;
}

/**
 * Start listening for device orientation
 * @param callback - Called when orientation changes
 * @param bridge - Optional EvenAppBridge instance to use SDK IMU
 */
export async function startOrientationTracking(
  callback?: (orientation: HeadOrientation) => void,
  bridge?: EvenAppBridge | null
): Promise<boolean> {
  if (callback) {
    orientationCallback = callback;
  }

  // Try to use SDK IMU if bridge is provided
  if (bridge) {
    sdkBridge = bridge;
    try {
      try {
        const deviceInfo = await bridge.getDeviceInfo();
        console.log('[IMU] Device info before imuControl:', {
          model: deviceInfo?.model,
          connectType: deviceInfo?.status?.connectType,
          batteryLevel: deviceInfo?.status?.batteryLevel,
        });
      } catch (deviceInfoError) {
        console.warn('[IMU] Failed to read device info before imuControl:', deviceInfoError);
      }

      // The SDK wrapper treats success as strict `=== true`. Inspect the raw host
      // response as well in case the host returns a PB-shaped response object.
      const rawResponse = await bridge.callEvenApp(
        'imuControl',
        ImuCtrlCmd.toJson(new ImuCtrlCmd({ iMUReportEn: 1, reportFrq: ImuReportPace.P100 })),
      );
      console.log('[IMU] raw imuControl response:', rawResponse);
      const success = isImuControlAccepted(rawResponse);
      console.log('[IMU] imuControl accepted (P100):', success);
      
      if (success) {
        // Listen for IMU events via EvenHub
        evenHubUnsubscribe = bridge.onEvenHubEvent(handleEvenHubEvent);
        return true;
      } else {
        console.warn(
          '[IMU] SDK IMU enable returned false. Raw host response:',
          rawResponse,
          'Bridge, connection, and startup UI are present; the Even host likely rejected IMU control for this app/environment.',
        );
        return false;
      }
    } catch (e) {
      console.warn('[IMU] Failed to enable SDK IMU:', e);
      return false;
    }
  } else {
    console.log('[IMU] No bridge provided');
  }

  // Fall back to browser DeviceOrientationEvent API
  if (isDeviceOrientationAvailable()) {
    const hasPermission = await requestOrientationPermission();
    if (hasPermission) {
      window.addEventListener('deviceorientation', handleDeviceOrientation);
      return true;
    }
  }

  // Fall back to keyboard simulation
  startKeyboardSimulation();
  return false;
}

/**
 * Stop orientation tracking
 */
export function stopOrientationTracking(): void {
  // Stop browser API
  if (isDeviceOrientationAvailable()) {
    window.removeEventListener('deviceorientation', handleDeviceOrientation);
  }
  
  // Stop SDK IMU
  if (sdkBridge && evenHubUnsubscribe) {
    evenHubUnsubscribe();
    sdkBridge.imuControl(false).catch(() => {});
    evenHubUnsubscribe = null;
    sdkBridge = null;
  }
  
  stopKeyboardSimulation();
  orientationCallback = null;
}

/**
 * Get current orientation
 */
export function getCurrentOrientation(): HeadOrientation {
  return { ...currentOrientation };
}

/**
 * Set orientation manually (for testing)
 */
export function setOrientation(orientation: HeadOrientation): void {
  currentOrientation = { ...orientation };
  if (orientationCallback) {
    orientationCallback(currentOrientation);
  }
}

/**
 * Start keyboard-based simulation for desktop testing
 */
function startKeyboardSimulation(): void {
  console.log('Keyboard simulation started. Use arrow keys to simulate head movement:');
  console.log('  ← → : Rotate left/right (azimuth)');
  console.log('  ↑ ↓ : Look up/down (pitch)');
  console.log('  R   : Reset orientation');
  
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  
  // Start animation loop
  const updateLoop = () => {
    updateKeyboardOrientation();
    animationFrameId = requestAnimationFrame(updateLoop);
  };
  animationFrameId = requestAnimationFrame(updateLoop);
}

/**
 * Stop keyboard simulation
 */
function stopKeyboardSimulation(): void {
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('keyup', handleKeyUp);
  
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
}

/**
 * Handle keyboard down events
 */
function handleKeyDown(event: KeyboardEvent): void {
  switch (event.key) {
    case 'ArrowLeft':
      keyboardSimulation.left = true;
      break;
    case 'ArrowRight':
      keyboardSimulation.right = true;
      break;
    case 'ArrowUp':
      keyboardSimulation.up = true;
      break;
    case 'ArrowDown':
      keyboardSimulation.down = true;
      break;
    case 'r':
    case 'R':
      currentOrientation = { ...DEFAULT_ORIENTATION };
      if (orientationCallback) {
        orientationCallback(currentOrientation);
      }
      break;
  }
}

/**
 * Handle keyboard up events
 */
function handleKeyUp(event: KeyboardEvent): void {
  switch (event.key) {
    case 'ArrowLeft':
      keyboardSimulation.left = false;
      break;
    case 'ArrowRight':
      keyboardSimulation.right = false;
      break;
    case 'ArrowUp':
      keyboardSimulation.up = false;
      break;
    case 'ArrowDown':
      keyboardSimulation.down = false;
      break;
  }
}

/**
 * Update orientation based on keyboard input
 */
function updateKeyboardOrientation(): void {
  const speed = 2;
  let changed = false;

  if (keyboardSimulation.left) {
    currentOrientation.azimuth = normalizeAngle(currentOrientation.azimuth - speed);
    changed = true;
  }
  if (keyboardSimulation.right) {
    currentOrientation.azimuth = normalizeAngle(currentOrientation.azimuth + speed);
    changed = true;
  }
  if (keyboardSimulation.up) {
    currentOrientation.pitch = Math.min(90, currentOrientation.pitch + speed);
    changed = true;
  }
  if (keyboardSimulation.down) {
    currentOrientation.pitch = Math.max(-90, currentOrientation.pitch - speed);
    changed = true;
  }

  if (changed && orientationCallback) {
    orientationCallback({ ...currentOrientation });
  }
}

/**
 * Format orientation for display
 */
export function formatOrientation(orientation: HeadOrientation): string {
  const azimuth = Math.round(orientation.azimuth);
  const pitch = Math.round(orientation.pitch);
  const roll = Math.round(orientation.roll);
  return `${azimuth}°, ${pitch}°, ${roll}°`;
}

/**
 * Get cardinal direction from azimuth
 */
export function getCardinalDirection(azimuth: number): string {
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round(azimuth / 45) % 8;
  return directions[index];
}

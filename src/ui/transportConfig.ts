/**
 * Transport configuration for Even Stars display pipeline.
 * 
 * Inspired by Even-G2-Doom's approach:
 * - Uses 1-bit BMP instead of PNG for lower bandwidth
 * - Supports reduced resolution for faster transmission
 * - Configurable frame rate to avoid BLE congestion
 * 
 * The G2 glasses have limited BLE throughput (~100KB/s recommended).
 * PNG frames at 288x144 = ~20KB each at 10fps = 200KB/s (too much!)
 * BMP 1-bit at 144x72 = ~1.5KB each at 3fps = 4.5KB/s (safe)
 */

export type TransportMode = 'png' | 'bmp1bit';

export interface TransportConfig {
  /** Output format for transport */
  mode: TransportMode;
  /** Target frame rate (FPS) */
  targetFps: number;
  /** Enable frame dropping when busy */
  frameDropEnabled: boolean;
  /** Combine sky + info into single image */
  singleImageMode: boolean;
  /** Render only essential elements (for testing) */
  minimalRender: boolean;
}

export interface TransportDimensions {
  width: number;
  height: number;
  /** Bytes per frame estimate */
  estimatedBytes: number;
}

/**
 * Resolution presets matching different quality/performance tradeoffs.
 */
export const RESOLUTION_PRESETS = {
  /** High quality: 288x144 (current default, ~20KB PNG) */
  HIGH: {
    width: 288,
    height: 144,
    estimatedBytes: 20000,
  } as TransportDimensions,
  
  /** Medium quality: 144x72 (balanced, ~5KB PNG, ~1.5KB BMP) */
  MEDIUM: {
    width: 144,
    height: 72,
    estimatedBytes: 5000,
  } as TransportDimensions,
  
  /** Low quality: 96x48 (fast, ~2KB PNG, ~600B BMP) */
  LOW: {
    width: 96,
    height: 48,
    estimatedBytes: 2000,
  } as TransportDimensions,
  
  /** Ultra low: 72x36 (testing only, ~400B BMP) */
  ULTRA_LOW: {
    width: 72,
    height: 36,
    estimatedBytes: 400,
  } as TransportDimensions,
} as const;

/**
 * Frame rate presets with BLE throughput estimates.
 * 
 * BLE throughput varies by device but typically:
 * - G1: ~50-80 KB/s
 * - G2: ~80-150 KB/s
 * 
 * We target 30% of max throughput to leave headroom.
 */
export const FPS_PRESETS = {
  /** Aggressive: 10 FPS (~200KB/s PNG @ high res - may be too much) */
  HIGH: 10,
  
  /** Balanced: 5 FPS (~100KB/s - borderline) */
  MEDIUM: 5,
  
  /** Safe: 3 FPS (~60KB/s - comfortable) */
  SAFE: 3,
  
  /** Minimal: 2 FPS (~40KB/s - very safe) */
  MINIMAL: 2,
  
  /** Testing: 1 FPS (debugging only) */
  TEST: 1,
} as const;

/**
 * Default configuration optimized for stability.
 */
export const DEFAULT_TRANSPORT_CONFIG: TransportConfig = {
  mode: 'png', // Start with PNG, can switch to BMP after testing
  targetFps: FPS_PRESETS.SAFE,
  frameDropEnabled: true,
  singleImageMode: true,
  minimalRender: false,
};

/**
 * Aggressive configuration for maximum performance testing.
 */
export const AGGRESSIVE_TRANSPORT_CONFIG: TransportConfig = {
  mode: 'png',
  targetFps: FPS_PRESETS.HIGH,
  frameDropEnabled: true,
  singleImageMode: false,
  minimalRender: false,
};

/**
 * Minimal configuration for hardware stability testing.
 * Only shows basic stars, no overlays.
 */
export const MINIMAL_TRANSPORT_CONFIG: TransportConfig = {
  mode: 'png',
  targetFps: FPS_PRESETS.MINIMAL,
  frameDropEnabled: true,
  singleImageMode: true,
  minimalRender: true,
};

/**
 * BMP 1-bit configuration (like Doom) - most bandwidth efficient.
 */
export const BMP_TRANSPORT_CONFIG: TransportConfig = {
  mode: 'bmp1bit',
  targetFps: FPS_PRESETS.MEDIUM,
  frameDropEnabled: true,
  singleImageMode: true,
  minimalRender: false,
};

/**
 * Runtime transport configuration (can be modified at runtime).
 */
export let currentTransportConfig: TransportConfig = { ...DEFAULT_TRANSPORT_CONFIG };

/**
 * Update the transport configuration at runtime.
 */
export function setTransportConfig(config: Partial<TransportConfig>): void {
  currentTransportConfig = { ...currentTransportConfig, ...config };
  console.log('[Transport] Config updated:', currentTransportConfig);
}

/**
 * Get the current transport configuration.
 */
export function getTransportConfig(): TransportConfig {
  return currentTransportConfig;
}

/**
 * Calculate estimated bandwidth usage.
 */
export function estimateBandwidth(
  dimensions: TransportDimensions,
  fps: number,
  mode: TransportMode
): { bytesPerSecond: number; bitsPerSecond: number } {
  let bytesPerFrame: number;
  
  if (mode === 'bmp1bit') {
    // 1-bit BMP: width/8 bytes per row, padded to 4 bytes
    const rowBytes = Math.ceil(dimensions.width / 8);
    const paddedRowBytes = Math.ceil(rowBytes / 4) * 4;
    const pixelData = paddedRowBytes * dimensions.height;
    const header = 62; // BMP header size
    bytesPerFrame = header + pixelData;
  } else {
    // PNG: estimate based on dimensions (rough approximation)
    bytesPerFrame = dimensions.estimatedBytes;
  }
  
  return {
    bytesPerSecond: bytesPerFrame * fps,
    bitsPerSecond: bytesPerFrame * fps * 8,
  };
}

/**
 * Check if configuration is safe for BLE.
 */
export function isConfigSafeForBle(config: TransportConfig): boolean {
  const dims = RESOLUTION_PRESETS.MEDIUM;
  const bw = estimateBandwidth(dims, config.targetFps, config.mode);
  
  // Target < 30KB/s for safe operation
  return bw.bytesPerSecond < 30000;
}

/**
 * Preset names for UI selection.
 */
export type TransportPresetName = 
  | 'default' 
  | 'performance' 
  | 'minimal' 
  | 'bmp1bit';

export const TRANSPORT_PRESETS: Record<TransportPresetName, TransportConfig> = {
  default: DEFAULT_TRANSPORT_CONFIG,
  performance: AGGRESSIVE_TRANSPORT_CONFIG,
  minimal: MINIMAL_TRANSPORT_CONFIG,
  bmp1bit: BMP_TRANSPORT_CONFIG,
};

/**
 * Apply a named preset.
 */
export function applyTransportPreset(presetName: TransportPresetName): void {
  const preset = TRANSPORT_PRESETS[presetName];
  if (preset) {
    setTransportConfig(preset);
  }
}

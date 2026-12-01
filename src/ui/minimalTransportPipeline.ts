/**
 * Minimal Transport Pipeline for Even Stars.
 * 
 * A lightweight, Doom-inspired pipeline for sending sky chart images
 * to the Even G2 glasses via BLE.
 * 
 * Key optimizations compared to the original pipeline:
 * 1. Single image transport (sky + info combined)
 * 2. Configurable resolution (144x72 default, down to 72x36)
 * 3. Optional 1-bit BMP mode for maximum bandwidth efficiency
 * 4. Strict frame dropping to avoid BLE congestion
 * 5. Configurable FPS (2-5 FPS default)
 * 6. Minimal render mode for hardware testing
 * 
 * Pipeline architecture:
 * 
 *   [Sky Render Canvas 576x288]
 *           ↓
 *   [Scale to Transport Size]
 *           ↓
 *   [Grayscale + Dither] (in BMP mode)
 *           ↓
 *   [Pack to BMP/PNG]
 *           ↓
 *   [BLE Transport with Frame Drop]
 * 
 * Reference: Even-G2-Doom's frame-converter.ts and ble-display.ts
 */

import type { EvenAppBridge } from '@evenrealities/even_hub_sdk';
import { ImageRawDataUpdate } from '@evenrealities/even_hub_sdk';

import type { GeoLocation, HeadOrientation } from '../types';
import type { SearchableObject } from '../types/search';
import { AppMode } from '../types';

import {
  getTransportConfig,
  setTransportConfig,
  RESOLUTION_PRESETS,
  estimateBandwidth,
  isConfigSafeForBle,
  type TransportConfig,
} from './transportConfig';

import { bayer4x4Dither, rgbaToGreyscale, type DitherMode } from './dither';
import { packBmp1Bit, createTestPatternBmp, parseBmpInfo, maxFpsForBmpSize } from './bmpPacker';

import { renderSkyToBuffer } from '../sky/renderer';
import { getEffectiveDate } from '../time';

import {
  CONTAINER_IDS,
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
} from './containers';

export interface MinimalFrameState {
  location: GeoLocation;
  orientation: HeadOrientation;
  appMode: AppMode;
  finderTarget: SearchableObject | null;
}

/**
 * Performance statistics for the transport pipeline.
 */
export interface TransportStats {
  framesSent: number;
  framesDropped: number;
  framesRendered: number;
  currentFps: number;
  lastRenderTime: number;
  lastSendTime: number;
  avgFrameTimeMs: number;
  avgSendTimeMs: number;
  currentBmpSize: number;
}

/**
 * Transport pipeline state and statistics.
 */
class TransportPipeline {
  private bridge: EvenAppBridge | null = null;
  private isSending = false;
  private stats: TransportStats = {
    framesSent: 0,
    framesDropped: 0,
    framesRendered: 0,
    currentFps: 0,
    lastRenderTime: 0,
    lastSendTime: 0,
    avgFrameTimeMs: 0,
    avgSendTimeMs: 0,
    currentBmpSize: 0,
  };
  
  // FPS tracking
  private fpsCounter = 0;
  private fpsTimestamp = 0;
  private frameTimes: number[] = [];
  private sendTimes: number[] = [];
  
  // Canvases for rendering
  private renderCanvas: HTMLCanvasElement | null = null;
  private renderCtx: CanvasRenderingContext2D | null = null;
  private transportCanvas: HTMLCanvasElement | null = null;
  private transportCtx: CanvasRenderingContext2D | null = null;
  
  // Configuration
  private config = getTransportConfig();
  
  /**
   * Initialize the transport pipeline.
   */
  init(bridge: EvenAppBridge): void {
    this.bridge = bridge;
    this.createCanvases();
    this.updateConfig();
    console.log('[Transport] Pipeline initialized');
  }
  
  /**
   * Create offscreen canvases for rendering.
   */
  private createCanvases(): void {
    // Render canvas at full resolution
    this.renderCanvas = document.createElement('canvas');
    this.renderCanvas.width = CANVAS_WIDTH;
    this.renderCanvas.height = CANVAS_HEIGHT;
    this.renderCtx = this.renderCanvas.getContext('2d', { willReadFrequently: true });
    
    // Transport canvas at reduced resolution
    const dims = this.getTargetDimensions();
    this.transportCanvas = document.createElement('canvas');
    this.transportCanvas.width = dims.width;
    this.transportCanvas.height = dims.height;
    this.transportCtx = this.transportCanvas.getContext('2d', { willReadFrequently: true });
    
    console.log(`[Transport] Created canvases: render=${CANVAS_WIDTH}x${CANVAS_HEIGHT}, transport=${dims.width}x${dims.height}`);
  }
  
  /**
   * Get target dimensions based on config.
   */
  private getTargetDimensions(): { width: number; height: number } {
    // Default to MEDIUM resolution
    return RESOLUTION_PRESETS.MEDIUM;
  }
  
  /**
   * Update configuration.
   */
  updateConfig(): void {
    this.config = getTransportConfig();
    
    // Recreate transport canvas if resolution changed
    const dims = this.getTargetDimensions();
    if (this.transportCanvas && (
      this.transportCanvas.width !== dims.width ||
      this.transportCanvas.height !== dims.height
    )) {
      this.transportCanvas.width = dims.width;
      this.transportCanvas.height = dims.height;
      this.transportCtx = this.transportCanvas.getContext('2d', { willReadFrequently: true });
    }
    
    // Log bandwidth estimate
    const bw = estimateBandwidth(dims, this.config.targetFps, this.config.mode);
    const safe = isConfigSafeForBle(this.config);
    console.log(`[Transport] Config: ${this.config.mode}, ${this.config.targetFps} FPS, ~${bw.bytesPerSecond} B/s (${safe ? 'SAFE' : 'RISKY'})`);
  }
  
  /**
   * Check if sending is in progress.
   */
  isBusy(): boolean {
    return this.isSending;
  }
  
  /**
   * Get current transport statistics.
   */
  getStats(): TransportStats {
    return { ...this.stats };
  }
  
  /**
   * Get estimated max FPS based on current BMP size.
   */
  getEstimatedMaxFps(): number {
    if (this.config.mode === 'bmp1bit') {
      const dims = this.getTargetDimensions();
      const rowBytes = Math.ceil(dims.width / 8);
      const paddedRowBytes = Math.ceil(rowBytes / 4) * 4;
      const pixelData = paddedRowBytes * dims.height;
      const bmpSize = 62 + pixelData; // Header + pixels
      return maxFpsForBmpSize(bmpSize);
    }
    return this.config.targetFps;
  }
  
  /**
   * Send a test pattern to verify transport works.
   */
  async sendTestPattern(pattern: 'checkerboard' | 'gradient' | 'bars' = 'checkerboard'): Promise<boolean> {
    if (!this.bridge || this.isSending) return false;
    
    const dims = this.getTargetDimensions();
    const bmp = createTestPatternBmp(dims.width, dims.height, pattern);
    const bmpInfo = parseBmpInfo(bmp);
    
    console.log(`[Transport] Sending test pattern: ${pattern}, size=${bmpInfo?.fileSize} bytes`);
    
    return this.sendBmp(bmp);
  }
  
  /**
   * Render and send a frame.
   */
  async sendFrame(state: MinimalFrameState): Promise<void> {
    if (!this.bridge || !this.renderCtx || !this.transportCtx) {
      return;
    }
    
    // Frame dropping: skip if busy
    if (this.isSending) {
      this.stats.framesDropped++;
      return;
    }
    
    this.isSending = true;
    const renderStart = performance.now();
    
    try {
      // 1. Render sky to full resolution canvas
      this.renderSkyToBuffer(state);
      
      // 2. Scale down to transport size
      const dims = this.getTargetDimensions();
      this.scaleToTransport(dims.width, dims.height);
      
      // 3. Convert to bytes (BMP or PNG)
      let imageBytes: Uint8Array;
      if (this.config.mode === 'bmp1bit') {
        imageBytes = this.canvasToBmp1Bit(dims.width, dims.height);
      } else {
        imageBytes = await this.canvasToPngBytes(dims.width, dims.height);
      }
      
      this.stats.currentBmpSize = imageBytes.length;
      
      // 4. Send via SDK
      await this.sendBmp(imageBytes);
      
      // Update stats
      this.stats.framesSent++;
      this.stats.framesRendered++;
      this.trackFps();
      
      const renderTime = performance.now() - renderStart;
      this.trackRenderTime(renderTime);
      
    } catch (error) {
      console.error('[Transport] Frame send error:', error);
      this.stats.framesDropped++;
    } finally {
      this.isSending = false;
    }
  }
  
  /**
   * Render sky to the render canvas.
   */
  private renderSkyToBuffer(state: MinimalFrameState): void {
    if (!this.renderCtx) return;
    
    // Clear canvas
    this.renderCtx.fillStyle = '#000';
    this.renderCtx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    
    if (this.config.minimalRender) {
      // Minimal render: just a few bright stars
      this.renderMinimalSky(state);
    } else {
      // Full sky render
      renderSkyToBuffer({
        ctx: this.renderCtx,
        location: state.location,
        orientation: state.orientation,
        viewMode: 'Stars' as any,
        date: getEffectiveDate(),
        finderTarget: state.finderTarget as any,
      });
    }
  }
  
  /**
   * Minimal sky render for testing (just dots).
   */
  private renderMinimalSky(state: MinimalFrameState): void {
    if (!this.renderCtx) return;
    
    // Draw a simple test pattern for hardware validation
    this.renderCtx.fillStyle = '#000';
    this.renderCtx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    
    // Draw a few test dots
    const dotPositions = [
      { x: CANVAS_WIDTH / 4, y: CANVAS_HEIGHT / 4, size: 8 },
      { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2, size: 12 },
      { x: 3 * CANVAS_WIDTH / 4, y: CANVAS_HEIGHT / 4, size: 6 },
      { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 4, size: 10 },
      { x: CANVAS_WIDTH / 4, y: 3 * CANVAS_HEIGHT / 4, size: 6 },
      { x: 3 * CANVAS_WIDTH / 4, y: 3 * CANVAS_HEIGHT / 4, size: 8 },
    ];
    
    this.renderCtx.fillStyle = '#fff';
    for (const dot of dotPositions) {
      this.renderCtx.beginPath();
      this.renderCtx.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2);
      this.renderCtx.fill();
    }
  }
  
  /**
   * Scale render canvas to transport canvas.
   */
  private scaleToTransport(width: number, height: number): void {
    if (!this.renderCtx || !this.transportCtx || !this.transportCanvas) return;
    
    this.transportCtx.clearRect(0, 0, width, height);
    this.transportCtx.imageSmoothingEnabled = false;
    this.transportCtx.drawImage(this.transportCanvas, 0, 0, width, height);
    
    // Actually scale from render canvas
    this.transportCtx.imageSmoothingEnabled = false;
    this.transportCtx.drawImage(this.renderCanvas!, 0, 0, width, height);
  }
  
  /**
   * Convert transport canvas to 1-bit BMP.
   */
  private canvasToBmp1Bit(width: number, height: number): Uint8Array {
    if (!this.transportCanvas) {
      throw new Error('Transport canvas not initialized');
    }
    
    const imageData = this.transportCtx!.getImageData(0, 0, width, height);
    const rgba = new Uint8Array(imageData.data.buffer);
    
    // Convert to greyscale
    const grey = rgbaToGreyscale(rgba, width, height);
    
    // Apply Bayer 4x4 dithering
    const mono = bayer4x4Dither(grey, width, height);
    
    // Pack to BMP
    return packBmp1Bit(mono, width, height);
  }
  
  /**
   * Convert transport canvas to PNG bytes.
   */
  private async canvasToPngBytes(width: number, height: number): Promise<Uint8Array> {
    if (!this.transportCanvas) {
      throw new Error('Transport canvas not initialized');
    }
    
    return new Promise((resolve, reject) => {
      this.transportCanvas!.toBlob((blob) => {
        if (blob) {
          blob.arrayBuffer().then(buffer => {
            resolve(new Uint8Array(buffer));
          }).catch(reject);
        } else {
          reject(new Error('Canvas toBlob failed'));
        }
      }, 'image/png');
    });
  }
  
  /**
   * Send BMP bytes via SDK.
   */
  private async sendBmp(imageBytes: Uint8Array): Promise<void> {
    if (!this.bridge) return;
    
    const sendStart = performance.now();
    
    try {
      const update = new ImageRawDataUpdate({
        containerID: CONTAINER_IDS.SKY_VIEW,
        containerName: 'sky-view',
        imageData: imageBytes,
      });
      
      await this.bridge.updateImageRawData(update);
      
      this.stats.lastSendTime = performance.now() - sendStart;
      this.trackSendTime(this.stats.lastSendTime);
      
    } catch (error) {
      console.error('[Transport] SDK update error:', error);
      throw error;
    }
  }
  
  /**
   * Track FPS.
   */
  private trackFps(): void {
    const now = performance.now();
    this.fpsCounter++;
    
    if (now - this.fpsTimestamp >= 1000) {
      this.stats.currentFps = this.fpsCounter;
      this.fpsCounter = 0;
      this.fpsTimestamp = now;
    }
  }
  
  /**
   * Track render time.
   */
  private trackRenderTime(ms: number): void {
    this.frameTimes.push(ms);
    if (this.frameTimes.length > 30) {
      this.frameTimes.shift();
    }
    this.stats.avgFrameTimeMs = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
  }
  
  /**
   * Track send time.
   */
  private trackSendTime(ms: number): void {
    this.sendTimes.push(ms);
    if (this.sendTimes.length > 30) {
      this.sendTimes.shift();
    }
    this.stats.avgSendTimeMs = this.sendTimes.reduce((a, b) => a + b, 0) / this.sendTimes.length;
  }
  
  /**
   * Get render canvas for debug preview.
   */
  getRenderCanvas(): HTMLCanvasElement | null {
    return this.renderCanvas;
  }
  
  /**
   * Get transport canvas for debug preview.
   */
  getTransportCanvas(): HTMLCanvasElement | null {
    return this.transportCanvas;
  }
  
  /**
   * Reset statistics.
   */
  resetStats(): void {
    this.stats = {
      framesSent: 0,
      framesDropped: 0,
      framesRendered: 0,
      currentFps: 0,
      lastRenderTime: 0,
      lastSendTime: 0,
      avgFrameTimeMs: 0,
      avgSendTimeMs: 0,
      currentBmpSize: 0,
    };
    this.fpsCounter = 0;
    this.fpsTimestamp = 0;
    this.frameTimes = [];
    this.sendTimes = [];
  }
}

// Singleton instance
let transportPipeline: TransportPipeline | null = null;

/**
 * Get the transport pipeline singleton.
 */
export function getTransportPipeline(): TransportPipeline {
  if (!transportPipeline) {
    transportPipeline = new TransportPipeline();
  }
  return transportPipeline;
}

/**
 * Initialize the transport pipeline.
 */
export function initTransportPipeline(bridge: EvenAppBridge): void {
  getTransportPipeline().init(bridge);
}

/**
 * Send a frame using the transport pipeline.
 */
export async function sendTransportFrame(state: MinimalFrameState): Promise<void> {
  return getTransportPipeline().sendFrame(state);
}

/**
 * Check if transport is busy.
 */
export function isTransportBusy(): boolean {
  return transportPipeline?.isBusy() ?? false;
}

/**
 * Get transport statistics.
 */
export function getTransportStats(): TransportStats | null {
  return transportPipeline?.getStats() ?? null;
}

/**
 * Get estimated max FPS.
 */
export function getTransportMaxFps(): number {
  return transportPipeline?.getEstimatedMaxFps() ?? 0;
}

/**
 * Send a test pattern.
 */
export async function sendTransportTestPattern(pattern: 'checkerboard' | 'gradient' | 'bars' = 'checkerboard'): Promise<boolean> {
  return transportPipeline?.sendTestPattern(pattern) ?? false;
}

/**
 * Update transport configuration.
 */
export function updateTransportConfig(config: Partial<TransportConfig>): void {
  setTransportConfig(config);
  transportPipeline?.updateConfig();
}

/**
 * Reset transport statistics.
 */
export function resetTransportStats(): void {
  transportPipeline?.resetStats();
}

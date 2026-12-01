/**
 * Dithering utilities for 1-bit image conversion.
 * 
 * Inspired by Even-G2-Doom's dithering approach.
 * These functions convert greyscale or RGBA images to 1-bit (on/off)
 * for maximum bandwidth efficiency on BLE transport.
 * 
 * The G2 glasses have green micro-LED displays. Even though they
 * technically support 4-bit greyscale (16 levels), the BLE image
 * protocol only supports 1-bit BMP. Dithering produces better
 * visual results than simple thresholding.
 */

/**
 * Bayer 4x4 dithering matrix.
 * Provides good quality at 1-bit with minimal computation.
 */
const BAYER_4X4: readonly number[][] = [
  [ 0,  8,  2, 10],
  [12,  4, 14,  6],
  [ 3, 11,  1,  9],
  [15,  7, 13,  5],
];

/**
 * Bayer 8x8 dithering matrix (higher quality, more computation).
 */
const BAYER_8X8: readonly number[][] = [
  [ 0, 32,  8, 40,  2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44,  4, 36, 14, 46,  6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [ 3, 35, 11, 43,  1, 33,  9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47,  7, 39, 13, 45,  5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

/**
 * Convert RGBA pixel array to greyscale luminance.
 * Uses ITU-R BT.709 coefficients for perceptual accuracy.
 */
export function rgbaToGreyscale(rgba: Uint8Array, width: number, height: number): Float32Array {
  const grey = new Float32Array(width * height);
  
  for (let i = 0; i < width * height; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    // ITU-R BT.709 coefficients
    grey[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  
  return grey;
}

/**
 * Convert ImageData to greyscale.
 */
export function imageDataToGreyscale(imageData: ImageData): Float32Array {
  return rgbaToGreyscale(
    new Uint8Array(imageData.data.buffer),
    imageData.width,
    imageData.height
  );
}

/**
 * Simple threshold dithering (fastest, lowest quality).
 * 
 * @param grey - Greyscale input (0-255 per pixel)
 * @param width - Image width
 * @param height - Image height
 * @param threshold - Threshold value (default 128)
 * @returns 1-bit output (0 or 255)
 */
export function thresholdDither(
  grey: Float32Array | Uint8Array,
  width: number,
  height: number,
  threshold: number = 128
): Uint8Array {
  const out = new Uint8Array(width * height);
  
  for (let i = 0; i < width * height; i++) {
    out[i] = grey[i] >= threshold ? 255 : 0;
  }
  
  return out;
}

/**
 * Ordered (Bayer) 4x4 dithering.
 * 
 * Good balance of speed and quality for real-time rendering.
 * Each pixel is compared against a threshold from the Bayer matrix,
 * creating a visually pleasing dithered pattern.
 * 
 * @param grey - Greyscale input (0-255 per pixel)
 * @param width - Image width
 * @param height - Image height
 * @returns 1-bit output (0 or 255)
 */
export function bayer4x4Dither(
  grey: Float32Array | Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(width * height);
  const thresholdScale = 255; // Bayer 4x4 values are 0-15
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const threshold = (BAYER_4X4[y % 4][x % 4] / 16) * thresholdScale;
      out[idx] = grey[idx] >= threshold ? 255 : 0;
    }
  }
  
  return out;
}

/**
 * Ordered (Bayer) 8x8 dithering.
 * 
 * Higher quality than 4x4 but more computation.
 * Better for static images or slow frame rates.
 * 
 * @param grey - Greyscale input (0-255 per pixel)
 * @param width - Image width
 * @param height - Image height
 * @returns 1-bit output (0 or 255)
 */
export function bayer8x8Dither(
  grey: Float32Array | Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(width * height);
  const thresholdScale = 255;
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const threshold = (BAYER_8X8[y % 8][x % 8] / 64) * thresholdScale;
      out[idx] = grey[idx] >= threshold ? 255 : 0;
    }
  }
  
  return out;
}

/**
 * Floyd-Steinberg dithering.
 * 
 * Error diffusion dithering - produces the best visual quality
 * but requires modifying neighboring pixels (stateful).
 * 
 * @param grey - Greyscale input (will be modified)
 * @param width - Image width
 * @param height - Image height
 * @returns 1-bit output (0 or 255)
 */
export function floydSteinbergDither(
  grey: Float32Array,
  width: number,
  height: number
): Uint8Array {
  // Clone to avoid modifying input
  const buffer = new Float32Array(grey);
  const out = new Uint8Array(width * height);
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const oldVal = buffer[idx];
      const newVal = oldVal >= 128 ? 255 : 0;
      out[idx] = newVal;
      
      const err = oldVal - newVal;
      
      // Distribute error to neighboring pixels (Floyd-Steinberg pattern)
      //    ?  7/16
      // 3/16 5/16 1/16
      
      if (x + 1 < width) {
        buffer[idx + 1] += err * (7 / 16);
      }
      if (y + 1 < height) {
        if (x > 0) {
          buffer[(y + 1) * width + (x - 1)] += err * (3 / 16);
        }
        buffer[(y + 1) * width + x] += err * (5 / 16);
        if (x + 1 < width) {
          buffer[(y + 1) * width + (x + 1)] += err * (1 / 16);
        }
      }
    }
  }
  
  return out;
}

/**
 * Dither mode selection type.
 */
export type DitherMode = 'threshold' | 'bayer4' | 'bayer8' | 'floyd-steinberg';

/**
 * Apply dithering based on mode selection.
 * 
 * @param grey - Greyscale input
 * @param width - Image width
 * @param height - Image height
 * @param mode - Dithering algorithm
 * @returns 1-bit output
 */
export function applyDither(
  grey: Float32Array | Uint8Array,
  width: number,
  height: number,
  mode: DitherMode = 'bayer4'
): Uint8Array {
  switch (mode) {
    case 'threshold':
      return thresholdDither(grey, width, height);
    case 'bayer4':
      return bayer4x4Dither(grey, width, height);
    case 'bayer8':
      return bayer8x8Dither(grey, width, height);
    case 'floyd-steinberg':
      return floydSteinbergDither(
        grey instanceof Float32Array ? grey : new Float32Array(grey),
        width,
        height
      );
    default:
      return bayer4x4Dither(grey, width, height);
  }
}

/**
 * Quick dither for canvas rendering (draws to canvas directly).
 * Useful for debug preview.
 * 
 * @param canvas - Target canvas
 * @param sourceCanvas - Source canvas with rendered content
 * @param mode - Dithering mode
 */
export function ditherCanvasToCanvas(
  targetCtx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number,
  mode: DitherMode = 'bayer4'
): void {
  // Create temporary canvas for scaling
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = targetWidth;
  tempCanvas.height = targetHeight;
  const tempCtx = tempCanvas.getContext('2d');
  
  if (!tempCtx) return;
  
  // Scale source to target size
  tempCtx.imageSmoothingEnabled = true;
  tempCtx.drawImage(sourceCanvas, 0, 0, targetWidth, targetHeight);
  
  // Get pixel data
  const imageData = tempCtx.getImageData(0, 0, targetWidth, targetHeight);
  const grey = rgbaToGreyscale(
    new Uint8Array(imageData.data.buffer),
    targetWidth,
    targetHeight
  );
  
  // Apply dithering
  const mono = applyDither(grey, targetWidth, targetHeight, mode);
  
  // Clear and draw 1-bit result (green for G2 display simulation)
  targetCtx.fillStyle = '#000';
  targetCtx.fillRect(0, 0, targetWidth, targetHeight);
  
  targetCtx.fillStyle = '#0f0'; // Green for G2 simulation
  for (let y = 0; y < targetHeight; y++) {
    for (let x = 0; x < targetWidth; x++) {
      if (mono[y * targetWidth + x] > 0) {
        targetCtx.fillRect(x, y, 1, 1);
      }
    }
  }
}

/**
 * Estimate dithered image statistics.
 */
export interface DitherStats {
  totalPixels: number;
  onPixels: number;
  offPixels: number;
  onRatio: number;
}

/**
 * Get statistics about a dithered image.
 */
export function getDitherStats(mono: Uint8Array): DitherStats {
  let onPixels = 0;
  
  for (let i = 0; i < mono.length; i++) {
    if (mono[i] > 0) onPixels++;
  }
  
  return {
    totalPixels: mono.length,
    onPixels,
    offPixels: mono.length - onPixels,
    onRatio: onPixels / mono.length,
  };
}
